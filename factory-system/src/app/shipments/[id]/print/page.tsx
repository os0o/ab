import { notFound } from "next/navigation";
import PrintButton from "@/components/PrintButton";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fmt } from "@/lib/labels";
import { marksFor } from "@/lib/shipping";
import { loadSequence, type ShipLineType } from "@/lib/calc";
import { absoluteUrl, qrSvg } from "@/lib/qr";

// سند تسليم مطبوع: نسخة للسائق ونسخة للعميل، مع QR يفتح السند لتأكيد الاستلام
export default async function ShipmentPrint({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const id = Number((await params).id);
  const s = await prisma.shipment.findUnique({
    where: { id },
    include: { order: { include: { customer: true, lines: true } }, items: { include: { line: true } } },
  });
  if (!s) notFound();
  const companyRow = await prisma.setting.findUnique({ where: { key: "companyName" } });
  const company = companyRow?.value || "نظام المصنع";
  const lineMarks = marksFor(s.order.lines);
  const marks = new Map(s.order.lines.map((l, i) => [l.id, lineMarks[i]]));
  const seq = (l: { type: string; title: string; position: number }) => loadSequence(l.type as ShipLineType, l.title) * 1000 + l.position;
  const items = [...s.items].sort((a, b) => seq(a.line) - seq(b.line));
  const kg = items.reduce((a, i) => a + i.kg, 0);
  const pieces = items.reduce((a, i) => a + i.qty, 0);
  const qr = await qrSvg(await absoluteUrl(`/shipments/${id}`), 110);

  return (
    <div className="mx-auto max-w-4xl bg-white p-6 text-sm">
      <div className="no-print mb-4 flex gap-2">
        <PrintButton />
      </div>
      <div className="flex items-start justify-between border-b-2 border-black pb-3">
        <div>
          <div className="text-xl font-bold">{company}</div>
          <div className="mt-1 text-2xl font-bold">سند تسليم</div>
          <div className="mt-1">
            رقم السند <b dir="ltr">{s.number}</b> · التاريخ {(s.dispatchedAt ?? s.createdAt).toLocaleDateString("en-GB")}
          </div>
        </div>
        <div className="text-center">
          <div className="h-[110px] w-[110px]" dangerouslySetInnerHTML={{ __html: qr }} />
          <div className="mt-1 text-[10px]">امسح لتأكيد الاستلام</div>
        </div>
      </div>

      <table className="mt-3 w-full border-collapse">
        <tbody>
          <tr>
            <Cell k="العميل" v={s.order.customer.name} />
            <Cell k="الجوال" v={s.order.customer.phone ?? ""} />
            <Cell k="المشروع / الموقع" v={s.order.project ?? ""} />
          </tr>
          <tr>
            <Cell k="رقم الأوردر" v={s.order.number} />
            <Cell k="الشاحنة" v={`${s.truckName}${s.plate ? ` · ${s.plate}` : ""}`} />
            <Cell k="السائق" v={`${s.driverName ?? ""} ${s.driverPhone ?? ""}`} />
          </tr>
        </tbody>
      </table>

      <table className="mt-4 w-full border-collapse">
        <thead>
          <tr className="bg-slate-100">
            <th className="border border-black p-1">#</th>
            <th className="border border-black p-1">العلامة</th>
            <th className="border border-black p-1">الوصف</th>
            <th className="border border-black p-1">المادة</th>
            <th className="border border-black p-1">الطول مم</th>
            <th className="border border-black p-1">العدد</th>
            <th className="border border-black p-1">الوزن كجم</th>
            <th className="border border-black p-1">استلم ✓</th>
          </tr>
        </thead>
        <tbody>
          {items.map((i, n) => (
            <tr key={i.id}>
              <td className="border border-black p-1 text-center">{n + 1}</td>
              <td className="border border-black p-1 text-center font-bold" dir="ltr">
                {marks.get(i.lineId)}
              </td>
              <td className="border border-black p-1">{i.line.title}</td>
              <td className="border border-black p-1">
                {i.line.materialName} {i.line.thicknessMm} مم {i.line.color}
              </td>
              <td className="border border-black p-1 text-center">{fmt(i.line.lengthMm)}</td>
              <td className="border border-black p-1 text-center font-bold">{i.qty}</td>
              <td className="border border-black p-1 text-center">{fmt(i.kg)}</td>
              <td className="border border-black p-1" />
            </tr>
          ))}
          <tr className="font-bold">
            <td className="border border-black p-1" colSpan={5}>
              الإجمالي
            </td>
            <td className="border border-black p-1 text-center">{pieces}</td>
            <td className="border border-black p-1 text-center">{fmt(kg)}</td>
            <td className="border border-black p-1" />
          </tr>
        </tbody>
      </table>
      {s.notes && <div className="mt-2">ملاحظات: {s.notes}</div>}
      <div className="mt-2 text-xs">
        يُرجى عدّ القطع ومطابقة العلامات قبل التوقيع. أي نقص أو تلف يُكتب على السند قبل مغادرة السائق.
      </div>

      <div className="mt-10 grid grid-cols-3 gap-6 text-center">
        {["أمين المستودع", "السائق", "المستلم في الموقع"].map((r) => (
          <div key={r}>
            <div className="h-14 border-b border-black" />
            <div className="mt-1">{r}: الاسم والتوقيع</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Cell({ k, v }: { k: string; v: string }) {
  return (
    <td className="border border-black p-1">
      <span className="text-xs text-slate-600">{k}: </span>
      <b>{v || "—"}</b>
    </td>
  );
}
