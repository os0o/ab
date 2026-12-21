import Link from "next/link";
import Shell from "@/components/Shell";
import StateForm from "@/components/StateForm";
import AdjustCoil from "@/components/AdjustCoil";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { receiveCoilAction } from "@/app/actions";
import { COIL_STATUS_LABELS, fmt, MOVEMENT_LABELS } from "@/lib/labels";

export default async function InventoryPage({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const user = await requireUser(["STOREKEEPER", "PRODUCTION_MANAGER", "PURCHASING"]);
  const showAll = (await searchParams).all === "1";
  const [coils, materials, movements, minRow] = await Promise.all([
    prisma.coil.findMany({
      where: showAll ? {} : { status: { not: "CONSUMED" } },
      include: { material: true, reservations: { where: { released: false } } },
      orderBy: [{ materialId: "asc" }, { thicknessMm: "asc" }, { color: "asc" }],
    }),
    prisma.material.findMany(),
    prisma.stockMovement.findMany({ include: { coil: true }, orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.setting.findUnique({ where: { key: "minStockKg" } }),
  ]);
  const minKg = Number(minRow?.value) || 500;
  const summary = new Map<string, { total: number; reserved: number; count: number }>();
  for (const c of coils) {
    if (c.status === "CONSUMED") continue;
    const k = `${c.material.name} · ${c.thicknessMm} مم · ${c.color} · ${c.widthMm} مم`;
    const e = summary.get(k) ?? { total: 0, reserved: 0, count: 0 };
    e.total += c.remainingKg;
    e.reserved += c.reservations.reduce((a, r) => a + r.kg, 0);
    e.count++;
    summary.set(k, e);
  }
  return (
    <Shell user={user}>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="h1">مخزن اللفات (الكويلات)</h1>
        <Link href="/inventory/planning" className="btn-secondary ms-auto">
          تخطيط الشراء
        </Link>
        <a href="/api/export/stock" className="btn-secondary">
          تصدير الأرصدة Excel
        </a>
        <a href="/api/export/movements?days=365" className="btn-secondary">
          تصدير الحركات Excel
        </a>
        <Link href="/purchasing/new" className="btn-primary">
          طلب شراء للنقص
        </Link>
      </div>

      <section className="card">
        <h2 className="mb-2 font-bold">الأرصدة</h2>
        <table className="table">
          <thead>
            <tr>
              <th>الصنف</th>
              <th>عدد اللفات</th>
              <th>الرصيد كجم</th>
              <th>محجوز كجم</th>
              <th>المتاح كجم</th>
            </tr>
          </thead>
          <tbody>
            {[...summary].map(([k, e]) => {
              const free = e.total - e.reserved;
              return (
                <tr key={k}>
                  <td>{k}</td>
                  <td>{e.count}</td>
                  <td>{fmt(e.total)}</td>
                  <td>{fmt(e.reserved)}</td>
                  <td className={free < minKg ? "font-bold text-red-600" : ""}>
                    {fmt(free)} {free < minKg && "⚠ تحت حد الطلب"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2 className="mb-2 font-bold">استلام لفة أو ربطة ألواح</h2>
        <StateForm action={receiveCoilAction} submitLabel="استلام">
          <label className="field">
            <span>النوع</span>
            <select name="form" className="input" defaultValue="COIL">
              <option value="COIL">لفة</option>
              <option value="PLATE">ربطة ألواح (لليزر)</option>
            </select>
          </label>
          <label className="field">
            <span>رقم اللفة / الربطة</span>
            <input name="code" className="input" dir="ltr" required />
          </label>
          <label className="field">
            <span>المادة</span>
            <select name="materialId" className="input">
              {materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>السماكة مم</span>
            <input name="thicknessMm" type="number" step="0.01" className="input" required />
          </label>
          <label className="field">
            <span>اللون</span>
            <input name="color" className="input" required />
          </label>
          <label className="field">
            <span>العرض مم</span>
            <input name="widthMm" type="number" className="input" defaultValue={1220} required />
          </label>
          <label className="field">
            <span>طول اللوح مم (للألواح فقط)</span>
            <input name="plateLengthMm" type="number" className="input" placeholder="3000" />
          </label>
          <label className="field">
            <span>عدد الألواح (للألواح فقط)</span>
            <input name="plates" type="number" className="input" />
          </label>
          <label className="field">
            <span>الوزن كجم (فارغ للألواح = يحسب من العدد)</span>
            <input name="weightKg" type="number" step="0.1" className="input" />
          </label>
          <label className="field">
            <span>تكلفة الكيلو من الفاتورة (اختياري)</span>
            <input name="costPerKg" type="number" step="0.01" min={0} className="input" />
          </label>
        </StateForm>
      </section>

      <section className="card overflow-x-auto">
        <div className="mb-2 flex items-center gap-3">
          <h2 className="font-bold">اللفات</h2>
          <a href={showAll ? "/inventory" : "/inventory?all=1"} className="text-sm text-blue-700 underline">
            {showAll ? "إخفاء المستهلكة" : "عرض المستهلكة أيضاً"}
          </a>
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>الرقم</th>
              <th>المادة</th>
              <th>السماكة</th>
              <th>اللون</th>
              <th>العرض</th>
              <th>الوزن الأصلي</th>
              <th>المتبقي</th>
              <th>محجوز</th>
              <th>الحالة</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {coils.map((c) => (
              <tr key={c.id}>
                <td className="font-mono">
                  <Link href={`/inventory/coil/${c.id}`} className="text-blue-700 underline">
                    {c.code}
                  </Link>
                  {c.isRemnant && <span className="badge ms-1 bg-amber-100 text-amber-800">بواقي</span>}
                </td>
                <td>{c.material.name}</td>
                <td>{c.thicknessMm}</td>
                <td>{c.color}</td>
                <td>{c.form === "PLATE" ? <span>ألواح {c.widthMm}×{c.plateLengthMm}</span> : c.widthMm}</td>
                <td>{fmt(c.weightKg)}</td>
                <td>{fmt(c.remainingKg)}</td>
                <td>{fmt(c.reservations.reduce((a, r) => a + r.kg, 0))}</td>
                <td>{COIL_STATUS_LABELS[c.status]}</td>
                <td>
                  <AdjustCoil coilId={c.id} current={c.remainingKg} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2 className="mb-2 font-bold">آخر الحركات</h2>
        <table className="table">
          <thead>
            <tr>
              <th>التاريخ</th>
              <th>اللفة</th>
              <th>الحركة</th>
              <th>الكمية كجم</th>
              <th>المرجع</th>
            </tr>
          </thead>
          <tbody>
            {movements.map((m) => (
              <tr key={m.id}>
                <td>{m.createdAt.toLocaleString("en-GB")}</td>
                <td className="font-mono">{m.coil.code}</td>
                <td>{MOVEMENT_LABELS[m.type]}</td>
                <td>{fmt(m.kg)}</td>
                <td>{m.reference}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </Shell>
  );
}
