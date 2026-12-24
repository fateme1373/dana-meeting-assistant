import { GoogleGenerativeAI } from '@google/generative-ai';

async function generateWithRetry(model, prompt, maxRetries = 3) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await model.generateContent(prompt);
    } catch (err) {
      const msg = String(err?.message || '');
      const isTransient = err?.status === 503 || err?.status === 429 || msg.includes('503') || msg.includes('high demand');
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, attempt * 2500));
    }
  }
}

function getModel() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    return null;
  }
  const genAI = new GoogleGenerativeAI(apiKey);
  return genAI.getGenerativeModel({
    model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    generationConfig: { responseMimeType: 'application/json' },
  });
}

export async function cleanupTranscriptWithGemini(rawSegments) {
  const model = getModel();
  if (!model) {
    return rawSegments;
  }
  const prompt = `شما یک ویراستار حرفه‌ای متون فنی و محصولی به زبان فارسی هستید.
ورودی زیر رونوشت خام یک جلسه کاری است که توسط سیستم تبدیل گفتار به متن (Soniox) تولید شده و شامل برچسب گوینده و زمان است.

وظایف شما:
1. علائم نگارشی (نقطه، ویرگول، علامت سؤال) و فاصله و نیم‌فاصله‌های استاندارد فارسی (مثل «می‌شود»، «جلسه‌های»، «تصمیم‌ها») را دقیقاً رعایت کنید.
2. لحن و محتوای صحبت گویندگان را تغییر ندهید و چیزی اضافه یا حذف نکنید.
3. اصطلاحات تخصصی انگلیسی حوزه نرم‌افزار، محصول، طراحی و کسب‌وکار را که در متن فارسی استفاده شده‌اند (مانند progress، sprint، release، rollback، API، KPI، backlog، grooming) با املای درست انگلیسی یا معادل رایج دقیق آن‌ها حفظ کنید. مراقب خطاهای آوایی باشید (مثلاً اگر در کانتکست فنی کلمه‌ای شبیه «زاگرس» آمده و منظور «پراگرس / progress» بوده، آن را به «progress» اصلاح کنید).
4. اگر در بخش‌های مختلف گوینده تغییر کرده است (یا نام فرد جدیدی در کانتکست مشخص می‌شود)، حتماً شماره‌ی گوینده را افزایش دهید («گوینده ۱»، «گوینده ۲»، «گوینده ۳»...) و هرگز برای گوینده جدید دوباره «گوینده ۱» نگذارید. اگر نام گوینده از کانتکست قابل حدس است بنویسید «گوینده ۲ (احتمالاً امیرعلی)»، و اگر سرنخی نبود همان «گوینده ۱» و «گوینده ۲» بگذارید. هرگز null نگذارید.

ورودی:
${JSON.stringify({ segments: rawSegments }, null, 2)}

خروجی را فقط به صورت JSON معتبر برگردانید:
{
  "segments": [
    { "speaker": "گوینده ۱", "startTime": "00:02", "text": "متن اصلاح‌شده..." }
  ]
}`;

  const result = await generateWithRetry(model, prompt);
  const parsed = JSON.parse(result.response.text());
  return parsed.segments || rawSegments;
}

export async function extractInsightsWithGemini(cleanSegments) {
  const model = getModel();
  if (!model) {
    const fullText = cleanSegments.map((s) => s.text).join(' ');
    return {
      title: 'جلسه پردازش‌شده با شنوا (حالت آفلاین)',
      summary: fullText.slice(0, 350) + (fullText.length > 350 ? '...' : ''),
      highlights: ['متن کامل با مدل محلی شنوا ریزه ۱.۵ پیاده‌سازی شد.'],
      warnings: ['برای استخراج هوشمند تصمیمات، اقدامات و چرایی‌ها، کلید GEMINI_API_KEY را در backend/.env تنظیم کنید.'],
      decisions: [],
      actions: [],
    };
  }
  const prompt = `شما یک دستیار هوشمند تحلیل جلسات کاری برای تیم‌های محصول، فنی و پروژه هستید.
بر اساس رونوشت اصلاح‌شده زیر، اطلاعات جلسه را با دقت، شفافیت و به زبان فارسی روان استخراج کنید.

قوانین مهم:
- فقط به اطلاعاتی که واقعاً در جلسه گفته شده استناد کنید؛ هیچ تصمیمی را حدس نزنید.
- برای هر اقدام، اگر نام فردی در جمله یا جملات مجاور به عنوان مخاطب یا مسئول ذکر شده است (مثلاً «خانم صادقی، شما...» یا «بفرمایید خانم محمدی، شما توضیح بدین» یا «مریم جان لطفاً...»)، حتماً همان نام را در فیلد owner بگذارید (مثل «خانم صادقی»، «خانم محمدی»، «مریم»). اگر نامی ذکر نشده بود ولی از کانتکست قابل حدس بود بنویسید «احتمالاً [نام]»، و تنها زمانی که هیچ سرنخی وجود ندارد «نامشخص» بگذارید (هرگز null نگذارید).
- اگر در جلسه ابهامی وجود دارد، تصمیمی معلق مانده یا چرایی یک تصمیم گفته نشده، آن را در بخش «اخطارها و هشدارها» بیاورید.

رونوشت:
${JSON.stringify(cleanSegments, null, 2)}

خروجی را دقیقاً در قالب JSON زیر برگردانید:
{
  "title": "عنوان کوتاه و گویا برای جلسه",
  "summary": "خلاصه جامع و روان جلسه در ۱ تا ۲ پاراگراف",
  "decisions": [
    { "decision": "شرح تصمیم گرفته‌شده", "reason": "چرایی یا زمینه تصمیم (در صورت ذکر در جلسه، وگرنه null)" }
  ],
  "insights": ["نکته جذاب یا بینش کلیدی از جلسه"],
  "warnings": ["اخطار یا هشدار (مثلاً نبود مالک مشخص یا نبود چرایی تصمیم)"],
  "actionItems": [
    { "id": "act-1", "task": "شرح دقیق اقدام", "owner": "نام فرد مسئول یا نامشخص", "deadline": "مهلت زمانی یا null", "done": false }
  ]
}`;

  const result = await generateWithRetry(model, prompt);
  return JSON.parse(result.response.text());
}
