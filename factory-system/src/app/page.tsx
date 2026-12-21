import Link from "next/link";
import Shell from "@/components/Shell";
import Icon from "@/components/Icon";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { dailyReport } from "@/lib/dailyReport";
import { fmt, MACHINE_STATUS_COLORS, MACHINE_STATUS_LABELS, ORDER_STATUS_COLORS, ORDER_STATUS_LABELS, PRIORITY_LABELS } from "@/lib/labels";
import type { MaterialNeed } from "@/lib/orders";

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default async function Dashboard() {
  const user = await requireUser(["PRODUCTION_MANAGER", "SALES", "STOREKEEPER"]);
  const now = new Date();
  const [report, active, machines, coils, minRow, drafts] = await Promise.all([
    dailyReport(todayStr()),
    prisma.order.findMany({
      where: { status: { in: ["APPROVED", "IN_PRODUCTION"] } },
      include: { customer: true, lines: { select: { weightKg: true } }, workOrders: { select: { status: true } } },
      orderBy: [{ priority: "asc" }, { dueDate: "asc" }],
      take: 50,
    }),
    prisma.machine.findMany({
      orderBy: { id: "asc" },
      include: { workOrders: { where: { status: { not: "DONE" }, order: { status: { in: ["APPROVED", "IN_PRODUCTION"] } } }, select: { id: true } } },
    }),
    prisma.coil.findMany({ where: { status: { not: "CONSUMED" } }, include: { material: true, reservations: { where: { released: false } } } }),
    prisma.setting.findUnique({ where: { key: "minStockKg" } }),
    prisma.order.count({ where: { status: "DRAFT" } }),
  ]);
  const late = active.filter((o) => o.dueDate && o.dueDate < now);
  const backlogKg = active.reduce((a, o) => a + o.lines.reduce((b, l) => b + l.weightKg, 0), 0);
  const stockKg = coils.reduce((a, c) => a + c.remainingKg, 0);
  const reservedKg = coils.reduce((a, c) => a + c.reservations.reduce((b, r) => b + r.kg, 0), 0);
  const shortages = active.flatMap((o) =>
    ((o.materialNeeds as unknown as MaterialNeed[] | null) ?? []).filter((n) => n.requiredKg - n.reservedKg > 0.5).map((n) => ({ order: o.number, id: o.id, n })),
  );
  const minKg = Number(minRow?.value) || 500;
  const low = new Map<string, number>();
  for (const c of coils) {
    const k = `${c.material.name} ${c.thicknessMm} مم ${c.color} (${c.widthMm})`;
    low.set(k, (low.get(k) ?? 0) + c.remainingKg - c.reservations.reduce((a, r) => a + r.kg, 0));
  }
  const lowList = [...low].filter(([, kg]) => kg < minKg);
  const scrapPct = report.totals.goodKg + report.totals.scrapKg ? (report.totals.scrapKg / (report.totals.goodKg + report.totals.scrapKg)) * 100 : 0;
  const hour = now.getHours();
  const greet = hour < 12 ? "صباح الخير" : "مساء الخير";

  const Kpi = ({ icon, k, v, sub, tone }: { icon: string; k: string; v: string; sub?: string; tone: string }) => (
    <div className="card flex items-start gap-4">
      <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tone}`}>
        <Icon name={icon} className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <div className="text-xs font-medium text-slate-500">{k}</div>
        <div className="mt-0.5 text-2xl font-bold tracking-tight">{v}</div>
        {sub && <div className="text-xs text-slate-500">{sub}</div>}
      </div>
    </div>
  );

  return (
    <Shell user={user}>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <div className="text-sm text-slate-500">
            {greet}، {user.name}
          </div>
          <h1 className="h1">لوحة المتابعة</h1>
        </div>
        <div className="ms-auto flex gap-2">
          <Link href="/reports/daily" className="btn-secondary">
            <Icon name="report" className="h-4 w-4" /> التقرير اليومي
          </Link>
          <Link href="/orders/new" className="btn-primary">
            <Icon name="hangar" className="h-4 w-4" /> تنزيل أوردر هنجر
          </Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon="machine" k="إنتاج اليوم" v={`${fmt(report.totals.goodKg / 1000, 2)} طن`} sub={`${fmt(report.totals.linearM)} م.ط · ${report.totals.goodPcs} قطعة`} tone="bg-emerald-50 text-emerald-700" />
        <Kpi icon="orders" k="تحت التنفيذ" v={`${active.length} أوردر`} sub={`${fmt(backlogKg / 1000, 2)} طن · ${drafts} مسودة`} tone="bg-brand-50 text-brand-700" />
        <Kpi icon="calendar" k="متأخرة" v={String(late.length)} sub={late.length ? "تحتاج متابعة" : "كل الأوردرات في موعدها"} tone={late.length ? "bg-red-50 text-red-600" : "bg-slate-50 text-slate-500"} />
        <Kpi icon="stock" k="رصيد اللفات" v={`${fmt(stockKg / 1000, 1)} طن`} sub={`محجوز ${fmt(reservedKg / 1000, 1)} طن · تالف اليوم ${fmt(scrapPct)}%`} tone="bg-amber-50 text-amber-700" />
      </div>

      {(shortages.length > 0 || lowList.length > 0) && (
        <section className="card border-red-200 bg-gradient-to-l from-red-50 to-white">
          <div className="section-title text-red-800">
            ⚠ تنبيهات المخزون
            <Link href="/inventory/planning" className="ms-auto text-sm font-medium text-brand-700 underline">
              خطة الشراء المقترحة
            </Link>
          </div>
          <ul className="space-y-1.5 text-sm">
            {shortages.map((s, i) => (
              <li key={i}>
                أوردر{" "}
                <Link className="font-mono font-semibold underline" dir="ltr" href={`/orders/${s.id}`}>
                  {s.order}
                </Link>{" "}
                ينقصه {fmt(s.n.requiredKg - s.n.reservedKg)} كجم من {s.n.materialName} {s.n.thicknessMm} مم {s.n.color}
              </li>
            ))}
            {lowList.map(([k, kg]) => (
              <li key={k}>
                {k}: المتاح {fmt(kg)} كجم فقط (حد الطلب {fmt(minKg)})
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <section className="card overflow-x-auto p-0">
          <div className="section-title px-5 pt-5">الأوردرات الجارية</div>
          <table className="table">
            <thead>
              <tr>
                <th>الأوردر</th>
                <th>العميل</th>
                <th>الوزن</th>
                <th>التسليم</th>
                <th>الإنجاز</th>
                <th>الحالة</th>
              </tr>
            </thead>
            <tbody>
              {active.map((o) => {
                const done = o.workOrders.filter((w) => w.status === "DONE").length;
                const pct = o.workOrders.length ? Math.round((done / o.workOrders.length) * 100) : 0;
                const isLate = o.dueDate && o.dueDate < now;
                return (
                  <tr key={o.id}>
                    <td>
                      <Link className="font-mono font-semibold text-brand-700 hover:underline" dir="ltr" href={`/orders/${o.id}`}>
                        {o.number}
                      </Link>
                      {o.priority === 1 && <span className="badge ms-2 bg-red-100 text-red-700">{PRIORITY_LABELS[1]}</span>}
                    </td>
                    <td>{o.customer.name}</td>
                    <td>{fmt(o.lines.reduce((a, l) => a + l.weightKg, 0) / 1000, 2)} طن</td>
                    <td className={isLate ? "font-bold text-red-600" : ""}>{o.dueDate?.toLocaleDateString("en-GB") ?? "—"}</td>
                    <td>
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-100">
                          <div className={`h-2 rounded-full ${isLate ? "bg-red-500" : "bg-emerald-500"}`} style={{ width: `${pct}%` }} />
                        </div>
                        <span className="text-xs text-slate-500">{pct}%</span>
                      </div>
                    </td>
                    <td>
                      <span className={`badge ${ORDER_STATUS_COLORS[o.status]}`}>{ORDER_STATUS_LABELS[o.status]}</span>
                    </td>
                  </tr>
                );
              })}
              {!active.length && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    لا توجد أوردرات تحت التنفيذ
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>

        <section className="card">
          <div className="section-title">المكائن الآن</div>
          <div className="space-y-2">
            {machines.map((m) => {
              const today = report.machineRows.find((r) => r.id === m.id);
              return (
                <Link key={m.id} href={`/operator?machine=${m.id}`} className="flex items-center gap-3 rounded-xl border border-slate-100 p-3 transition hover:border-slate-300 hover:bg-slate-50">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${MACHINE_STATUS_COLORS[m.status]} ${m.status === "RUNNING" ? "animate-pulse" : ""}`} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{m.name}</div>
                    <div className="text-xs text-slate-500">
                      {MACHINE_STATUS_LABELS[m.status]} · {m.workOrders.length} بالطابور
                    </div>
                  </div>
                  <div className="text-end text-xs text-slate-500">
                    <div className="font-semibold text-slate-800">{fmt((today?.goodKg ?? 0) / 1000, 2)} طن</div>
                    اليوم
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      </div>
    </Shell>
  );
}
