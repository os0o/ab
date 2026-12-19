"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon from "./Icon";

export type NavItem = { href: string; label: string; icon: string };

export default function SideNav({ items }: { items: NavItem[] }) {
  const path = usePathname();
  // أطول مسار مطابق هو النشط (حتى لا تتفعل "الأوردرات" في صفحة "تنزيل أوردر")
  const active = items
    .filter((i) => (i.href === "/" ? path === "/" : path === i.href || path.startsWith(i.href + "/")))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  return (
    <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-1 lg:flex-col lg:overflow-visible lg:pb-6">
      {items.map((i) => {
        const on = i.href === active;
        return (
          <Link
            key={i.href}
            href={i.href}
            className={`flex shrink-0 items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-medium transition ${
              on ? "bg-brand-600 text-white shadow-lg shadow-brand-900/40" : "text-slate-300 hover:bg-steel-700 hover:text-white"
            }`}
          >
            <Icon name={i.icon} className={`h-5 w-5 ${on ? "text-white" : "text-slate-400"}`} />
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}
