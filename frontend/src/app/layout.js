import './globals.css';

export const metadata = {
  title: 'دانا | دستیار هوشمند صورت‌جلسه و پیگیری اقدامات',
  description: 'تبدیل صدای جلسات به متن فارسی، استخراج تصمیم‌ها، چرایی و لیست اقدامات با مالک مشخص',
};

export default function RootLayout({ children }) {
  return (
    <html lang="fa" dir="rtl" suppressHydrationWarning>
      <head>
        <link
          href="https://cdn.jsdelivr.net/gh/rastikerdar/vazirmatn@v33.003/Vazirmatn-font-face.css"
          rel="stylesheet"
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{if(localStorage.getItem('dana_theme')==='dark'){document.documentElement.classList.add('dark');}}catch(e){}})();`,
          }}
        />
      </head>
      <body suppressHydrationWarning className="min-h-screen bg-[#FAF8F4] text-slate-900 dark:bg-slate-950 dark:text-slate-100 transition-colors overflow-x-hidden">
        {children}
      </body>
    </html>
  );
}
