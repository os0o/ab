import Link from "next/link";
import Shell from "@/components/Shell";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fmt, MACHINE_STATUS_COLORS, MACHINE_STATUS_LABELS, ORDER_STATUS_COLORS, ORDER_STATUS_LABELS } from "@/lib/labels";
import type { MaterialNeed } from "@/lib/orders";

export default async function Dashboard() {
  const user = await requireUser(["PRODUCTION_MANAGER", "SALES", "STOREKEEPER"]);
  const now = new Date();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [statusCounts, active, machines, todayLogs, coils, minRow] = await Promise.all([
    prisma.order.groupBy({ by: ["status"], _count: true }),
    prisma.order.findMany({
      where: { status: { in: ["DRAFT", "APPROVED", "IN_PRODUCTION"] } },
      include: { customer: true, workOrders: { select: { status: true } } },
      orderBy: [{ priority: "asc" }, { dueDate: "asc" }],
      take: 50,
    }),
    prisma.machine.findMany({
      orderBy: { id: "asc" },
      include: { workOrders: { where: { status: { not: "DONE" }, order: { status: { in: ["APPROVED", "IN_PRODUCTION"] } } }, select: { id: true } } },
    }),
    prisma.productionLog.aggregate({ where: { createdAt: { gte: today } }, _sum: { goodQty: true, scrapQty: true } }),
    prisma.coil.findMany({ where: { status: { not: "CONSUMED" } }, include: { material: true, reservations: { where: { released: false } } } }),
    prisma.setting.findUnique({ where: { key: "minStockKg" } }),
  ]);
  const [duePlans, openMaint, parts] = await Promise.all([
    prisma.maintenancePlan.findMany({ where: { active: true, nextDue: { lte: new Date(Date.now() + 3 * 86400000) } }, include: { machine: true } }),
    prisma.maintenanceRequest.findMany({ where: { status: { not: "DONE" } }, include: { machine: true } }),
    prisma.sparePart.findMany(),
  ]);
  const lowParts = parts.filter((p) => p.qty <= p.minQty);
  const count = (s: string) => statusCounts.find((c) => c.status === s)?._count ?? 0;
  const late = active.filter((o) => o.dueDate && o.dueDate < now);
  const shortages = active.flatMap((o) =>
    ((o.materialNeeds as unknown as MaterialNeed[] | null) ?? [])
      .filter((n) => n.requiredKg - n.reservedKg > 0.5)
      .map((n) => ({ order: o.number, id: o.id, n })),
  );
  const minKg = Number(minRow?.value) || 500;
  const low = new Map<string, number>();
  for (const c of coils) {
    const k = `${c.material.name} ${c.thicknessMm} مم ${c.color} (${c.widthMm})`;
    low.set(k, (low.get(k) ?? 0) + c.remainingKg - c.reservations.reduce((a, r) => a + r.kg, 0));
  }
  const lowList = [...low].filter(([, kg]) => kg < minKg);
  const good = todayLogs._sum.goodQty ?? 0;
  const scrap = todayLogs._sum.scrapQty ?? 0;

  const Stat = ({ label, value, tone = "" }: { label: string; value: string | number; tone?: string }) => (
    <div className="card">
      <div className="text-sm text-slate-500">{label}</div>
      <div className={`text-2xl font-bold ${tone}`}>{value}</div>
    </div>
  );

  return (
    <Shell user={user}>
      <h1 className="h1">لوحة مدير الإنتاج</h1>
      <div className="grid gap-3 md:grid-cols-6">
        <Stat label="مسودات بانتظار الاعتماد" value={count("DRAFT")} />
        <Stat label="معتمدة" value={count("APPROVED")} />
        <Stat label="قيد التنفيذ" value={count("IN_PRODUCTION")} tone="text-amber-600" />
        <Stat label="متأخرة" value={late.length} tone={late.length ? "text-red-600" : ""} />
        <Stat label="إنتاج اليوم (قطعة)" value={good} tone="text-green-700" />
        <Stat label="نسبة التالف اليوم" value={good + scrap ? `${fmt((scrap / (good + scrap)) * 100)}%` : "—"} />
      </div>

      <section className="card">
        <h2 className="mb-2 font-bold">حالة المكائن الآن</h2>
        <div className="grid gap-2 md:grid-cols-5">
          {machines.map((m) => (
            <Link key={m.id} href={`/operator?machine=${m.id}`} className="flex items-center gap-2 rounded-lg border border-slate-200 p-3 hover:bg-slate-50">
              <span className={`h-4 w-4 rounded-full ${MACHINE_STATUS_COLORS[m.status]}`} />
              <div>
                <div className="font-semibold">{m.name}</div>
                <div className="text-xs text-slate-500">
                  {MACHINE_STATUS_LABELS[m.status]} · {m.workOrders.length} بالطابور
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {(shortages.length > 0 || lowList.length > 0) && (
        <section className="card border-red-200 bg-red-50">
          <h2 className="mb-2 font-bold text-red-800">تنبيهات المخزون</h2>
          <ul className="list-disc space-y-1 ps-5 text-sm">
            {shortages.map((s, i) => (
              <li key={i}>
                أوردر{" "}
                <Link className="underline" href={`/orders/${s.id}`}>
                  {s.order}
                </Link>
                : نقص {fmt(s.n.requiredKg - s.n.reservedKg)} كجم من {s.n.materialName} {s.n.thicknessMm} مم {s.n.color}
              </li>
            ))}
            {lowList.map(([k, kg]) => (
              <li key={k}>
                {k}: المتاح {fmt(kg)} كجم (تحت حد الطلب {minKg})
              </li>
            ))}
          </ul>
        </section>
      )}

      {(duePlans.length > 0 || openMaint.length > 0 || lowParts.length > 0) && (
        <section className="card border-amber-200 bg-amber-50">
          <h2 className="mb-2 font-bold text-amber-900">
            تنبيهات الصيانة{" "}
            <Link href="/maintenance" className="text-sm font-normal underline">
              فتح الصيانة
            </Link>
          </h2>
          <ul className="list-disc space-y-1 ps-5 text-sm">
            {openMaint.map((m) => (
              <li key={`r${m.id}`}>
                {m.kind === "BREAKDOWN" ? "عطل مفتوح" : "صيانة مفتوحة"}: {m.machine.name} · {m.description}
              </li>
            ))}
            {duePlans.map((p) => (
              <li key={`p${p.id}`}>
                صيانة وقائية {p.nextDue < now ? "متأخرة" : "مستحقة قريباً"}: {p.machine.name} · {p.title} ({p.nextDue.toLocaleDateString("en-GB")})
              </li>
            ))}
            {lowParts.map((p) => (
              <li key={`s${p.id}`}>
                قطعة غيار تحت الحد الأدنى: {p.name} ({p.qty} {p.unit})
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card overflow-x-auto p-0">
        <h2 className="p-4 pb-2 font-bold">الأوردرات الجارية</h2>
        <table className="table">
          <thead>
            <tr>
              <th>رقم</th>
              <th>العميل</th>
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
                    <Link className="font-mono text-blue-700 underline" href={`/orders/${o.id}`}>
                      {o.number}
                    </Link>
                  </td>
                  <td>{o.customer.name}</td>
                  <td className={isLate ? "font-bold text-red-600" : ""}>{o.dueDate?.toLocaleDateString("en-GB") ?? "—"}</td>
                  <td>
                    <div className="h-2 w-40 rounded bg-slate-200">
                      <div className="h-2 rounded bg-green-500" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="text-xs text-slate-500">{pct}%</span>
                  </td>
                  <td>
                    <span className={`badge ${ORDER_STATUS_COLORS[o.status]}`}>{ORDER_STATUS_LABELS[o.status]}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </Shell>
  );
}
