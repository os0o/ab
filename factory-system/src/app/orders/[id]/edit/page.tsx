import { notFound, redirect } from "next/navigation";
import Shell from "@/components/Shell";
import OrderForm, { DEFAULT_LASER, DraftLine } from "@/components/OrderForm";
import type { LaserPart } from "@/lib/calc";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { loadOrderFormProps } from "@/lib/formData";
import type { ColoredSide, PurlinParams, Segment } from "@/lib/calc";

export default async function EditOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser(["SALES", "PRODUCTION_MANAGER"]);
  const id = Number((await params).id);
  const order = await prisma.order.findUnique({ where: { id }, include: { customer: true, lines: { orderBy: { position: "asc" } } } });
  if (!order) notFound();
  if (order.status !== "DRAFT") redirect(`/orders/${id}`);
  const props = await loadOrderFormProps();
  const lines: DraftLine[] = order.lines.map((l) => {
    const d = l.data as Record<string, unknown>;
    return {
      key: `db${l.id}`,
      type: l.type,
      title: l.title,
      materialName: l.materialName,
      thicknessMm: l.thicknessMm,
      color: l.color,
      lengthMm: l.lengthMm,
      quantity: l.quantity,
      segments: (d.segments as Segment[]) ?? [],
      coloredSide: (d.coloredSide as ColoredSide) ?? "left",
      purlin: (d.purlin as PurlinParams) ?? { shape: "C", web: 200, flange: 70, lip: 20 },
      profileCode: (d.profileCode as string) ?? "",
      stripWidthMm: l.stripWidthMm,
      cuts: [{ lengthMm: l.lengthMm, quantity: l.quantity }],
      laser: (d.laser as LaserPart) ?? { ...DEFAULT_LASER },
    };
  });
  return (
    <Shell user={user}>
      <h1 className="h1">تعديل الأوردر <bdi dir="ltr">{order.number}</bdi></h1>
      <OrderForm
        {...props}
        orderId={id}
        initialLines={lines}
        initialHeader={{
          customerName: order.customer.name,
          customerPhone: order.customer.phone ?? "",
          project: order.project ?? "",
          dueDate: order.dueDate ? order.dueDate.toISOString().slice(0, 10) : "",
          priority: order.priority,
          notes: order.notes ?? "",
        }}
      />
    </Shell>
  );
}
