import Link from "next/link";
import Shell from "@/components/Shell";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getCalendar } from "@/lib/pricing";
import { scheduleMachine } from "@/lib/calc";
import { PRIORITY_LABELS } from "@/lib/labels";

const COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ef4444", "#06b6d4", "#84cc16", "#ec4899"];

// مخطط زمني تقديري لأوامر الشغل على كل ماكينة
export default async function SchedulePage() {
  const user = await requireUser(["PRODUCTION_MANAGER"]);
  const cal = await getCalendar();
  const machines = await prisma.machine.findMany({ orderBy: { id: "asc" } });
  const wos = await prisma.workOrder.findMany({
    where: { status: { not: "DONE" }, order: { status: { in: ["APPROVED", "IN_PRODUCTION"] } } },
    include: { order: { include: { customer: true } }, line: true },
  });
  const now = new Date();
  // ترتيب: الجاري أولاً ثم الأولوية ثم تاريخ التسليم
  wos.sort(
    (a, b) =>
      (a.status === "IN_PROGRESS" ? 0 : 1) - (b.status === "IN_PROGRESS" ? 0 : 1) ||
      a.order.priority - b.order.priority ||
      (a.order.dueDate?.getTime() ?? Infinity) - (b.order.dueDate?.getTime() ?? Infinity) ||
      a.sequence - b.sequence ||
      a.id - b.id,
  );
  const orderColor = new Map<number, string>();
  for (const w of wos) if (!orderColor.has(w.orderId)) orderColor.set(w.orderId, COLORS[orderColor.size % COLORS.length]);

  // التشريح أولاً، ثم التشكيل لا يبدأ قبل انتهاء تشريح نفس الأوردر
  const slitEnd = new Map<number, Date>();
  const rows: { machine: (typeof machines)[number]; slots: { w: (typeof wos)[number]; start: Date; end: Date }[] }[] = [];
  const ordered = [...machines].sort((a, b) => (a.kind === "SLITTER" ? -1 : 0) - (b.kind === "SLITTER" ? -1 : 0));
  for (const m of ordered) {
    const list = wos.filter((w) => w.machineId === m.id);
    const slots = scheduleMachine(
      list.map((w) => ({
        id: w.id,
        minutes: Math.max(1, w.plannedQty - w.producedQty) * ((w.line?.data as { minutesPerPart?: number } | null)?.minutesPerPart ?? m.minutesPerUnit),
        notBefore: w.sequence > 1 ? slitEnd.get(w.orderId) : undefined,
      })),
      now,
      cal,
    );
    const mapped = slots.map((s) => ({ w: list.find((x) => x.id === s.id)!, start: s.start, end: s.end }));
    if (m.kind === "SLITTER")
      for (const s of mapped) {
        const prev = slitEnd.get(s.w.orderId);
        if (!prev || s.end > prev) slitEnd.set(s.w.orderId, s.end);
      }
    rows.push({ machine: m, slots: mapped });
  }
  rows.sort((a, b) => a.machine.id - b.machine.id);
  const lastEnd = Math.max(now.getTime() + 86400000, ...rows.flatMap((r) => r.slots.map((s) => s.end.getTime())));
  const days = Math.min(30, Math.ceil((lastEnd - now.getTime()) / 86400000) + 1);
  const t0 = new Date(now);
  t0.setHours(0, 0, 0, 0);
  const span = days * 86400000;
  const pct = (d: Date) => ((d.getTime() - t0.getTime()) / span) * 100;

  const late = rows.flatMap((r) => r.slots).filter((s) => s.w.order.dueDate && s.end > new Date(s.w.order.dueDate.getTime() + 86400000));

  return (
    <Shell user={user}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="h1">جدولة الإنتاج</h1>
        <span className="text-sm text-slate-500">
          تقدير حسب زمن الوحدة لكل ماكينة (من الإعدادات)، الدوام {cal.startHour}:00 إلى {cal.endHour}:00، والجمعة إجازة.
        </span>
      </div>
      {late.length > 0 && (
        <div className="card border-red-200 bg-red-50 text-sm text-red-800">
          متوقع تأخر: {[...new Set(late.map((s) => s.w.order.number))].join("، ")}
        </div>
      )}
      <section className="card overflow-x-auto">
        <div style={{ minWidth: Math.max(900, days * 140) }} dir="ltr">
          <div className="relative ms-40 h-6 border-b border-slate-300 text-xs text-slate-500">
            {Array.from({ length: days }).map((_, i) => {
              const d = new Date(t0.getTime() + i * 86400000);
              return (
                <div key={i} className={`absolute top-0 border-s border-slate-300 ps-1 ${d.getDay() === 5 ? "text-red-400" : ""}`} style={{ left: `${(i / days) * 100}%` }}>
                  {d.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "2-digit" })}
                </div>
              );
            })}
          </div>
          {rows.map((r) => (
            <div key={r.machine.id} className="flex h-14 items-center border-b border-slate-100">
              <div className="w-40 shrink-0 pe-2 text-end text-sm font-semibold" dir="rtl">
                {r.machine.name}
              </div>
              <div className="relative h-10 flex-1 bg-slate-50">
                <div className="absolute top-0 h-full w-px bg-red-500" style={{ left: `${pct(now)}%` }} />
                {r.slots.map((s) => (
                  <Link
                    key={s.w.id}
                    href={`/orders/${s.w.orderId}`}
                    className="absolute top-1 h-8 overflow-hidden rounded px-1 text-[10px] leading-8 text-white"
                    style={{ left: `${pct(s.start)}%`, width: `${Math.max(0.4, pct(s.end) - pct(s.start))}%`, background: orderColor.get(s.w.orderId) }}
                    title={`${s.w.order.number} · ${s.w.order.customer.name} · ${s.w.description}\n${s.start.toLocaleString("en-GB")} → ${s.end.toLocaleString("en-GB")}`}
                  >
                    {s.w.order.number}
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
      <section className="card overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>الماكينة</th>
              <th>الأوردر</th>
              <th>العمل</th>
              <th>الأولوية</th>
              <th>البداية المتوقعة</th>
              <th>النهاية المتوقعة</th>
              <th>التسليم</th>
            </tr>
          </thead>
          <tbody>
            {rows.flatMap((r) =>
              r.slots.map((s) => {
                const isLate = s.w.order.dueDate && s.end > new Date(s.w.order.dueDate.getTime() + 86400000);
                return (
                  <tr key={s.w.id}>
                    <td>{r.machine.name}</td>
                    <td className="font-mono" dir="ltr">
                      {s.w.order.number}
                    </td>
                    <td className="text-xs">{s.w.description}</td>
                    <td>{PRIORITY_LABELS[s.w.order.priority]}</td>
                    <td>{s.start.toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}</td>
                    <td className={isLate ? "font-bold text-red-600" : ""}>{s.end.toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}</td>
                    <td>{s.w.order.dueDate?.toLocaleDateString("en-GB") ?? "—"}</td>
                  </tr>
                );
              }),
            )}
          </tbody>
        </table>
      </section>
    </Shell>
  );
}
