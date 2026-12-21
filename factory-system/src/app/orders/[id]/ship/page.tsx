import Link from "next/link";
import { notFound } from "next/navigation";
import Shell from "@/components/Shell";
import ShipmentForm from "@/components/ShipmentForm";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getShipLines, getTrucks } from "@/lib/shipping";

export default async function NewShipmentPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser(["PRODUCTION_MANAGER", "STOREKEEPER"]);
  const id = Number((await params).id);
  const order = await prisma.order.findUnique({ where: { id }, include: { customer: true } });
  if (!order) notFound();
  const [lines, trucks] = await Promise.all([getShipLines(id), getTrucks()]);
  const canShip = ["APPROVED", "IN_PRODUCTION", "COMPLETED"].includes(order.status);
  const anyReady = lines.some((l) => l.ready > 0);
  return (
    <Shell user={user}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="h1">
          سند تحميل · أوردر <bdi dir="ltr">{order.number}</bdi>
        </h1>
        <span className="text-slate-500">
          {order.customer.name}
          {order.project && ` · ${order.project}`}
        </span>
        <Link href={`/orders/${id}`} className="btn-secondary ms-auto">
          رجوع للأوردر
        </Link>
      </div>
      {!canShip || !anyReady ? (
        <div className="card text-slate-600">
          {canShip ? "لا يوجد إنتاج جاهز للتحميل بعد. سجّل الإنتاج من شاشة المشغل أولاً." : "هذا الأوردر غير قابل للتحميل في حالته الحالية."}
        </div>
      ) : (
        <ShipmentForm
          orderId={id}
          trucks={trucks}
          lines={lines.map((l) => ({ lineId: l.lineId, mark: l.mark, title: l.title, lengthMm: l.lengthMm, unitKg: l.unitKg, ready: l.ready, seq: l.seq }))}
        />
      )}
    </Shell>
  );
}
