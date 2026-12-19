import LoginForm from "./LoginForm";
import Logo from "@/components/Logo";

export default function LoginPage() {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-steel-900 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-3">
          <Logo className="h-11 w-11" />
          <div className="text-xl font-bold">نظام المصنع</div>
        </div>
        <svg viewBox="0 0 600 320" className="absolute inset-x-0 bottom-24 mx-auto w-[90%] opacity-90" aria-hidden>
          <defs>
            <linearGradient id="roof" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#3b6fe0" stopOpacity="0.55" />
              <stop offset="1" stopColor="#3b6fe0" stopOpacity="0.05" />
            </linearGradient>
          </defs>
          <path d="M40 300V150L300 40l260 110v150" fill="url(#roof)" stroke="#6b8fe8" strokeWidth="3" />
          {Array.from({ length: 9 }).map((_, i) => {
            const x = 70 + i * 57.5;
            const y = x <= 300 ? 150 - ((x - 40) / 260) * 110 : 40 + ((x - 300) / 260) * 110;
            return <line key={i} x1={x} y1={y + 6} x2={x} y2={300} stroke="#6b8fe8" strokeOpacity="0.35" strokeWidth="2" />;
          })}
          {Array.from({ length: 7 }).map((_, i) => {
            const t = (i + 1) / 8;
            return (
              <g key={i}>
                <rect x={40 + 260 * t - 5} y={150 - 110 * t - 12} width="10" height="10" fill="#f59e0b" />
                <rect x={560 - 260 * t - 5} y={150 - 110 * t - 12} width="10" height="10" fill="#f59e0b" />
              </g>
            );
          })}
          <line x1="0" y1="300" x2="600" y2="300" stroke="#334155" strokeWidth="3" />
        </svg>
        <div className="relative max-w-md">
          <div className="text-3xl font-bold leading-snug">من مقاسات الهنجر إلى أمر الشغل في دقيقة.</div>
          <div className="mt-3 text-slate-400">تنزيل الأوردرات بالرسم، متابعة كل كيلو في المخزون، وتقرير يومي دقيق لكل ماكينة.</div>
        </div>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm space-y-6">
          <div className="flex items-center gap-3 lg:hidden">
            <Logo />
            <div className="text-lg font-bold">نظام المصنع</div>
          </div>
          <div>
            <h1 className="text-2xl font-bold">تسجيل الدخول</h1>
            <p className="mt-1 text-sm text-slate-500">ادخل باسم المستخدم وكلمة المرور</p>
          </div>
          <LoginForm />
        </div>
      </div>
    </div>
  );
}
