import Link from "next/link";
import { notFound } from "next/navigation";
import Shell from "@/components/Shell";
import ActionButton from "@/components/ActionButton";
import StateForm from "@/components/StateForm";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fmt } from "@/lib/labels";
import { marksFor } from "@/lib/shipping";
import { lengthFit, loadSequence, type ShipLineType } from "@/lib/calc";
import { SHIPMENT_STATUS_COLORS, SHIPMENT_STATUS_LABELS } from "@/lib/shipLabels";
import { confirmDeliveryAction, deleteShipmentAction, dispatchShipmentAction } from "@/app/shipActions";

export default async function ShipmentPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser(["PRODUCTION_MANAGER", "STOREKEEPER", "SALES"]);
  const id = Number((await params).id);
  const s = await prisma.shipment.findUnique({
    where: { id },
    include: { order: { include: { customer: true, lines: true } }, items: { include: { line: true } }, createdBy: true },
  });
  if (!s) notFound();
  const canShip = user.role === "ADMIN" || user.role === "PRODUCTION_MANAGER" || user.role === "STOREKEEPER";
  const lineMarks = marksFor(s.order.lines);
  const marks = new Map(s.order.lines.map((l, i) => [l.id, lineMarks[i]]));
  const kg = s.items.reduce((a, i) => a + i.kg, 0);
  const pct = (kg / s.truckCapacityKg) * 100;
  const seq = (l: { type: string; title: string; position: number }) => loadSequence(l.type as ShipLineType, l.title) * 1000 + l.position;
  const items = [...s.items].sort((a, b) => seq(a.line) - seq(b.line));

  return (
    <Shell user={user}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="h1">
          سند تسليم <bdi dir="ltr">{s.number}</bdi>
        </h1>
        <span className={`badge ${SHIPMENT_STATUS_COLORS[s.status]}`}>{SHIPMENT_STATUS_LABELS[s.status]}</span>
        <div className="ms-auto flex flex-wrap gap-2">
          <Link href={`/shipments/${id}/print`} target="_blank" className="btn-secondary">
            طباعة السند
          </Link>
          <Link href={`/orders/${s.orderId}`} className="btn-secondary">
            الأوردر
          </Link>
          {canShip && s.status === "LOADING" && <ActionButton action={dispatchShipmentAction.bind(null, id)} label="خرجت الشاحنة" />}
          {canShip && s.status === "LOADING" && (
            <ActionButton action={deleteShipmentAction.bind(null, id)} label="حذف السند" confirmLabel="اضغط مرة أخرى للحذف" className="btn-danger" />
          )}
        </div>
      </div>

      <section className="card grid gap-2 text-sm md:grid-cols-4">
        <div>
          الأوردر: <b dir="ltr">{s.order.number}</b>
        </div>
        <div>
          العميل: <b>{s.order.customer.name}</b>
        </div>
        <div>
          المشروع: <b>{s.order.project || "—"}</b>
        </div>
        <div>
          أنشأه: {s.createdBy.name} · {s.createdAt.toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}
        </div>
        <div>
          الشاحنة: <b>{s.truckName}</b> (صندوق {fmt(s.truckBedMm / 1000, 1)} م)
        </div>
        <div>
          اللوحة: <b>{s.plate || "—"}</b>
        </div>
        <div>
          السائق: <b>{s.driverName || "—"}</b> {s.driverPhone && <a href={`tel:${s.driverPhone}`} dir="ltr" className="text-brand-700">{s.driverPhone}</a>}
        </div>
        <div>
          الحمولة: <b>{fmt(kg)} كجم</b> ({fmt(pct)}% من {fmt(s.truckCapacityKg)})
        </div>
        {s.dispatchedAt && <div>خرجت: {s.dispatchedAt.toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}</div>}
        {s.deliveredAt && (
          <div>
            استلمها: <b>{s.receivedBy}</b> · {s.deliveredAt.toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}
          </div>
        )}
        {s.notes && <div className="md:col-span-4">ملاحظات: {s.notes}</div>}
      </section>

      <section className="card overflow-x-auto">
        <h2 className="section-title">البنود المحملة</h2>
        <table className="table">
          <thead>
            <tr>
              <th>العلامة</th>
              <th>البند</th>
              <th>المادة</th>
              <th>الطول مم</th>
              <th>العدد</th>
              <th>الوزن كجم</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id}>
                <td>
                  <b dir="ltr">{marks.get(i.lineId)}</b>
                </td>
                <td>{i.line.title}</td>
                <td>
                  {i.line.materialName} {i.line.thicknessMm} مم · {i.line.color}
                </td>
                <td>
                  {fmt(i.line.lengthMm)}
                  {lengthFit(i.line.lengthMm, s.truckBedMm) !== "ok" && <span className="badge ms-1 bg-amber-100 text-amber-800">بروز</span>}
                </td>
                <td>{i.qty}</td>
                <td>{fmt(i.kg)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {s.status !== "DELIVERED" && user.role !== "SALES" && (
        <section className="card">
          <h2 className="section-title">تأكيد الاستلام في الموقع</h2>
          <StateForm action={confirmDeliveryAction.bind(null, id)} submitLabel="تم الاستلام" className="grid gap-3 md:grid-cols-3">
            <label className="field">
              <span>اسم المستلم</span>
              <input name="receivedBy" className="input" required />
            </label>
          </StateForm>
        </section>
      )}
    </Shell>
  );
}
