import Link from "next/link";
import { notFound } from "next/navigation";
import Shell from "@/components/Shell";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { COIL_STATUS_LABELS, fmt, MOVEMENT_LABELS } from "@/lib/labels";

// بطاقة اللفة: من أين جاءت، وأين ذهب كل كيلو منها
export default async function CoilPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser(["STOREKEEPER", "PRODUCTION_MANAGER", "PURCHASING"]);
  const id = Number((await params).id);
  const coil = await prisma.coil.findUnique({
    where: { id },
    include: {
      material: true,
      reservations: { where: { released: false }, include: { order: true } },
      movements: { include: { workOrder: { include: { order: true, machine: true } } }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!coil) notFound();
  let balance = 0;
  const rows = coil.movements.map((m) => {
    if (m.type === "RECEIPT") balance += m.kg;
    if (m.type === "ISSUE") balance -= m.kg;
    if (m.type === "ADJUST") balance += m.kg;
    return { m, balance };
  });
  const issued = coil.movements.filter((m) => m.type === "ISSUE").reduce((a, m) => a + m.kg, 0);
  const adjust = coil.movements.filter((m) => m.type === "ADJUST").reduce((a, m) => a + m.kg, 0);
  return (
    <Shell user={user}>
      <div className="flex items-center gap-3">
        <h1 className="h1">
          بطاقة اللفة <bdi dir="ltr">{coil.code}</bdi>
        </h1>
        <span className="badge bg-slate-100">{COIL_STATUS_LABELS[coil.status]}</span>
        {coil.isRemnant && <span className="badge bg-amber-100 text-amber-800">بواقي</span>}
        <Link href={`/inventory/coil/${coil.id}/label`} target="_blank" className="btn-secondary ms-auto">
          طباعة ملصق QR
        </Link>
      </div>
      <section className="card grid gap-2 text-sm md:grid-cols-4">
        <div>المادة: <b>{coil.material.name}</b></div>
        <div>السماكة: <b>{coil.thicknessMm} مم</b></div>
        <div>اللون: <b>{coil.color}</b></div>
        <div>{coil.form === "PLATE" ? <>الألواح: <b>{coil.widthMm} × {coil.plateLengthMm} مم</b></> : <>العرض: <b>{coil.widthMm} مم</b></>}</div>
        <div>الوزن عند الاستلام: <b>{fmt(coil.weightKg)} كجم</b></div>
        <div>المصروف: <b>{fmt(issued)} كجم</b></div>
        <div>تسويات الجرد: <b>{fmt(adjust)} كجم</b></div>
        <div>المتبقي: <b>{fmt(coil.remainingKg)} كجم</b> ({fmt((coil.remainingKg / coil.weightKg) * 100)}%)</div>
        {coil.reservations.length > 0 && (
          <div className="md:col-span-4">
            محجوز لـ:{" "}
            {coil.reservations.map((r) => (
              <Link key={r.id} href={`/orders/${r.orderId}`} className="me-2 underline" dir="ltr">
                {r.order.number} ({fmt(r.kg)} كجم)
              </Link>
            ))}
          </div>
        )}
      </section>
      <section className="card overflow-x-auto">
        <h2 className="mb-2 font-bold">سجل الحركة</h2>
        <table className="table">
          <thead>
            <tr>
              <th>التاريخ</th>
              <th>الحركة</th>
              <th>الكمية كجم</th>
              <th>الأوردر / المرجع</th>
              <th>الماكينة</th>
              <th>الرصيد بعد الحركة</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ m, balance }) => (
              <tr key={m.id} className={["RESERVE", "RELEASE"].includes(m.type) ? "text-slate-400" : ""}>
                <td>{m.createdAt.toLocaleString("en-GB")}</td>
                <td>{MOVEMENT_LABELS[m.type]}</td>
                <td>{fmt(m.kg)}</td>
                <td>
                  {m.workOrder ? (
                    <Link href={`/orders/${m.workOrder.orderId}`} className="underline" dir="ltr">
                      {m.workOrder.order.number}
                    </Link>
                  ) : (
                    m.reference
                  )}
                </td>
                <td>{m.workOrder?.machine.name ?? ""}</td>
                <td>{["RESERVE", "RELEASE"].includes(m.type) ? "" : fmt(balance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </Shell>
  );
}
