import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = path.join(__dirname, '..', 'dana.db');

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS meetings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'UPLOADED',
    step INTEGER NOT NULL DEFAULT 1,
    error_message TEXT,
    audio_filename TEXT,
    duration_seconds INTEGER DEFAULT 0,
    summary TEXT,
    decisions_json TEXT DEFAULT '[]',
    insights_json TEXT DEFAULT '[]',
    warnings_json TEXT DEFAULT '[]',
    action_items_json TEXT DEFAULT '[]',
    segments_json TEXT DEFAULT '[]',
    speakers_json TEXT DEFAULT '{}',
    feedback TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

// Seed sample meeting for instant onboarding (no login required)
const existingSample = db.prepare('SELECT id FROM meetings WHERE public_id = ?').get('sample-meeting');
if (!existingSample) {
  db.prepare(`
    INSERT INTO meetings (
      public_id, title, status, step, duration_seconds, summary,
      decisions_json, insights_json, warnings_json, action_items_json, segments_json, speakers_json
    ) VALUES (?, ?, 'COMPLETED', 4, 245, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'sample-meeting',
    'جلسه هم‌راستایی اسپرینت ۱۴ و بررسی API پرداخت',
    'در این جلسه، تیم محصول و فنی درباره زمان‌بندی انتشار نسخه جدید درگاه پرداخت و رفع باگ صف پیام‌ها گفت‌وگو کردند. توافق شد ابتدا تست بار روی محیط استیجینگ انجام شود و سپس انتشار مرحله‌ای (Canary Release) از روز شنبه آغاز گردد.',
    JSON.stringify([
      {
        decision: 'انتشار نسخه جدید درگاه پرداخت به‌صورت مرحله‌ای (۱۰٪ ترافیک) از شنبه انجام شود.',
        reason: 'کاهش ریسک قطعی سراسری در ساعات اوج تراکنش‌های آخر هفته'
      },
      {
        decision: 'سرویس نوتیفیکیشن موقتاً از صف قدیمی به صف جدید منتقل شود.',
        reason: null
      }
    ]),
    JSON.stringify([
      'تست‌های خودکار فعلی حدود ۷۰٪ سناریوهای خطای بانکی را پوشش می‌دهند.',
      'میانگین زمان پاسخ‌گویی در محیط استیجینگ ۱۸۰ میلی‌ثانیه ثبت شده است.'
    ]),
    JSON.stringify([
      'چرایی تصمیم انتقال صف نوتیفیکیشن در جلسه ثبت نشده است؛ برای جلوگیری از ابهام بعدی، دلیل آن را شفاف کنید.',
      'برای یکی از اقدامات (مستندسازی خطاهای شاپرک) هنوز مالک مشخص نشده است.'
    ]),
    JSON.stringify([
      { id: 'act-1', task: 'اجرای تست بار روی محیط استیجینگ و ارسال گزارش', owner: 'گوینده ۱ (احتمالاً امیرحسین)', deadline: 'چهارشنبه', done: false },
      { id: 'act-2', task: 'تنظیم مانیتورینگ و آلارم روی خطاهای ۵۰۰ درگاه', owner: 'گوینده ۲ (احتمالاً مریم)', deadline: 'پنج‌شنبه', done: false },
      { id: 'act-3', task: 'مستندسازی کدهای خطای جدید شاپرک در ویکی تیم', owner: 'نامشخص', deadline: null, done: false }
    ]),
    JSON.stringify([
      { speaker: 'گوینده ۱ (احتمالاً امیرحسین)', startTime: '00:05', text: 'سلام بچه‌ها، امروز باید تکلیف release جدید درگاه پرداخت رو مشخص کنیم. الان progress کار روی استیجینگ چطوره؟' },
      { speaker: 'گوینده ۲ (احتمالاً مریم)', startTime: '00:22', text: 'تست‌های واحد پاس شدن، ولی برای load test هنوز روی محیط استیجینگ اجرا نگرفتیم. به نظرم شنبه با ۱۰ درصد ترافیک بریم بالا که ریسک نداشته باشیم.' },
      { speaker: 'گوینده ۱ (احتمالاً امیرحسین)', startTime: '00:48', text: 'عالیه، پس تصمیم نهایی همینه: انتشار مرحله‌ای از شنبه. من تا چهارشنبه تست بار رو می‌گیرم. مریم تو هم لطفاً مانیتورینگ خطاهای ۵۰۰ رو تا پنج‌شنبه ست کن.' }
    ]),
    JSON.stringify({
      'گوینده ۱ (احتمالاً امیرحسین)': 'گوینده ۱ (احتمالاً امیرحسین)',
      'گوینده ۲ (احتمالاً مریم)': 'گوینده ۲ (احتمالاً مریم)'
    })
  );
}

export default db;
