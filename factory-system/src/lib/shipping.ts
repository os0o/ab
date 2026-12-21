import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { audit } from "./settings";
import { assignMarks, loadSequence, parseTrucks, type ShipLineType, type TruckType } from "./calc";

export async function getTrucks(): Promise<TruckType[]> {
  const row = await prisma.setting.findUnique({ where: { key: "trucks" } });
  return parseTrucks(row?.value);
}

export async function getMaxBundleKg(): Promise<number> {
  const row = await prisma.setting.findUnique({ where: { key: "maxBundleKg" } });
  const n = Number(row?.value);
  return n > 0 ? n : 2000;
}

export type ShipLine = {
  lineId: number;
  position: number;
  mark: string;
  title: string;
  type: ShipLineType;
  lengthMm: number;
  quantity: number;
  unitKg: number;
  produced: number;
  shipped: number;
  delivered: number;
  ready: number;
  seq: number;
};

type LineRow = { id: number; position: number; type: ShipLineType; title: string; mark: string | null; lengthMm: number; quantity: number; weightKg: number };

/** العلامة المحفوظة، أو المحسوبة للأوردرات المعتمدة قبل إضافة العلامات */
export function marksFor(lines: LineRow[]): string[] {
  const sorted = [...lines].sort((a, b) => a.position - b.position);
  const computed = assignMarks(sorted);
  const byId = new Map(sorted.map((l, i) => [l.id, l.mark || computed[i]]));
  return lines.map((l) => byId.get(l.id)!);
}

/** حالة التحميل لكل بند: المنتج، المحمّل، الجاهز للتحميل */
export async function getShipLines(orderId: number, excludeShipmentId?: number): Promise<ShipLine[]> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      lines: { orderBy: { position: "asc" } },
      workOrders: { include: { machine: true } },
      shipments: { include: { items: true } },
    },
  });
  if (!order) return [];
  const marks = marksFor(order.lines);
  const slitDone = order.workOrders.filter((w) => w.machine.kind === "SLITTER").every((w) => w.status === "DONE");
  return order.lines.map((l, i) => {
    let produced = 0;
    if (order.workOrders.length) {
      if (l.type === "SLITTING") produced = slitDone ? l.quantity : 0;
      else produced = order.workOrders.filter((w) => w.lineId === l.id).reduce((a, w) => a + w.producedQty, 0);
    }
    produced = Math.min(produced, l.quantity);
    let shipped = 0;
    let delivered = 0;
    for (const s of order.shipments) {
      if (s.id === excludeShipmentId) continue;
      const q = s.items.filter((it) => it.lineId === l.id).reduce((a, it) => a + it.qty, 0);
      shipped += q;
      if (s.status === "DELIVERED") delivered += q;
    }
    return {
      lineId: l.id,
      position: l.position,
      mark: marks[i],
      title: l.title,
      type: l.type as ShipLineType,
      lengthMm: l.lengthMm,
      quantity: l.quantity,
      unitKg: l.quantity > 0 ? l.weightKg / l.quantity : 0,
      produced,
      shipped,
      delivered,
      ready: Math.max(0, produced - shipped),
      seq: loadSequence(l.type as ShipLineType, l.title),
    };
  });
}

async function nextShipmentNumber(tx: Prisma.TransactionClient) {
  const year = new Date().getFullYear();
  const last = await tx.shipment.findFirst({ where: { number: { startsWith: `DN-${year}-` } }, orderBy: { id: "desc" } });
  const n = last ? Number(last.number.split("-")[2]) + 1 : 1;
  return `DN-${year}-${String(n).padStart(4, "0")}`;
}

export type ShipmentInput = {
  truckIndex: number;
  plate?: string;
  driverName?: string;
  driverPhone?: string;
  notes?: string;
  items: { lineId: number; qty: number }[];
};

