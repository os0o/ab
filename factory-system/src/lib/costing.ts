import "server-only";
import { prisma } from "./db";
import { costOrder, priceOrder, type CostResult, type QuoteLine } from "./calc";
import { getPriceList } from "./pricing";
import type { MaterialNeed } from "./orders";

export async function getOverheadPct() {
  const row = await prisma.setting.findUnique({ where: { key: "overheadPct" } });
  const n = Number(row?.value);
  return row && n >= 0 ? n : 10;
}

/** سعر البيع حسب عرض السعر الحالي (قبل الضريبة) */
export async function quoteSubtotal(orderId: number) {
  const lines = await prisma.orderLine.findMany({ where: { orderId } });
  const prices = await getPriceList();
  return priceOrder(lines.map(toQuoteLine), prices).subtotal;
}

export function toQuoteLine(l: { type: string; title: string; materialName: string; lengthMm: number; quantity: number; weightKg: number; bends: number; data: unknown }): QuoteLine {
  const d = (l.data ?? {}) as { coveredM2?: number; cutLengthMm?: number; pierces?: number; grossKg?: number };
  return {
    type: l.type as QuoteLine["type"],
    title: l.title,
    materialName: l.materialName,
    lengthMm: l.lengthMm,
    quantity: l.quantity,
    weightKg: l.weightKg,
    bends: l.bends,
    coveredM2: d.coveredM2,
    cutLengthMm: d.cutLengthMm,
    pierces: d.pierces,
    grossKg: d.grossKg,
  };
}

export type OrderCost = {
  orderId: number;
  /** التقدير وقت الاعتماد: الاستهلاك النظري والزمن القياسي للكمية المخططة */
  estimate: CostResult;
  /** الفعلي: الصرف بالميزان، الزمن للكمية المنتجة والتالفة، الشاحنات */
  actual: CostResult;
  /** هل صُرفت مادة فعلاً؟ إن لم تُصرف بعد فالفعلي ناقص */
  issued: boolean;
  priceFromQuote: boolean;
  scrapKg: number;
  /** الإنتاج مكتمل (مكتمل أو مُسلَّم): الفعلي نهائي */
  final: boolean;
  /** مادة أُنتجت بدون صرف مسجّل من المخزون، حُسبت بالنظري حتى لا يظهر ربح وهمي */
  unissuedKg: number;
};

/** تكلفة وربحية مجموعة أوردرات دفعة واحدة */
export async function orderCosts(orderIds: number[]): Promise<Map<number, OrderCost>> {
  const out = new Map<number, OrderCost>();
  if (!orderIds.length) return out;
  const [orders, materials, overheadPct, prices] = await Promise.all([
    prisma.order.findMany({
      where: { id: { in: orderIds } },
      include: {
        lines: true,
        workOrders: { include: { machine: true, line: true, movements: { where: { type: "ISSUE" }, include: { coil: { include: { material: true } } } } } },
        shipments: true,
      },
    }),
    prisma.material.findMany(),
    getOverheadPct(),
    getPriceList(),
  ]);
  const matCost = new Map(materials.map((m) => [m.name, m.costPerKg]));
  // الصرف النظري عند اكتمال الأوردر بدون وزن ميزان يُسجّل بدون أمر شغل ومرجعه رقم الأوردر
  const theoretical = await prisma.stockMovement.findMany({
    where: { type: "ISSUE", workOrderId: null, OR: orders.map((o) => ({ reference: { startsWith: o.number } })) },
    include: { coil: { include: { material: true } } },
  });

  for (const o of orders) {
    const revenueQuote = priceOrder(o.lines.map(toQuoteLine), prices).subtotal;
    const revenue = o.salePrice ?? revenueQuote;
    const needs = (o.materialNeeds as unknown as MaterialNeed[] | null) ?? [];
    const coilCost = (c: { costPerKg: number | null; material: { name: string; costPerKg: number } }) => c.costPerKg ?? c.material.costPerKg;

    const estMaterial = needs.length
      ? needs.map((n) => ({ kg: n.requiredKg, costPerKg: matCost.get(n.materialName) ?? 0 }))
      : o.lines.map((l) => ({ kg: (l.data as { grossKg?: number }).grossKg ?? l.weightKg, costPerKg: matCost.get(l.materialName) ?? 0 }));
    const estMachines = o.workOrders.length
      ? o.workOrders.map((w) => ({ name: w.machine.name, minutes: w.plannedQty * w.machine.minutesPerUnit, hourlyCost: w.machine.hourlyCost }))
      : [];
    const estTransport = 0;

    const issuedMoves = [
      ...o.workOrders.flatMap((w) => w.movements.map((m) => ({ name: m.coil.material.name, kg: m.kg, costPerKg: coilCost(m.coil) }))),
      ...theoretical.filter((m) => m.reference?.startsWith(o.number)).map((m) => ({ name: m.coil.material.name, kg: m.kg, costPerKg: coilCost(m.coil) })),
    ];
    const actMaterial = issuedMoves.map(({ kg, costPerKg }) => ({ kg, costPerKg }));
    const final = o.status === "COMPLETED" || o.status === "DELIVERED";
    let unissuedKg = 0;
    if (final) {
      // بعد اكتمال الإنتاج: أي مادة نظرية لم يُسجّل صرفها تُحسب بتكلفتها (وتظهر كتنبيه تسرّب مخزون)
      const estBy = new Map<string, number>();
      for (const n of needs) estBy.set(n.materialName, (estBy.get(n.materialName) ?? 0) + n.requiredKg);
      for (const [name, estKg] of estBy) {
        const got = issuedMoves.filter((m) => m.name === name).reduce((a, m) => a + m.kg, 0);
        const missing = estKg - got;
        if (missing > estKg * 0.02) {
          unissuedKg += missing;
          actMaterial.push({ kg: missing, costPerKg: matCost.get(name) ?? 0 });
        }
      }
    }
    const actMachines = o.workOrders.map((w) => ({
      name: w.machine.name,
      minutes: (w.producedQty + w.scrapQty) * w.machine.minutesPerUnit,
      hourlyCost: w.machine.hourlyCost,
    }));
    const transport = o.shipments.reduce((a, s) => a + s.tripCost, 0);
    const scrapKg = o.workOrders.reduce((a, w) => a + (w.line && w.line.quantity ? (w.scrapQty * w.line.weightKg) / w.line.quantity : 0), 0);

    out.set(o.id, {
      orderId: o.id,
      estimate: costOrder({ revenue, material: estMaterial, machines: estMachines, transport: estTransport, overheadPct }),
      actual: costOrder({ revenue, material: actMaterial, machines: actMachines, transport, overheadPct }),
      issued: issuedMoves.length > 0,
      final,
      unissuedKg: Math.round(unissuedKg),
      priceFromQuote: o.salePrice == null,
      scrapKg: Math.round(scrapKg * 10) / 10,
    });
  }
  return out;
}

export async function setSalePrice(orderId: number, price: number | null) {
  await prisma.order.update({ where: { id: orderId }, data: { salePrice: price } });
}
