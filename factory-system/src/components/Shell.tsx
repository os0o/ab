import Link from "next/link";
import type { User } from "@prisma/client";
import { ROLE_LABELS } from "@/lib/auth";
import { logoutAction } from "@/app/actions";

const NAV = [
  { href: "/", label: "لوحة المتابعة", roles: ["PRODUCTION_MANAGER", "SALES", "STOREKEEPER"] },
  { href: "/orders/new", label: "تنزيل أوردر", roles: ["PRODUCTION_MANAGER", "SALES"] },
  { href: "/orders", label: "الأوردرات", roles: ["PRODUCTION_MANAGER", "SALES", "STOREKEEPER"] },
  { href: "/operator", label: "شاشة المشغل", roles: ["PRODUCTION_MANAGER", "OPERATOR"] },
  { href: "/machines", label: "المكائن", roles: ["PRODUCTION_MANAGER", "OPERATOR", "TECHNICIAN"] },
  { href: "/inventory", label: "المخزن", roles: ["PRODUCTION_MANAGER", "STOREKEEPER", "PURCHASING"] },
  { href: "/library", label: "مكتبة الأشكال", roles: ["PRODUCTION_MANAGER", "SALES"] },
  { href: "/schedule", label: "الجدولة", roles: ["PRODUCTION_MANAGER"] },
  { href: "/maintenance", label: "الصيانة", roles: ["PRODUCTION_MANAGER", "TECHNICIAN", "OPERATOR"] },
  { href: "/quality", label: "الجودة", roles: ["PRODUCTION_MANAGER", "QUALITY"] },
  { href: "/purchasing", label: "المشتريات", roles: ["PRODUCTION_MANAGER", "PURCHASING", "STOREKEEPER"] },
  { href: "/settings", label: "الإعدادات", roles: [] as string[] },
];

export default function Shell({ user, children }: { user: User; children: React.ReactNode }) {
  const nav = NAV.filter((n) => user.role === "ADMIN" || n.roles.includes(user.role));
  return (
    <div className="min-h-screen">
      <header className="no-print sticky top-0 z-20 border-b border-slate-200 bg-slate-900 text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-1 px-4 py-2">
          <Link href="/" className="me-4 text-lg font-bold">
            🏭 نظام المصنع
          </Link>
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="rounded px-2.5 py-1.5 text-sm hover:bg-slate-700">
              {n.label}
            </Link>
          ))}
          <div className="ms-auto flex items-center gap-3 text-sm">
            <span className="text-slate-300">
              {user.name} · {ROLE_LABELS[user.role]}
            </span>
            <form action={logoutAction}>
              <button className="rounded bg-slate-700 px-3 py-1 hover:bg-slate-600">خروج</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl space-y-4 p-4">{children}</main>
    </div>
  );
}
