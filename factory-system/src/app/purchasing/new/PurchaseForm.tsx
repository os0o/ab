"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createPurchaseAction, type PurchaseLineInput } from "@/app/actions2";

type Sugg = PurchaseLineInput & { reason: string };

export default function PurchaseForm({
  suppliers,
  materials,
  suggestions,
}: {
  suppliers: { id: number; name: string }[];
  materials: { id: number; name: string }[];
  suggestions: Omit<Sugg, "pricePerKg">[];
}) {
  const router = useRouter();
  const blank = (): PurchaseLineInput => ({ materialId: materials[0]?.id ?? 0, thicknessMm: 0.5, color: "", widthMm: 1220, kg: 0, pricePerKg: 0 });
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? 0);
  const [expectedAt, setExpectedAt] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<PurchaseLineInput[]>(suggestions.length ? suggestions.map(({ reason: _r, ...s }) => ({ ...s, pricePerKg: 0 })) : [blank()]);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const set = (i: number, p: Partial<PurchaseLineInput>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const total = lines.reduce((a, l) => a + l.kg * l.pricePerKg, 0);
  return (
    <div className="space-y-4">
      {!suppliers.length && <div className="card text-sm text-red-600">أضف مورداً أولاً من صفحة المشتريات</div>}
      {suggestions.length > 0 && (
        <div className="card bg-blue-50 text-sm text-blue-900">
          عبّأت الأسطر تلقائياً من نقص المخزون: {suggestions.map((s) => s.reason).join(" · ")}
        </div>
      )}
      <section className="card grid gap-3 md:grid-cols-3">
        <label className="field">
          <span>المورد</span>
          <select className="input" value={supplierId} onChange={(e) => setSupplierId(Number(e.target.value))}>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>الوصول المتوقع</span>
          <input type="date" className="input" value={expectedAt} onChange={(e) => setExpectedAt(e.target.value)} />
        </label>
        <label className="field">
          <span>ملاحظات</span>
          <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
      </section>
      <section className="card overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>المادة</th>
              <th>السماكة</th>
              <th>اللون</th>
              <th>العرض مم</th>
              <th>الكمية كجم</th>
              <th>سعر الكيلو</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i}>
                <td>
                  <select className="input" value={l.materialId} onChange={(e) => set(i, { materialId: Number(e.target.value) })}>
                    {materials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <input className="input w-20" type="number" step="0.01" value={l.thicknessMm} onChange={(e) => set(i, { thicknessMm: Number(e.target.value) })} />
                </td>
                <td>
                  <input className="input" value={l.color} onChange={(e) => set(i, { color: e.target.value })} />
                </td>
                <td>
                  <input className="input w-24" type="number" value={l.widthMm} onChange={(e) => set(i, { widthMm: Number(e.target.value) })} />
                </td>
                <td>
                  <input className="input w-28" type="number" value={l.kg} onChange={(e) => set(i, { kg: Number(e.target.value) })} />
                </td>
                <td>
                  <input className="input w-24" type="number" step="0.01" value={l.pricePerKg} onChange={(e) => set(i, { pricePerKg: Number(e.target.value) })} />
                </td>
                <td>
                  <button className="text-red-600" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                    ✕
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <button className="btn-secondary mt-2" onClick={() => setLines((ls) => [...ls, blank()])}>
          + سطر
        </button>
      </section>
      <section className="card flex items-center gap-4">
        <span>
          القيمة: <b>{total.toFixed(2)}</b>
        </span>
        {error && <span className="text-sm text-red-600">{error}</span>}
        <button
          className="btn-primary ms-auto"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError("");
              const r = await createPurchaseAction(supplierId, expectedAt, notes, lines);
              if (!r.ok) setError(r.error);
              else router.push(`/purchasing/${r.id}`);
            })
          }
        >
          حفظ أمر الشراء
        </button>
      </section>
    </div>
  );
}
