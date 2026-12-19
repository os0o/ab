import Link from "next/link";
import Shell from "@/components/Shell";
import StateForm from "@/components/StateForm";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { saveSupplierAction } from "@/app/actions2";
import { fmt, PURCHASE_STATUS_LABELS } from "@/lib/labels";

export default async function PurchasingPage() {
  const user = await requireUser(["PURCHASING", "PRODUCTION_MANAGER", "STOREKEEPER"]);
  const [pos, suppliers] = await Promise.all([
    prisma.purchaseOrder.findMany({ include: { supplier: true, lines: true }, orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.supplier.findMany({ orderBy: { name: "asc" } }),
  ]);
  return (
    <Shell user={user}>
      <div className="flex items-center gap-3">
        <h1 className="h1">المشتريات</h1>
        <Link href="/purchasing/new" className="btn-primary ms-auto">
          + أمر شراء
        </Link>
      </div>
      <section className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th>الرقم</th>
              <th>المورد</th>
              <th>الكمية كجم</th>
              <th>المستلم كجم</th>
              <th>القيمة</th>
              <th>الوصول المتوقع</th>
              <th>الحالة</th>
            </tr>
          </thead>
          <tbody>
            {pos.map((p) => (
              <tr key={p.id}>
                <td>
                  <Link className="font-mono text-blue-700 underline" dir="ltr" href={`/purchasing/${p.id}`}>
                    {p.number}
                  </Link>
                </td>
                <td>{p.supplier.name}</td>
                <td>{fmt(p.lines.reduce((a, l) => a + l.kg, 0))}</td>
                <td>{fmt(p.lines.reduce((a, l) => a + l.receivedKg, 0))}</td>
                <td>{fmt(p.lines.reduce((a, l) => a + l.kg * l.pricePerKg, 0), 2)}</td>
                <td>{p.expectedAt?.toLocaleDateString("en-GB") ?? "—"}</td>
                <td>{PURCHASE_STATUS_LABELS[p.status]}</td>
              </tr>
            ))}
            {!pos.length && (
              <tr>
                <td colSpan={7} className="p-6 text-center text-slate-400">
                  لا توجد أوامر شراء
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
      <section className="card">
        <h2 className="mb-2 font-bold">الموردون</h2>
        <div className="mb-3 flex flex-wrap gap-2">
          {suppliers.map((s) => (
            <span key={s.id} className="badge bg-slate-100 text-sm">
              {s.name} {s.phone && <span dir="ltr">({s.phone})</span>}
            </span>
          ))}
        </div>
        <StateForm action={saveSupplierAction} submitLabel="إضافة مورد">
          <label className="field">
            <span>الاسم</span>
            <input name="name" className="input" required />
          </label>
          <label className="field">
            <span>الجوال</span>
            <input name="phone" className="input" dir="ltr" />
          </label>
        </StateForm>
      </section>
    </Shell>
  );
}
