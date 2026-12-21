import { notFound } from "next/navigation";
import PrintButton from "@/components/PrintButton";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fmt } from "@/lib/labels";
import { bundleSizes, type ShipLineType } from "@/lib/calc";
import { getMaxBundleKg, marksFor } from "@/lib/shipping";
import { absoluteUrl, qrSvg } from "@/lib/qr";

// ملصق لكل ربطة: علامة التركيب بخط كبير يُقرأ من بعيد في الساحة والموقع، مع QR يفتح الأوردر
export default async function LabelsPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const id = Number((await params).id);
  const order = await prisma.order.findUnique({ where: { id }, include: { customer: true, lines: { orderBy: { position: "asc" } } } });
  if (!order) notFound();
  const maxKg = await getMaxBundleKg();
  const marks = marksFor(order.lines);
  const qr = await qrSvg(await absoluteUrl(`/orders/${id}`), 90);

  const labels = order.lines.flatMap((l, i) => {
    const unit = l.quantity ? l.weightKg / l.quantity : 0;
    const sizes = bundleSizes(l.type as ShipLineType, unit, l.quantity, maxKg);
    return sizes.map((q, b) => ({ key: `${l.id}-${b}`, line: l, mark: marks[i], q, kg: q * unit, b: b + 1, n: sizes.length }));
  });

  return (
    <div className="mx-auto max-w-5xl bg-white p-4">
      <div className="no-print mb-4 flex flex-wrap items-center gap-3">
        <PrintButton />
        <span className="text-sm text-slate-600">
          {labels.length} ملصق · الربطة لا تتجاوز {fmt(maxKg)} كجم (من الإعدادات) · المسحوب 25 قطعة والزنك والفلاشنج 50 كحد أقصى
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {labels.map((x) => (
          <div key={x.key} className="flex gap-3 rounded border-2 border-black p-3" style={{ breakInside: "avoid" }}>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between">
                <div className="text-4xl font-black tracking-wide" dir="ltr">
                  {x.mark}
                </div>
                <div className="text-sm font-bold">
                  ربطة {x.b} / {x.n}
                </div>
              </div>
              <div className="mt-1 truncate font-bold">{x.line.title}</div>
              <div className="text-sm">
                {x.line.materialName} {x.line.thicknessMm} مم · {x.line.color}
              </div>
              <div className="mt-1 text-lg">
                الطول <b>{fmt(x.line.lengthMm)}</b> مم × <b>{x.q}</b> قطعة · <b>{fmt(x.kg)}</b> كجم
              </div>
              <div className="mt-1 truncate border-t border-black pt-1 text-xs">
                {order.customer.name} · {order.project || "—"} · أوردر <span dir="ltr">{order.number}</span>
              </div>
            </div>
            <div className="h-[90px] w-[90px] shrink-0" dangerouslySetInnerHTML={{ __html: qr }} />
          </div>
        ))}
      </div>
    </div>
  );
}
