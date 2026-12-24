'use client';

import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Mic, Square, Pause, Play, Upload, Sparkles, Moon, Sun,
  Clock, FileAudio, AlertCircle, ArrowLeft, CheckCircle2
} from 'lucide-react';

const MAX_SECONDS = 1800; // 30 minutes
const ALLOWED_EXTS = ['mp3', 'wav', 'm4a', 'webm'];

export default function HomePage() {
  const router = useRouter();
  const [dark, setDark] = useState(false);
  const [recordingState, setRecordingState] = useState('idle'); // idle | recording | paused
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [pendingBlob, setPendingBlob] = useState(null);
  const [recentMeetings, setRecentMeetings] = useState([]);

  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('dana_theme');
      const isDark = saved === 'dark' || (!saved && document.documentElement.classList.contains('dark'));
      setDark(isDark);
      document.documentElement.classList.toggle('dark', isDark);
    } catch {}

    fetch('/api/meetings')
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (Array.isArray(data)) setRecentMeetings(data);
      })
      .catch(() => {});
  }, []);

  const toggleDark = () => {
    setDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      try {
        localStorage.setItem('dana_theme', next ? 'dark' : 'light');
      } catch {}
      return next;
    });
  };

  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (recordingState !== 'idle' || pendingBlob) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [recordingState, pendingBlob]);

  const formatTime = (s) => {
    const m = String(Math.floor(s / 60)).padStart(2, '0');
    const sec = String(s % 60).padStart(2, '0');
    return `${m}:${sec}`;
  };

  const startRecording = async () => {
    setError('');
    setPendingBlob(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        setPendingBlob(blob);
        uploadAudioFile(new File([blob], 'recording.webm', { type: 'audio/webm' }), seconds);
      };
      mediaRecorderRef.current = mr;
      mr.start(1000);
      setRecordingState('recording');
      setSeconds(0);
      timerRef.current = setInterval(() => {
        setSeconds((prev) => {
          if (prev + 1 >= MAX_SECONDS) {
            stopRecording();
            return MAX_SECONDS;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      setError('دسترسی به میکروفون داده نشد. لطفاً مجوز میکروفون مرورگر را بررسی کنید.');
    }
  };

  const pauseRecording = () => {
    if (mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.pause();
      clearInterval(timerRef.current);
      setRecordingState('paused');
    }
  };

  const resumeRecording = () => {
    if (mediaRecorderRef.current?.state === 'paused') {
      mediaRecorderRef.current.resume();
      setRecordingState('recording');
      timerRef.current = setInterval(() => {
        setSeconds((prev) => (prev + 1 >= MAX_SECONDS ? (stopRecording(), MAX_SECONDS) : prev + 1));
      }, 1000);
    }
  };

  const stopRecording = () => {
    clearInterval(timerRef.current);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setRecordingState('idle');
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!ALLOWED_EXTS.includes(ext)) {
      setError('فرمت فایل مجاز نیست. فقط فایل‌های mp3، wav، m4a و webm پشتیبانی می‌شوند.');
      return;
    }
    const audio = document.createElement('audio');
    audio.src = URL.createObjectURL(file);
    audio.onloadedmetadata = () => {
      const dur = Math.round(audio.duration || 0);
      if (dur > MAX_SECONDS) {
        setError('مدت زمان فایل بیشتر از ۳۰ دقیقه است. در نسخه فعلی حداکثر ۳۰ دقیقه پشتیبانی می‌شود.');
        return;
      }
      uploadAudioFile(file, dur);
    };
    audio.onerror = () => uploadAudioFile(file, 0);
  };

  const uploadAudioFile = async (file, durationSeconds) => {
    setUploading(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('audio', file);
      formData.append('durationSeconds', String(durationSeconds));

      const res = await fetch('/api/meetings', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'خطا در ارسال فایل');
      setPendingBlob(null);
      router.push(`/m/${data.publicId}`);
    } catch (err) {
      setError(`${err.message || 'خطا در ارتباط با سرور'}. فایل ضبط‌شده شما حفظ شده است؛ می‌توانید دوباره تلاش کنید.`);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-mint-500 text-white flex items-center justify-center font-bold shadow-sm">
              د
            </div>
            <div>
              <span className="font-bold text-lg text-slate-900 dark:text-white">دانا</span>
              <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 mr-2">
                حافظه هوشمند جلسات کاری
              </span>
            </div>
          </div>
          <button
            onClick={toggleDark}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            aria-label="تغییر تم"
          >
            {dark ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5 text-slate-600" />}
          </button>
        </div>
      </header>

      {/* Main */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-8 sm:py-10 space-y-8">
        <div className="grid md:grid-cols-12 gap-6 items-center bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm">
          <div className="md:col-span-7 text-center md:text-right space-y-3.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-mint-50 text-mint-700 dark:bg-mint-500/10 dark:text-mint-500 border border-mint-100 dark:border-mint-500/20">
              <Sparkles className="w-3.5 h-3.5" />
              بدون نیاز به ثبت‌نام · ویژه تیم‌های محصول و فنی
            </span>
            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-snug">
              صدای جلسه را بده، <span className="text-mint-600 dark:text-mint-500">تصمیم و اقدام</span> تحویل بگیر
            </h1>
            <p className="text-slate-600 dark:text-slate-400 text-sm sm:text-base leading-7">
              دانا صدای جلسات فارسی را با حفظ اصطلاحات انگلیسی (مثل progress و API) پیاده‌سازی می‌کند، تصمیم‌ها و چرایی آن‌ها را استخراج می‌کند و لیست اقدامات را با مالک مشخص برای اشتراک‌گذاری آماده می‌سازد.
            </p>
          </div>
          <div className="md:col-span-5 flex justify-center">
            <div className="relative rounded-2xl overflow-hidden border border-mint-100 dark:border-slate-800 shadow-md max-w-xs w-full bg-[#FBF9F5] dark:bg-slate-800/40">
              <img
                src="/images/slide1_team.jpg"
                alt="تیم محصول و فنی در حال هم‌فکری"
                className="w-full h-48 sm:h-52 object-cover dark:opacity-90"
              />
            </div>
          </div>
        </div>

        {/* Recorder & Upload Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex flex-col items-center justify-center space-y-4">
            {recordingState === 'idle' ? (
              <button
                onClick={startRecording}
                disabled={uploading}
                className="w-24 h-24 rounded-full bg-mint-500 hover:bg-mint-600 text-white flex items-center justify-center shadow-lg shadow-mint-500/30 transition transform hover:scale-105 disabled:opacity-50"
              >
                <Mic className="w-10 h-10" />
              </button>
            ) : (
              <div className="flex flex-col items-center space-y-4">
                <div className="text-3xl font-mono font-bold text-mint-600 dark:text-mint-500">
                  {formatTime(seconds)} <span className="text-sm text-slate-400">/ 30:00</span>
                </div>
                <div className="flex items-center gap-3">
                  {recordingState === 'recording' ? (
                    <button
                      onClick={pauseRecording}
                      className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white flex items-center gap-2 font-medium"
                    >
                      <Pause className="w-4 h-4" /> مکث
                    </button>
                  ) : (
                    <button
                      onClick={resumeRecording}
                      className="px-4 py-2.5 rounded-xl bg-mint-500 hover:bg-mint-600 text-white flex items-center gap-2 font-medium"
                    >
                      <Play className="w-4 h-4" /> ادامه ضبط
                    </button>
                  )}
                  <button
                    onClick={stopRecording}
                    className="px-4 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white flex items-center gap-2 font-medium"
                  >
                    <Square className="w-4 h-4" /> توقف و پردازش
                  </button>
                </div>
              </div>
            )}

            <div className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {uploading ? 'در حال ارسال فایل به سرور...' : recordingState === 'idle' ? 'برای شروع ضبط زنده کلیک کنید' : 'ضبط در حال انجام است...'}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium">
                <Upload className="w-4 h-4 text-mint-600" />
                بارگذاری فایل صوتی
                <input type="file" accept=".mp3,.wav,.m4a,.webm" className="hidden" onChange={handleFileChange} disabled={uploading} />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-slate-500 dark:text-slate-400 pt-2">
              <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> حداکثر ۳۰ دقیقه</span>
              <span className="inline-flex items-center gap-1"><FileAudio className="w-3.5 h-3.5" /> فرمت‌های مجاز: mp3, wav, m4a, webm</span>
            </div>
          </div>

          {error && (
            <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-sm flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="space-y-2">
                <p>{error}</p>
                {pendingBlob && (
                  <button
                    onClick={() => uploadAudioFile(new File([pendingBlob], 'recording.webm', { type: 'audio/webm' }), seconds)}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                  >
                    تلاش مجدد برای ارسال فایل ذخیره‌شده
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sample Meeting Onboarding Card */}
        <div className="space-y-3">
          <h2 className="text-sm font-bold text-slate-500 dark:text-slate-400">نمونه آماده برای آشنایی با خروجی دانا</h2>
          <Link
            href="/m/sample-meeting"
            className="block bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-mint-500 dark:hover:border-mint-500 rounded-2xl p-5 transition group"
          >
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <img
                  src="/images/slide7_decision.jpg"
                  alt="نمونه جلسه دانا"
                  className="hidden sm:block w-20 h-20 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0 dark:opacity-90"
                />
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-mint-50 text-mint-700 dark:bg-mint-500/10 dark:text-mint-500">
                      جلسه نمونه
                    </span>
                    <span className="text-xs text-slate-400">۴ دقیقه · ۲ گوینده</span>
                  </div>
                  <h3 className="font-bold text-base group-hover:text-mint-600 dark:group-hover:text-mint-500 transition">
                    جلسه هم‌راستایی اسپرینت ۱۴ و بررسی API پرداخت
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-mint-500" />
                    شامل خلاصه، ۲ تصمیم، ۳ اقدام و رونوشت با کلمات انگلیسی
                  </p>
                </div>
              </div>
              <ArrowLeft className="w-5 h-5 text-slate-400 group-hover:text-mint-500 transition shrink-0" />
            </div>
          </Link>
        </div>

        {/* Recent Uploaded/Recorded Meetings */}
        {recentMeetings.length > 0 && (
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-slate-500 dark:text-slate-400">جلسه‌های اخیر شما</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {recentMeetings.map((m) => (
                <Link
                  key={m.publicId}
                  href={`/m/${m.publicId}`}
                  className="min-w-0 w-full overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-mint-500 dark:hover:border-mint-500 rounded-2xl p-4 transition group flex items-center justify-between gap-3"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          m.status === 'COMPLETED'
                            ? 'bg-mint-50 text-mint-700 dark:bg-mint-500/10 dark:text-mint-400'
                            : m.status === 'FAILED'
                            ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                            : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                        }`}
                      >
                        {m.status === 'COMPLETED' ? 'آماده' : m.status === 'FAILED' ? 'خطا' : 'در حال پردازش'}
                      </span>
                      <span className="text-xs text-slate-400">
                        {Math.max(1, Math.round((m.durationSeconds || 60) / 60))} دقیقه
                      </span>
                    </div>
                    <h3 className="font-bold text-sm truncate group-hover:text-mint-600 dark:group-hover:text-mint-400 transition">
                      {m.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {m.speakerCount || 1} گوینده · {m.actionCount || 0} اقدام
                    </p>
                  </div>
                  <ArrowLeft className="w-4 h-4 text-slate-400 group-hover:text-mint-500 transition shrink-0" />
                </Link>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
