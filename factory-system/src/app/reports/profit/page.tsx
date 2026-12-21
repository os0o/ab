import Link from "next/link";
import Shell from "@/components/Shell";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fmt, ORDER_STATUS_COLORS, ORDER_STATUS_LABELS } from "@/lib/labels";
import { orderCosts } from "@/lib/costing";

// ربحية الأوردرات المعتمدة في الشهر: سعر البيع مقابل التكلفة الفعلية
export default async function ProfitPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const user = await requireUser(["PRODUCTION_MANAGER"]);
  const sp = await searchParams;
  const now = new Date();
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const [y, m] = month.split("-").map(Number);
  const from = new Date(y, m - 1, 1);
  const to = new Date(y, m, 1);
  const prev = new Date(y, m - 2, 1);
  const next = new Date(y, m, 1);
  const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

  const orders = await prisma.order.findMany({
    where: { approvedAt: { gte: from, lt: to }, status: { not: "CANCELLED" } },
    include: { customer: true, lines: { select: { weightKg: true } } },
    orderBy: { approvedAt: "asc" },
  });
  const costs = await orderCosts(orders.map((o) => o.id));
  const rows = orders.map((o) => {
    const c = costs.get(o.id)!;
    const kg = o.lines.reduce((a, l) => a + l.weightKg, 0);
    // الأوردر الذي لم يكتمل إنتاجه نعرض تقديره، والمكتمل نعرض فعله
    const r = c.final ? c.actual : c.estimate;
    return { o, c, r, kg, final: c.final };
  });
  const sum = (f: (x: (typeof rows)[number]) => number) => rows.reduce((a, x) => a + f(x), 0);
  const revenue = sum((x) => x.r.revenue);
  const cost = sum((x) => x.r.total);
  const profit = revenue - cost;
  const losses = rows.filter((x) => x.r.profit < 0);

  const byCustomer = new Map<string, { revenue: number; profit: number; n: number; kg: number }>();
  for (const x of rows) {
    const e = byCustomer.get(x.o.customer.name) ?? { revenue: 0, profit: 0, n: 0, kg: 0 };
    e.revenue += x.r.revenue;
    e.profit += x.r.profit;
    e.kg += x.kg;
    e.n++;
    byCustomer.set(x.o.customer.name, e);
  }
  const customers = [...byCustomer].sort((a, b) => b[1].profit - a[1].profit);
  const tone = (p: number) => (p < 0 ? "text-red-600" : p < 8 ? "text-amber-600" : "text-green-700");
  const pct = (p: number, r: number) => (r > 0 ? Math.round((p / r) * 1000) / 10 : 0);

  return (
    <Shell user={user}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="h1">ربحية الأوردرات</h1>
        <form className="flex flex-wrap gap-2">
          <Link href={`?month=${ym(prev)}`} className="btn-secondary">
            → الشهر السابق
          </Link>
          <input type="month" name="month" defaultValue={month} className="input w-44" />
          <button className="btn-secondary">عرض</button>
          <Link href={`?month=${ym(next)}`} className="btn-secondary">
            الشهر التالي ←
          </Link>
        </form>
      </div>
      <p className="text-sm text-slate-500">
        الأوردرات المعتمدة في الشهر. التكلفة الفعلية = المادة بوزن الميزان بتكلفة كل لفة + ساعات المكائن + أجرة الشاحنات + المصاريف العامة. الأوردر الذي لم يكتمل إنتاجه يظهر بتقديره.
      </p>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi k="المبيعات قبل الضريبة" v={fmt(revenue)} sub={`أوردر ${rows.length}`} />
        <Kpi k="التكلفة" v={fmt(cost)} />
        <Kpi k="الربح" v={fmt(profit)} tone={tone(pct(profit, revenue))} />
        <Kpi k="هامش الربح" v={`${pct(profit, revenue)}%`} tone={tone(pct(profit, revenue))} />
        <Kpi k="أوردرات خاسرة" v={String(losses.length)} sub={losses.length ? fmt(losses.reduce((a, x) => a + x.r.profit, 0)) : "لا يوجد"} tone={losses.length ? "text-red-600" : ""} />
      </div>

      <section className="card overflow-x-auto p-0">
        <table className="table whitespace-nowrap">
          <thead>
            <tr>
              <th>الأوردر</th>
              <th>العميل</th>
              <th>الحالة</th>
              <th>الوزن طن</th>
              <th>البيع</th>
              <th>المادة</th>
              <th>المكائن</th>
              <th>النقل</th>
              <th>عامة</th>
              <th>التكلفة</th>
              <th>الربح</th>
              <th>الهامش</th>
              <th>تكلفة الطن</th>
              <th>هدر المادة</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ o, c, r, kg, final }) => {
              const variance = final ? c.actual.materialKg - c.estimate.materialKg : 0;
              return (
                <tr key={o.id}>
                  <td>
                    <Link href={`/orders/${o.id}`} className="font-semibold text-brand-700 hover:underline" dir="ltr">
                      {o.number}
                    </Link>
                    {!final && <div className="text-xs text-slate-400">تقدير</div>}
                    {c.unissuedKg > 0 && <div className="text-xs text-amber-700">صرف غير مسجّل {fmt(c.unissuedKg)} كجم</div>}
                  </td>
                  <td>{o.customer.name}</td>
                  <td>
                    <span className={`badge ${ORDER_STATUS_COLORS[o.status]}`}>{ORDER_STATUS_LABELS[o.status]}</span>
                  </td>
                  <td>{fmt(kg / 1000, 2)}</td>
                  <td>{fmt(r.revenue)}</td>
                  <td>{fmt(r.material)}</td>
                  <td>{fmt(r.machine)}</td>
                  <td>{fmt(r.transport)}</td>
                  <td>{fmt(r.overhead)}</td>
                  <td className="font-semibold">{fmt(r.total)}</td>
                  <td className={`font-bold ${tone(r.marginPct)}`}>
                    <bdi dir="ltr">{fmt(r.profit)}</bdi>
                  </td>
                  <td className={tone(r.marginPct)}>
                    <bdi dir="ltr">{r.marginPct}%</bdi>
                  </td>
                  <td>{kg > 0 ? fmt((r.total / kg) * 1000) : "—"}</td>
                  <td className={variance > 0.5 ? "text-red-600" : ""}>{final ? <><bdi dir="ltr">{`${variance > 0 ? "+" : ""}${fmt(variance)}`}</bdi> كجم</> : "—"}</td>
                </tr>
              );
            })}
            {!rows.length && (
              <tr>
                <td colSpan={14} className="py-8 text-center text-slate-500">
                  لا توجد أوردرات معتمدة في هذا الشهر
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {customers.length > 0 && (
        <section className="card overflow-x-auto">
          <h2 className="section-title">الربح حسب العميل</h2>
          <table className="table whitespace-nowrap">
            <thead>
              <tr>
                <th>العميل</th>
                <th>الأوردرات</th>
                <th>الوزن طن</th>
                <th>المبيعات</th>
                <th>الربح</th>
                <th>الهامش</th>
              </tr>
            </thead>
            <tbody>
              {customers.map(([name, e]) => (
                <tr key={name}>
                  <td>{name}</td>
                  <td>{e.n}</td>
                  <td>{fmt(e.kg / 1000, 2)}</td>
                  <td>{fmt(e.revenue)}</td>
                  <td className={`font-bold ${tone(pct(e.profit, e.revenue))}`}>
                    <bdi dir="ltr">{fmt(e.profit)}</bdi>
                  </td>
                  <td>
                    <bdi dir="ltr">{pct(e.profit, e.revenue)}%</bdi>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </Shell>
  );
}

function Kpi({ k, v, sub, tone = "" }: { k: string; v: string; sub?: string; tone?: string }) {
  return (
    <div className="card">
      <div className="text-sm text-slate-500">{k}</div>
      <div className={`mt-1 text-2xl font-bold ${tone || "text-slate-900"}`}>
        <bdi dir="ltr">{v}</bdi>
      </div>
      {sub && (
        <div className="text-xs text-slate-500">
          <bdi dir="ltr">{sub}</bdi>
        </div>
      )}
    </div>
  );
}
