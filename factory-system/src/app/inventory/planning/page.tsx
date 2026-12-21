import Link from "next/link";
import Shell from "@/components/Shell";
import { requireUser } from "@/lib/auth";
import { fmt } from "@/lib/labels";
import { stockPlan } from "@/lib/stockPlan";

const LEVEL = {
  short: { label: "نقص", cls: "bg-red-100 text-red-700" },
  low: { label: "اطلب الآن", cls: "bg-amber-100 text-amber-800" },
  ok: { label: "يكفي", cls: "bg-green-100 text-green-800" },
} as const;

// تخطيط الشراء: لكل صنف هل يكفي المخزون الحر للأوردرات والمسودات والاستهلاك حتى وصول الشحنة؟
export default async function PlanningPage() {
  const user = await requireUser(["PRODUCTION_MANAGER", "STOREKEEPER", "PURCHASING"]);
  const p = await stockPlan();
  const short = p.rows.filter((r) => r.level === "short");
  const low = p.rows.filter((r) => r.level === "low");
  const suggestKg = p.rows.reduce((a, r) => a + r.suggestKg, 0);
  const canBuy = user.role === "ADMIN" || user.role === "PRODUCTION_MANAGER" || user.role === "PURCHASING";

  return (
    <Shell user={user}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="h1">تخطيط المخزون والشراء</h1>
        <Link href="/inventory" className="btn-secondary ms-auto">
          المخزون
        </Link>
        {canBuy && suggestKg > 0 && (
          <Link href="/purchasing/new" className="btn-primary">
            أمر شراء بالنقص
          </Link>
        )}
      </div>
      <p className="text-sm text-slate-500">
        الاستهلاك اليومي من صرف آخر {p.consumptionDays} يوم. الاقتراح يغطي نقص الأوردرات المعتمدة + المسودات + الاستهلاك خلال فترة التوريد ({p.leadTimeDays} يوم) + الحد الأدنى (
        {fmt(p.minStockKg)} كجم)، مقرباً لوزن اللفة ({fmt(p.orderLotKg)} كجم). تُعدّل هذه القيم من الإعدادات.
      </p>

      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi k="أصناف ناقصة للأوردرات" v={String(short.length)} tone={short.length ? "text-red-600" : "text-green-700"} sub={short.length ? short.map((r) => `${r.materialName} ${r.thicknessMm}`).join("، ") : "لا يوجد"} />
        <Kpi k="أصناف تنتهي قبل وصول الشراء" v={String(low.length)} tone={low.length ? "text-amber-600" : "text-green-700"} />
        <Kpi k="المقترح شراؤه" v={`${fmt(suggestKg / 1000, 1)} طن`} sub={`${p.rows.filter((r) => r.suggestKg > 0).length} صنف`} />
      </div>

      <section className="card overflow-x-auto p-0">
        <table className="table whitespace-nowrap">
          <thead>
            <tr>
              <th>الحالة</th>
              <th>الصنف</th>
              <th>العروض في المخزن</th>
              <th>الحر كجم</th>
              <th>نقص الأوردرات</th>
              <th>المسودات</th>
              <th>الاستهلاك اليومي</th>
              <th>يكفي</th>
              <th>اشترِ كجم</th>
              <th>السبب</th>
            </tr>
          </thead>
          <tbody>
            {p.rows.map((r) => (
              <tr key={r.key}>
                <td>
                  <span className={`badge ${LEVEL[r.level].cls}`}>{LEVEL[r.level].label}</span>
                </td>
                <td>
                  <b>{r.materialName}</b> {r.thicknessMm} مم · {r.color}
                </td>
                <td dir="ltr" className="text-end">
                  {r.widths.length ? r.widths.join(" / ") : "—"}
                  {r.coils > 0 && <span className="text-xs text-slate-500"> ({r.coils})</span>}
                </td>
                <td>{fmt(r.freeKg)}</td>
                <td className={r.shortageKg > 0 ? "font-semibold text-red-600" : ""}>
                  {r.shortageKg > 0 ? fmt(r.shortageKg) : "—"}
                  {r.orders.length > 0 && <div className="text-xs font-normal text-slate-500" dir="ltr">{r.orders.join(", ")}</div>}
                </td>
                <td>
                  {r.draftKg > 0 ? fmt(r.draftKg) : "—"}
                  {r.drafts.length > 0 && <div className="text-xs text-slate-500" dir="ltr">{r.drafts.join(", ")}</div>}
                </td>
                <td>{r.dailyKg > 0 ? fmt(r.dailyKg) : "—"}</td>
                <td>{r.coverDays === Infinity ? "—" : `${Math.floor(r.coverDays)} يوم`}</td>
                <td className="font-bold">{r.suggestKg > 0 ? fmt(r.suggestKg) : "—"}</td>
                <td className="text-sm text-slate-600">{r.reason}</td>
              </tr>
            ))}
            {!p.rows.length && (
              <tr>
                <td colSpan={10} className="py-8 text-center text-slate-500">
                  لا يوجد مخزون ولا أوردرات بعد
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </Shell>
  );
}

function Kpi({ k, v, sub, tone = "" }: { k: string; v: string; sub?: string; tone?: string }) {
  return (
    <div className="card">
      <div className="text-sm text-slate-500">{k}</div>
      <div className={`mt-1 text-2xl font-bold ${tone || "text-slate-900"}`}>{v}</div>
      {sub && <div className="truncate text-xs text-slate-500">{sub}</div>}
    </div>
  );
}
