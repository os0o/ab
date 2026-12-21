import StateForm from "./StateForm";
import { fmt } from "@/lib/labels";
import type { OrderCost } from "@/lib/costing";
import { setSalePriceAction } from "@/app/shipActions";

/** بطاقة التكلفة والربح في صفحة الأوردر: التقدير وقت الاعتماد مقابل الفعلي */
export default function CostCard({ orderId, cost, salePrice, canEditPrice }: { orderId: number; cost: OrderCost; salePrice: number | null; canEditPrice: boolean }) {
  const e = cost.estimate;
  const a = cost.actual;
  const rows: { k: string; e: number; a: number; sub?: string }[] = [
    { k: "المادة", e: e.material, a: a.material, sub: `${fmt(e.materialKg)} ← ${fmt(a.materialKg)} كجم` },
    { k: "ساعات المكائن", e: e.machine, a: a.machine, sub: `${fmt(e.machineHours, 1)} ← ${fmt(a.machineHours, 1)} ساعة` },
    { k: "النقل", e: e.transport, a: a.transport },
    { k: "مصاريف عامة", e: e.overhead, a: a.overhead },
  ];
  const tone = (m: number) => (m < 0 ? "text-red-600" : m < 8 ? "text-amber-600" : "text-green-700");
  return (
    <section className="card">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2 className="font-bold">التكلفة والربح</h2>
        {!cost.final && <span className="badge bg-slate-100 text-slate-600">الفعلي حتى الآن: يكتمل مع انتهاء الإنتاج</span>}
        {cost.unissuedKg > 0 && (
          <span className="badge bg-amber-100 text-amber-800">
            {fmt(cost.unissuedKg)} كجم أُنتجت بدون صرف مسجّل من المخزون، حُسبت بالنظري. راجع الصرف بالميزان
          </span>
        )}
        {cost.scrapKg > 0 && <span className="badge bg-red-50 text-red-700">تالف {fmt(cost.scrapKg)} كجم</span>}
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>البند</th>
                <th>التقدير</th>
                <th>الفعلي</th>
                <th>الفرق</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.k}>
                  <td>
                    {r.k}
                    {r.sub && <div className="text-xs text-slate-500">{r.sub}</div>}
                  </td>
                  <td>{fmt(r.e)}</td>
                  <td>{fmt(r.a)}</td>
                  <td className={r.a - r.e > 0.5 ? "text-red-600" : r.a - r.e < -0.5 ? "text-green-700" : ""}>
                    <bdi dir="ltr">{fmt(r.a - r.e)}</bdi>
                  </td>
                </tr>
              ))}
              <tr className="font-bold">
                <td>إجمالي التكلفة</td>
                <td>{fmt(e.total)}</td>
                <td>{fmt(a.total)}</td>
                <td>
                  <bdi dir="ltr">{fmt(a.total - e.total)}</bdi>
                </td>
              </tr>
              <tr className="font-bold">
                <td>الربح</td>
                <td className={tone(e.marginPct)}>
                  <bdi dir="ltr">{fmt(e.profit)}</bdi> (<bdi dir="ltr">{e.marginPct}%</bdi>)
                </td>
                <td className={tone(a.marginPct)}>
                  <bdi dir="ltr">{fmt(a.profit)}</bdi> (<bdi dir="ltr">{a.marginPct}%</bdi>)
                </td>
                <td />
              </tr>
            </tbody>
          </table>
          {a.byMachine.length > 0 && (
            <div className="mt-2 text-xs text-slate-500">
              {a.byMachine.map((m) => `${m.name}: ${fmt(m.hours, 1)} س = ${fmt(m.cost)}`).join(" · ")}
            </div>
          )}
        </div>
        <div className="space-y-3 rounded-xl bg-slate-50 p-4">
          <div>
            <div className="text-sm text-slate-500">سعر البيع قبل الضريبة</div>
            <div className="text-2xl font-bold">{fmt(a.revenue)}</div>
            <div className="text-xs text-slate-500">{cost.priceFromQuote ? "من عرض السعر بالأسعار الحالية" : "السعر المثبّت للأوردر"}</div>
          </div>
          <div>
            <div className="text-sm text-slate-500">الربح الفعلي</div>
            <div className={`text-2xl font-bold ${tone(a.marginPct)}`}>
              <bdi dir="ltr">{fmt(a.profit)}</bdi> <span className="text-base">(<bdi dir="ltr">{a.marginPct}%</bdi>)</span>
            </div>
          </div>
          {canEditPrice && (
            <StateForm action={setSalePriceAction.bind(null, orderId)} submitLabel="حفظ السعر" className="grid gap-2" resetOnSuccess={false}>
              <label className="field">
                <span>السعر المتفق عليه (فارغ = عرض السعر)</span>
                <input name="salePrice" type="number" step="0.01" min={0} className="input" defaultValue={salePrice ?? ""} />
              </label>
            </StateForm>
          )}
        </div>
      </div>
    </section>
  );
}
