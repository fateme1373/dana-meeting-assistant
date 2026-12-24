import fs from 'fs';

/**
 * Transcribe an audio file using Soniox Async API (Persian + Speaker Diarization).
 * Falls back to a clear error if SONIOX_API_KEY is missing.
 */
export async function transcribeWithSoniox(filePath) {
  const apiKey = process.env.SONIOX_API_KEY;
  const baseUrl = process.env.SONIOX_API_URL || 'https://api.soniox.com/v1';

  if (!apiKey || apiKey === 'your_soniox_api_key_here') {
    throw new Error('کلید API سونیکس (SONIOX_API_KEY) در فایل .env تنظیم نشده است.');
  }

  // 1. Upload audio file to Soniox
  const fileBuffer = fs.readFileSync(filePath);
  const formData = new FormData();
  formData.append('file', new Blob([fileBuffer]), 'audio');

  const uploadRes = await fetch(`${baseUrl}/files`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: formData,
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    throw new Error(`خطا در آپلود صدا به سونیکس: ${uploadRes.status} ${errText}`);
  }
  const { id: fileId } = await uploadRes.json();

  // 2. Create transcription job with Persian + speaker diarization
  const jobRes = await fetch(`${baseUrl}/transcriptions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      file_id: fileId,
      model: 'stt-async-preview',
      language_hints: ['fa', 'en'],
      enable_speaker_diarization: true,
    }),
  });

  if (!jobRes.ok) {
    const errText = await jobRes.text();
    throw new Error(`خطا در ایجاد تسک رونویسی سونیکس: ${jobRes.status} ${errText}`);
  }
  const { id: transcriptionId } = await jobRes.json();

  // 3. Poll until completed
  for (let i = 0; i < 120; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const statusRes = await fetch(`${baseUrl}/transcriptions/${transcriptionId}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    const statusData = await statusRes.json();

    if (statusData.status === 'completed') {
      const transcriptRes = await fetch(`${baseUrl}/transcriptions/${transcriptionId}/transcript`, {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      const transcriptData = await transcriptRes.json();
      return formatSonioxTokens(transcriptData.tokens || []);
    }
    if (statusData.status === 'error') {
      throw new Error(`خطای پردازش سونیکس: ${statusData.error_message || 'نامشخص'}`);
    }
  }

  throw new Error('زمان پردازش سونیکس به پایان رسید.');
}

function formatSonioxTokens(tokens) {
  if (!tokens.length) return [];
  const segments = [];
  let current = null;

  for (const t of tokens) {
    const speaker = t.speaker ? `گوینده ${t.speaker}` : 'گوینده ۱';
    const startSec = Math.floor((t.start_ms || 0) / 1000);
    const mm = String(Math.floor(startSec / 60)).padStart(2, '0');
    const ss = String(startSec % 60).padStart(2, '0');

    if (!current || current.speaker !== speaker) {
      if (current) segments.push(current);
      current = { speaker, startTime: `${mm}:${ss}`, text: t.text || '' };
    } else {
      current.text += t.text || '';
    }
  }
  if (current) segments.push(current);
  return segments;
}
