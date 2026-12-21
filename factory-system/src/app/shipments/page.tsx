import Link from "next/link";
import Shell from "@/components/Shell";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fmt } from "@/lib/labels";
import { SHIPMENT_STATUS_COLORS, SHIPMENT_STATUS_LABELS } from "@/lib/shipLabels";

export default async function ShipmentsPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const user = await requireUser(["PRODUCTION_MANAGER", "STOREKEEPER", "SALES"]);
  const sp = await searchParams;
  const status = sp.status && sp.status in SHIPMENT_STATUS_LABELS ? sp.status : undefined;
  const q = sp.q?.trim();
  const [shipments, readyOrders] = await Promise.all([
    prisma.shipment.findMany({
      where: {
        ...(status ? { status: status as never } : {}),
        ...(q
          ? { OR: [{ number: { contains: q } }, { plate: { contains: q } }, { order: { number: { contains: q } } }, { order: { customer: { name: { contains: q } } } }] }
          : {}),
      },
      include: { order: { include: { customer: true } }, items: true },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    // أوردرات فيها إنتاج لم يُحمّل بعد
    prisma.order.findMany({
      where: { status: { in: ["IN_PRODUCTION", "COMPLETED"] } },
      include: { customer: true, lines: { select: { id: true, weightKg: true, quantity: true } }, workOrders: { select: { lineId: true, producedQty: true } }, shipments: { include: { items: true } } },
      orderBy: { dueDate: "asc" },
    }),
  ]);

  const waiting = readyOrders
    .map((o) => {
      let kg = 0;
      for (const l of o.lines) {
        const produced = Math.min(l.quantity, o.workOrders.filter((w) => w.lineId === l.id).reduce((a, w) => a + w.producedQty, 0));
        const shipped = o.shipments.flatMap((s) => s.items).filter((i) => i.lineId === l.id).reduce((a, i) => a + i.qty, 0);
        kg += Math.max(0, produced - shipped) * (l.quantity ? l.weightKg / l.quantity : 0);
      }
      return { o, kg };
    })
    .filter((x) => x.kg > 1);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const outToday = shipments.filter((s) => s.dispatchedAt && s.dispatchedAt >= today);
  const onRoad = shipments.filter((s) => s.status === "DISPATCHED");
  const canShip = user.role === "ADMIN" || user.role === "PRODUCTION_MANAGER" || user.role === "STOREKEEPER";

  return (
    <Shell user={user}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="h1">التحميل والتسليم</h1>
        <form className="flex flex-wrap gap-2">
          <input name="q" defaultValue={q} placeholder="رقم السند أو اللوحة أو العميل" className="input w-64" />
          <select name="status" defaultValue={status ?? ""} className="input w-40">
            <option value="">كل الحالات</option>
            {Object.entries(SHIPMENT_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <button className="btn-secondary">بحث</button>
        </form>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="خرج اليوم" value={`${outToday.length} شاحنة`} sub={`${fmt(outToday.reduce((a, s) => a + s.items.reduce((b, i) => b + i.kg, 0), 0) / 1000, 2)} طن`} />
        <Stat label="في الطريق الآن" value={`${onRoad.length} شاحنة`} sub="بانتظار تأكيد الاستلام" />
        <Stat label="جاهز في الساحة" value={`${fmt(waiting.reduce((a, w) => a + w.kg, 0) / 1000, 2)} طن`} sub={`${waiting.length} أوردر`} />
      </div>

      {waiting.length > 0 && (
        <section className="card">
          <h2 className="section-title">إنتاج جاهز ينتظر التحميل</h2>
          <div className="flex flex-wrap gap-2">
            {waiting.map(({ o, kg }) => (
              <Link key={o.id} href={canShip ? `/orders/${o.id}/ship` : `/orders/${o.id}`} className="rounded-xl border border-slate-200 px-3 py-2 text-sm hover:border-brand-500">
                <b dir="ltr">{o.number}</b> · {o.customer.name} · <b>{fmt(kg / 1000, 2)} طن</b>
                {o.dueDate && <span className="text-slate-500"> · تسليم {o.dueDate.toLocaleDateString("en-GB")}</span>}
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="card overflow-x-auto p-0">
        <table className="table whitespace-nowrap">
          <thead>
            <tr>
              <th>السند</th>
              <th>الأوردر</th>
              <th>العميل</th>
              <th>الشاحنة</th>
              <th>السائق</th>
              <th>الوزن كجم</th>
              <th>الحالة</th>
              <th>التاريخ</th>
            </tr>
          </thead>
          <tbody>
            {shipments.map((s) => (
              <tr key={s.id}>
                <td>
                  <Link href={`/shipments/${s.id}`} className="font-semibold text-brand-700 hover:underline" dir="ltr">
                    {s.number}
                  </Link>
                </td>
                <td dir="ltr" className="text-end">
                  {s.order.number}
                </td>
                <td>{s.order.customer.name}</td>
                <td>
                  {s.truckName} {s.plate && <span className="text-slate-500">· {s.plate}</span>}
                </td>
                <td>{s.driverName ?? "—"}</td>
                <td>{fmt(s.items.reduce((a, i) => a + i.kg, 0))}</td>
                <td>
                  <span className={`badge ${SHIPMENT_STATUS_COLORS[s.status]}`}>{SHIPMENT_STATUS_LABELS[s.status]}</span>
                </td>
                <td>{(s.deliveredAt ?? s.dispatchedAt ?? s.createdAt).toLocaleDateString("en-GB")}</td>
              </tr>
            ))}
            {!shipments.length && (
              <tr>
                <td colSpan={8} className="py-8 text-center text-slate-500">
                  لا توجد سندات تسليم بعد. افتح أوردراً فيه إنتاج جاهز واضغط «سند تحميل جديد».
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="card">
      <div className="text-sm text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-bold text-slate-900">{value}</div>
      <div className="text-xs text-slate-500">{sub}</div>
    </div>
  );
}
