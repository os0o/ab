import { notFound } from "next/navigation";
import PrintButton from "@/components/PrintButton";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fmt } from "@/lib/labels";
import { absoluteUrl, qrSvg } from "@/lib/qr";

// ملصق اللفة أو ربطة الألواح: المشغّل يمسح QR بالجوال فتفتح بطاقة اللفة بحركاتها ورصيدها
export default async function CoilLabel({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const id = Number((await params).id);
  const c = await prisma.coil.findUnique({ where: { id }, include: { material: true } });
  if (!c) notFound();
  const qr = await qrSvg(await absoluteUrl(`/inventory/coil/${id}`), 150);
  const plate = c.form === "PLATE";
  return (
    <div className="mx-auto max-w-md bg-white p-4">
      <div className="no-print mb-4">
        <PrintButton />
      </div>
      <div className="flex gap-4 rounded border-4 border-black p-4">
        <div className="min-w-0 flex-1">
          <div className="text-sm">{plate ? "ربطة ألواح" : c.isRemnant ? "لفة بواقي" : "لفة"}</div>
          <div className="text-4xl font-black" dir="ltr">
            {c.code}
          </div>
          <div className="mt-2 text-lg font-bold">
            {c.material.name} {c.thicknessMm} مم
          </div>
          <div>اللون: {c.color}</div>
          <div>
            {plate ? `اللوح ${c.widthMm}×${c.plateLengthMm ?? "—"} مم` : `العرض ${c.widthMm} مم`}
          </div>
          <div>الوزن عند الاستلام: {fmt(c.weightKg)} كجم</div>
          <div>الاستلام: {c.receivedAt.toLocaleDateString("en-GB")}</div>
        </div>
        <div className="h-[150px] w-[150px] shrink-0" dangerouslySetInnerHTML={{ __html: qr }} />
      </div>
    </div>
  );
}
