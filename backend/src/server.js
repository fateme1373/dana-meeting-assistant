import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { nanoid } from 'nanoid';
import db from './db.js';
import { transcribeWithShenava } from './services/shenava.js';
import { cleanupTranscriptWithGemini, extractInsightsWithGemini } from './services/gemini.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.join(__dirname, '..', 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

const app = express();
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(uploadsDir));

const ALLOWED_EXTS = ['.mp3', '.wav', '.m4a', '.webm'];
const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, uploadsDir),
  filename: (_, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.webm';
    cb(null, `${nanoid(10)}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 }, // 100MB (~30 min)
  fileFilter: (_, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTS.includes(ext)) {
      return cb(new Error('فرمت فایل مجاز نیست. فقط فرمت‌های mp3، wav، m4a و webm پشتیبانی می‌شوند.'));
    }
    cb(null, true);
  },
});

function formatMeetingRow(row) {
  if (!row) return null;
  return {
    publicId: row.public_id,
    title: row.title,
    status: row.status,
    step: row.step,
    errorMessage: row.error_message,
    audioUrl: row.audio_filename ? `/uploads/${row.audio_filename}` : null,
    durationSeconds: row.duration_seconds,
    summary: row.summary,
    decisions: JSON.parse(row.decisions_json || '[]'),
    insights: JSON.parse(row.insights_json || '[]'),
    warnings: JSON.parse(row.warnings_json || '[]'),
    actionItems: JSON.parse(row.action_items_json || '[]'),
    segments: JSON.parse(row.segments_json || '[]'),
    speakers: JSON.parse(row.speakers_json || '{}'),
    feedback: row.feedback,
    createdAt: row.created_at,
  };
}

async function processMeetingPipeline(publicId, filePath) {
  try {
    // Step 2: Local Shenava Rizeh v1.5 STT
    db.prepare('UPDATE meetings SET status = ?, step = ?, error_message = NULL WHERE public_id = ?')
      .run('PROCESSING', 2, publicId);

    const rawSegments = await transcribeWithShenava(filePath);
    if (!rawSegments.length) {
      throw new Error('صدایی در فایل تشخیص داده نشد یا کیفیت صدا بسیار پایین است.');
    }

    // Step 3: Speaker & Transcript Cleanup with Gemini
    db.prepare('UPDATE meetings SET step = ? WHERE public_id = ?').run(3, publicId);
    const cleanSegments = await cleanupTranscriptWithGemini(rawSegments);

    const speakersMap = {};
    for (const seg of cleanSegments) {
      if (seg.speaker) speakersMap[seg.speaker] = seg.speaker;
    }

    // Step 4: Summarization & Action Items Extraction with Gemini
    db.prepare('UPDATE meetings SET step = ? WHERE public_id = ?').run(4, publicId);
    const extracted = await extractInsightsWithGemini(cleanSegments);

    db.prepare(`
      UPDATE meetings SET
        status = 'COMPLETED',
        step = 4,
        title = ?,
        summary = ?,
        decisions_json = ?,
        insights_json = ?,
        warnings_json = ?,
        action_items_json = ?,
        segments_json = ?,
        speakers_json = ?
      WHERE public_id = ?
    `).run(
      extracted.title || 'جلسه بدون عنوان',
      extracted.summary || '',
      JSON.stringify(extracted.decisions || []),
      JSON.stringify(extracted.insights || []),
      JSON.stringify(extracted.warnings || []),
      JSON.stringify(extracted.actionItems || []),
      JSON.stringify(cleanSegments),
      JSON.stringify(speakersMap),
      publicId
    );
  } catch (err) {
    db.prepare('UPDATE meetings SET status = ?, error_message = ? WHERE public_id = ?')
      .run('FAILED', err.message || 'خطا در پردازش جلسه', publicId);
  }
}

app.get('/api/health', (_, res) => res.json({ ok: true, service: 'dana-backend' }));

app.get('/api/meetings', (_, res) => {
  const rows = db.prepare(`
    SELECT public_id, title, status, duration_seconds, action_items_json, speakers_json, created_at
    FROM meetings
    WHERE public_id != 'sample-meeting'
    ORDER BY created_at DESC
    LIMIT 20
  `).all();

  const items = rows.map((r) => ({
    publicId: r.public_id,
    title: r.title,
    status: r.status,
    durationSeconds: r.duration_seconds || 0,
    actionCount: JSON.parse(r.action_items_json || '[]').length,
    speakerCount: Object.keys(JSON.parse(r.speakers_json || '{}')).length,
    createdAt: r.created_at,
  }));

  res.json(items);
});

app.post('/api/meetings', upload.single('audio'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'فایل صوتی ارسال نشده است.' });
  }
  const durationSeconds = Number(req.body.durationSeconds || 0);
  if (durationSeconds > 1800) {
    fs.unlinkSync(req.file.path);
    return res.status(400).json({ error: 'حداکثر مدت زمان مجاز برای هر جلسه ۳۰ دقیقه است.' });
  }

  const publicId = nanoid(8);
  db.prepare(`
    INSERT INTO meetings (public_id, title, status, step, audio_filename, duration_seconds)
    VALUES (?, ?, 'UPLOADED', 1, ?, ?)
  `).run(publicId, req.body.title || 'در حال پردازش جلسه...', req.file.filename, durationSeconds);

  // Start async pipeline
  processMeetingPipeline(publicId, req.file.path);

  res.status(201).json({ publicId, status: 'UPLOADED', step: 1 });
});

app.get('/api/meetings/:publicId', (req, res) => {
  const row = db.prepare('SELECT * FROM meetings WHERE public_id = ?').get(req.params.publicId);
  if (!row) return res.status(404).json({ error: 'جلسه مورد نظر یافت نشد.' });
  res.json(formatMeetingRow(row));
});

app.post('/api/meetings/:publicId/retry', (req, res) => {
  const row = db.prepare('SELECT * FROM meetings WHERE public_id = ?').get(req.params.publicId);
  if (!row || !row.audio_filename) {
    return res.status(404).json({ error: 'فایل صوتی برای تلاش مجدد یافت نشد.' });
  }
  const filePath = path.join(uploadsDir, row.audio_filename);
  processMeetingPipeline(row.public_id, filePath);
  res.json({ ok: true, status: 'PROCESSING', step: 2 });
});

app.patch('/api/meetings/:publicId', (req, res) => {
  const row = db.prepare('SELECT * FROM meetings WHERE public_id = ?').get(req.params.publicId);
  if (!row) return res.status(404).json({ error: 'جلسه مورد نظر یافت نشد.' });

  const { actionItems, decisions, speakers, segments, feedback } = req.body;
  db.prepare(`
    UPDATE meetings SET
      action_items_json = COALESCE(?, action_items_json),
      decisions_json = COALESCE(?, decisions_json),
      speakers_json = COALESCE(?, speakers_json),
      segments_json = COALESCE(?, segments_json),
      feedback = COALESCE(?, feedback)
    WHERE public_id = ?
  `).run(
    actionItems ? JSON.stringify(actionItems) : null,
    decisions ? JSON.stringify(decisions) : null,
    speakers ? JSON.stringify(speakers) : null,
    segments ? JSON.stringify(segments) : null,
    feedback ?? null,
    req.params.publicId
  );

  const updated = db.prepare('SELECT * FROM meetings WHERE public_id = ?').get(req.params.publicId);
  res.json(formatMeetingRow(updated));
});

app.use((err, _, res, __) => {
  res.status(400).json({ error: err.message || 'خطای سرور' });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`Dana backend running on http://localhost:${PORT}`);
});
