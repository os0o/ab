import type { User } from "@prisma/client";
import { ROLE_LABELS } from "@/lib/auth";
import { logoutAction } from "@/app/actions";
import { prisma } from "@/lib/db";
import SideNav, { type NavItem } from "./SideNav";
import Logo from "./Logo";
import Icon from "./Icon";

const NAV: (NavItem & { roles: string[]; extra?: boolean })[] = [
  { href: "/", label: "لوحة المتابعة", icon: "dashboard", roles: ["PRODUCTION_MANAGER", "SALES", "STOREKEEPER"] },
  { href: "/orders/new", label: "تنزيل أوردر", icon: "hangar", roles: ["PRODUCTION_MANAGER", "SALES"] },
  { href: "/orders", label: "الأوردرات", icon: "orders", roles: ["PRODUCTION_MANAGER", "SALES", "STOREKEEPER"] },
  { href: "/operator", label: "شاشة المشغل", icon: "operator", roles: ["PRODUCTION_MANAGER", "OPERATOR"] },
  { href: "/inventory", label: "المخزون", icon: "stock", roles: ["PRODUCTION_MANAGER", "STOREKEEPER", "PURCHASING"] },
  { href: "/shipments", label: "التحميل والتسليم", icon: "truck", roles: ["PRODUCTION_MANAGER", "STOREKEEPER", "SALES"] },
  { href: "/reports/daily", label: "التقرير اليومي", icon: "report", roles: ["PRODUCTION_MANAGER", "STOREKEEPER", "SALES"] },
  { href: "/reports/profit", label: "الربحية", icon: "coins", roles: ["PRODUCTION_MANAGER"] },
  { href: "/library", label: "مكتبة الأشكال", icon: "library", roles: ["PRODUCTION_MANAGER", "SALES"] },
  { href: "/machines", label: "المكائن", icon: "machine", roles: ["PRODUCTION_MANAGER", "OPERATOR", "TECHNICIAN"], extra: true },
  { href: "/schedule", label: "الجدولة", icon: "calendar", roles: ["PRODUCTION_MANAGER"], extra: true },
  { href: "/maintenance", label: "الصيانة", icon: "wrench", roles: ["PRODUCTION_MANAGER", "TECHNICIAN", "OPERATOR"], extra: true },
  { href: "/quality", label: "الجودة", icon: "check", roles: ["PRODUCTION_MANAGER", "QUALITY"], extra: true },
  { href: "/purchasing", label: "المشتريات", icon: "cart", roles: ["PRODUCTION_MANAGER", "PURCHASING", "STOREKEEPER"], extra: true },
  { href: "/settings", label: "الإعدادات", icon: "settings", roles: [] },
];

export default async function Shell({ user, children }: { user: User; children: React.ReactNode }) {
  const [extrasRow, companyRow] = await Promise.all([
    prisma.setting.findUnique({ where: { key: "extraModules" } }),
    prisma.setting.findUnique({ where: { key: "companyName" } }),
  ]);
  const extras = extrasRow?.value === "1";
  const items = NAV.filter((n) => (extras || !n.extra) && (user.role === "ADMIN" || n.roles.includes(user.role))).map(({ href, label, icon }) => ({ href, label, icon }));
  const company = companyRow?.value || "نظام المصنع";
  const initials = user.name.trim().slice(0, 1);

  return (
    <div className="min-h-screen lg:flex">
      <aside className="no-print sticky top-0 z-30 bg-steel-900 text-slate-300 lg:h-screen lg:w-64 lg:shrink-0 lg:overflow-y-auto">
        <div className="flex items-center gap-3 px-5 py-4 lg:py-6">
          <Logo />
          <div className="min-w-0">
            <div className="truncate text-base font-bold text-white">{company}</div>
            <div className="text-xs text-slate-400">أوردرات · مخزون · تقارير</div>
          </div>
          <form action={logoutAction} className="ms-auto lg:hidden">
            <button className="rounded-lg p-2 text-slate-400 hover:bg-steel-700 hover:text-white" title="خروج">
              <Icon name="logout" />
            </button>
          </form>
        </div>
        <SideNav items={items} />
        <div className="hidden border-t border-white/5 px-5 py-4 lg:block">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-600 font-bold text-white">{initials}</div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-white">{user.name}</div>
              <div className="text-xs text-slate-400">{ROLE_LABELS[user.role]}</div>
            </div>
            <form action={logoutAction}>
              <button className="rounded-lg p-2 text-slate-400 transition hover:bg-steel-700 hover:text-white" title="خروج">
                <Icon name="logout" />
              </button>
            </form>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 space-y-5 p-4 md:p-6 lg:p-8">{children}</main>
    </div>
  );
}
