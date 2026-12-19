import { notFound } from "next/navigation";
import PrintButton from "@/components/PrintButton";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getPriceList } from "@/lib/pricing";
import { priceOrder, type QuoteLine } from "@/lib/calc";
import { fmt, LINE_TYPE_LABELS } from "@/lib/labels";

export default async function QuotePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser(["SALES", "PRODUCTION_MANAGER"]);
  const id = Number((await params).id);
  const order = await prisma.order.findUnique({ where: { id }, include: { customer: true, lines: { orderBy: { position: "asc" } } } });
  if (!order) notFound();
  const [prices, companyRow] = await Promise.all([getPriceList(), prisma.setting.findUnique({ where: { key: "companyName" } })]);
  const q = priceOrder(
    order.lines.map(
      (l): QuoteLine => ({
        type: l.type,
        title: l.title,
        materialName: l.materialName,
        lengthMm: l.lengthMm,
        quantity: l.quantity,
        weightKg: l.weightKg,
        bends: l.bends,
        coveredM2: (l.data as { coveredM2?: number }).coveredM2,
        cutLengthMm: (l.data as { cutLengthMm?: number }).cutLengthMm,
        pierces: (l.data as { pierces?: number }).pierces,
        grossKg: (l.data as { grossKg?: number }).grossKg,
      }),
    ),
    prices,
  );
  const missing = order.lines.filter((l) => !prices.materialPerKg[l.materialName]).map((l) => l.materialName);
  return (
    <div className="mx-auto max-w-4xl space-y-4 bg-white p-8">
      <div className="no-print flex gap-2">
        <PrintButton />
        {missing.length > 0 && <span className="text-sm text-red-600">لم يُحدد سعر الكيلو لـ: {[...new Set(missing)].join("، ")} (من الإعدادات)</span>}
      </div>
      <div className="flex items-start justify-between border-b-2 border-black pb-3">
        <div>
          <div className="text-2xl font-bold">عرض سعر</div>
          <div className="text-sm">{companyRow?.value ?? ""}</div>
        </div>
        <div className="text-sm">
          <div>
            رقم: <b dir="ltr">Q-{order.number}</b>
          </div>
          <div>التاريخ: {new Date().toLocaleDateString("en-GB")}</div>
          <div>صالح لمدة 15 يوماً</div>
        </div>
      </div>
      <div className="text-sm">
        السادة: <b>{order.customer.name}</b> {order.project && <>· المشروع: {order.project}</>}
      </div>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-slate-100">
            <th className="border p-1">#</th>
            <th className="border p-1">البند</th>
            <th className="border p-1">المواصفات</th>
            <th className="border p-1">الطول مم</th>
            <th className="border p-1">العدد</th>
            <th className="border p-1">الوزن كجم</th>
            <th className="border p-1">سعر الوحدة</th>
            <th className="border p-1">الإجمالي</th>
          </tr>
        </thead>
        <tbody>
          {q.lines.map((p, i) => {
            const l = order.lines[i];
            return (
              <tr key={l.id}>
                <td className="border p-1">{l.position}</td>
                <td className="border p-1">
                  {l.title} <span className="text-xs text-slate-500">({LINE_TYPE_LABELS[l.type]})</span>
                </td>
                <td className="border p-1">
                  {l.materialName} {l.thicknessMm} مم {l.color}
                </td>
                <td className="border p-1">{l.lengthMm}</td>
                <td className="border p-1">{l.quantity}</td>
                <td className="border p-1">{fmt(l.weightKg, 1)}</td>
                <td className="border p-1">{fmt(p.unit, 2)}</td>
                <td className="border p-1">{fmt(p.total, 2)}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={7} className="border p-1 text-start font-semibold">
              المجموع قبل الضريبة
            </td>
            <td className="border p-1">{fmt(q.subtotal, 2)}</td>
          </tr>
          <tr>
            <td colSpan={7} className="border p-1 text-start">
              ضريبة القيمة المضافة {prices.vatPct}%
            </td>
            <td className="border p-1">{fmt(q.vat, 2)}</td>
          </tr>
          <tr className="text-lg font-bold">
            <td colSpan={7} className="border p-1 text-start">
              الإجمالي
            </td>
            <td className="border p-1">{fmt(q.total, 2)}</td>
          </tr>
        </tfoot>
      </table>
      <div className="text-xs text-slate-500">الأسعار محسوبة من: سعر الكيلو للمادة + أجور التشكيل (الثنيات لكل متر، المسحوب لكل متر، الزنك لكل م²، التشريح لكل كيلو).</div>
    </div>
  );
}
