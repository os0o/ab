import { notFound } from "next/navigation";
import Shell from "@/components/Shell";
import StateForm from "@/components/StateForm";
import ActionButton from "@/components/ActionButton";
import PrintButton from "@/components/PrintButton";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { receivePurchaseLineAction, setPurchaseStatusAction } from "@/app/actions2";
import { fmt, PURCHASE_STATUS_LABELS } from "@/lib/labels";

export default async function PurchasePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser(["PURCHASING", "PRODUCTION_MANAGER", "STOREKEEPER"]);
  const id = Number((await params).id);
  const po = await prisma.purchaseOrder.findUnique({ where: { id }, include: { supplier: true, lines: { include: { material: true } } } });
  if (!po) notFound();
  const canManage = user.role !== "STOREKEEPER";
  const receivable = ["SENT", "PARTIAL"].includes(po.status);
  return (
    <Shell user={user}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="h1">
          أمر شراء <bdi dir="ltr">{po.number}</bdi>
        </h1>
        <span className="badge bg-slate-100">{PURCHASE_STATUS_LABELS[po.status]}</span>
        <div className="no-print ms-auto flex gap-2">
          {canManage && po.status === "DRAFT" && <ActionButton action={setPurchaseStatusAction.bind(null, id, "SENT")} label="تم الإرسال للمورد" />}
          {canManage && ["DRAFT", "SENT"].includes(po.status) && (
            <ActionButton action={setPurchaseStatusAction.bind(null, id, "CANCELLED")} label="إلغاء" confirmLabel="تأكيد الإلغاء" className="btn-danger" />
          )}
          <PrintButton />
        </div>
      </div>
      <section className="card grid gap-2 text-sm md:grid-cols-3">
        <div>المورد: <b>{po.supplier.name}</b> {po.supplier.phone && <span dir="ltr">{po.supplier.phone}</span>}</div>
        <div>التاريخ: {po.createdAt.toLocaleDateString("en-GB")}</div>
        <div>الوصول المتوقع: {po.expectedAt?.toLocaleDateString("en-GB") ?? "—"}</div>
        {po.notes && <div className="md:col-span-3">ملاحظات: {po.notes}</div>}
      </section>
      <section className="card overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>المادة</th>
              <th>السماكة</th>
              <th>اللون</th>
              <th>العرض</th>
              <th>المطلوب كجم</th>
              <th>سعر الكيلو</th>
              <th>القيمة</th>
              <th>المستلم كجم</th>
            </tr>
          </thead>
          <tbody>
            {po.lines.map((l) => (
              <tr key={l.id}>
                <td>{l.material.name}</td>
                <td>{l.thicknessMm}</td>
                <td>{l.color}</td>
                <td>{l.widthMm}</td>
                <td>{fmt(l.kg)}</td>
                <td>{fmt(l.pricePerKg, 2)}</td>
                <td>{fmt(l.kg * l.pricePerKg, 2)}</td>
                <td>{fmt(l.receivedKg)}</td>
              </tr>
            ))}
            <tr className="font-bold">
              <td colSpan={6}>الإجمالي</td>
              <td>{fmt(po.lines.reduce((a, l) => a + l.kg * l.pricePerKg, 0), 2)}</td>
              <td />
            </tr>
          </tbody>
        </table>
      </section>
      {receivable && (
        <section className="card no-print">
          <h2 className="mb-2 font-bold">استلام لفة على هذا الأمر</h2>
          <p className="mb-2 text-xs text-slate-500">كل لفة تُستلم تدخل المخزن مباشرة بمواصفات السطر المختار.</p>
          <StateForm action={receivePurchaseLineAction} submitLabel="استلام">
            <label className="field md:col-span-2">
              <span>السطر</span>
              <select name="lineId" className="input">
                {po.lines.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.material.name} {l.thicknessMm} مم {l.color} عرض {l.widthMm} (باقي {fmt(Math.max(0, l.kg - l.receivedKg))} كجم)
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>رقم اللفة</span>
              <input name="code" className="input" dir="ltr" required />
            </label>
            <label className="field">
              <span>الوزن الفعلي كجم</span>
              <input name="kg" type="number" step="0.1" className="input" required />
            </label>
          </StateForm>
        </section>
      )}
    </Shell>
  );
}