export async function createShipment(orderId: number, userId: number, input: ShipmentInput) {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order || !["APPROVED", "IN_PRODUCTION", "COMPLETED"].includes(order.status))
    return { ok: false as const, error: "لا يمكن التحميل لهذا الأوردر" };
  const trucks = await getTrucks();
  const truck = trucks[input.truckIndex];
  if (!truck) return { ok: false as const, error: "اختر نوع الشاحنة" };
  const lines = await getShipLines(orderId);
  const byId = new Map(lines.map((l) => [l.lineId, l]));
  const items: { lineId: number; qty: number; kg: number }[] = [];
  for (const it of input.items) {
    const q = Math.round(Number(it.qty) || 0);
    if (q <= 0) continue;
    const l = byId.get(it.lineId);
    if (!l) return { ok: false as const, error: "بند غير موجود في الأوردر" };
    if (q > l.ready) return { ok: false as const, error: `${l.mark}: الجاهز للتحميل ${l.ready} فقط` };
    items.push({ lineId: l.lineId, qty: q, kg: Math.round(q * l.unitKg * 100) / 100 });
  }
  if (!items.length) return { ok: false as const, error: "اكتب كمية بند واحد على الأقل" };
  const kg = items.reduce((a, b) => a + b.kg, 0);
  if (kg > truck.capacityKg) return { ok: false as const, error: `الحمولة ${Math.round(kg)} كجم أكبر من حمولة ${truck.name} (${truck.capacityKg} كجم)` };

  const id = await prisma.$transaction(async (tx) => {
    const s = await tx.shipment.create({
      data: {
        number: await nextShipmentNumber(tx),
        orderId,
        truckName: truck.name,
        truckBedMm: truck.bedMm,
        truckCapacityKg: truck.capacityKg,
        tripCost: truck.tripCost,
        plate: input.plate?.trim() || null,
        driverName: input.driverName?.trim() || null,
        driverPhone: input.driverPhone?.trim() || null,
        notes: input.notes?.trim() || null,
        createdById: userId,
        items: { create: items },
      },
    });
    return s.id;
  });
  await audit(userId, "create", "shipment", id, `order=${orderId} kg=${Math.round(kg)}`);
  return { ok: true as const, id };
}

export async function dispatchShipment(id: number, userId: number) {
  const s = await prisma.shipment.findUnique({ where: { id } });
  if (s?.status !== "LOADING") return { ok: false as const, error: "السند ليس في مرحلة التحميل" };
  await prisma.shipment.update({ where: { id }, data: { status: "DISPATCHED", dispatchedAt: new Date() } });
  await audit(userId, "dispatch", "shipment", id);
  return { ok: true as const };
}

export async function confirmDelivery(id: number, userId: number, receivedBy: string) {
  const s = await prisma.shipment.findUnique({ where: { id } });
  if (!s || s.status === "DELIVERED") return { ok: false as const, error: "السند مستلم مسبقاً" };
  if (!receivedBy.trim()) return { ok: false as const, error: "اكتب اسم المستلم في الموقع" };
  await prisma.$transaction(async (tx) => {
    await tx.shipment.update({
      where: { id },
      data: { status: "DELIVERED", deliveredAt: new Date(), dispatchedAt: s.dispatchedAt ?? new Date(), receivedBy: receivedBy.trim() },
    });
  });
  await refreshDeliveryStatus(s.orderId);
  await audit(userId, "deliver", "shipment", id, receivedBy.trim());
  return { ok: true as const };
}

export async function deleteShipment(id: number, userId: number) {
  const s = await prisma.shipment.findUnique({ where: { id } });
  if (s?.status !== "LOADING") return { ok: false as const, error: "لا يُحذف السند بعد خروج الشاحنة" };
  await prisma.shipment.delete({ where: { id } });
  await audit(userId, "delete", "shipment", id);
  return { ok: true as const, orderId: s.orderId };
}

/** الأوردر يصبح "مُسلَّم" عند اكتمال الإنتاج واستلام العميل لكل ما أُنتج */
export async function refreshDeliveryStatus(orderId: number) {
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: { shipments: true } });
  if (order?.status !== "COMPLETED" || !order.shipments.length) return;
  if (order.shipments.some((s) => s.status !== "DELIVERED")) return;
  const lines = await getShipLines(orderId);
  if (lines.every((l) => l.delivered >= l.produced)) await prisma.order.update({ where: { id: orderId }, data: { status: "DELIVERED" } });
}
