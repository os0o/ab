import Shell from "@/components/Shell";
import PurchaseForm from "./PurchaseForm";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import type { MaterialNeed } from "@/lib/orders";

// يقترح أسطر الشراء من نقص الأوردرات المعتمدة ومن الأصناف تحت حد الطلب
export default async function NewPurchasePage() {
  const user = await requireUser(["PURCHASING", "PRODUCTION_MANAGER"]);
  const [suppliers, materials, orders, coils, minRow, widthsRow] = await Promise.all([
    prisma.supplier.findMany({ orderBy: { name: "asc" } }),
    prisma.material.findMany({ orderBy: { id: "asc" } }),
    prisma.order.findMany({ where: { status: { in: ["APPROVED", "IN_PRODUCTION"] } } }),
    prisma.coil.findMany({ where: { status: { not: "CONSUMED" } }, include: { reservations: { where: { released: false } } } }),
    prisma.setting.findUnique({ where: { key: "minStockKg" } }),
    prisma.setting.findUnique({ where: { key: "coilWidths" } }),
  ]);
  const defaultWidth = Number((widthsRow?.value ?? "1220").split(",")[1] ?? 1220) || 1220;
  const matId = new Map(materials.map((m) => [m.name, m.id]));
  const sugg = new Map<string, { materialId: number; thicknessMm: number; color: string; widthMm: number; kg: number; reason: string }>();
  for (const o of orders)
    for (const n of (o.materialNeeds as unknown as MaterialNeed[] | null) ?? []) {
      const short = n.requiredKg - n.reservedKg;
      if (short <= 0.5) continue;
      const w = n.widthMm ?? defaultWidth;
      const k = `${n.materialName}|${n.thicknessMm}|${n.color}|${w}`;
      const e = sugg.get(k) ?? { materialId: matId.get(n.materialName) ?? materials[0].id, thicknessMm: n.thicknessMm, color: n.color, widthMm: w, kg: 0, reason: "" };
      e.kg += short;
      e.reason = `${e.reason ? e.reason + "، " : ""}نقص أوردر ${o.number}`;
      sugg.set(k, e);
    }
  const minKg = Number(minRow?.value) || 500;
  const stock = new Map<string, { materialId: number; thicknessMm: number; color: string; widthMm: number; free: number }>();
  for (const c of coils) {
    const k = `${c.materialId}|${c.thicknessMm}|${c.color}|${c.widthMm}`;
    const e = stock.get(k) ?? { materialId: c.materialId, thicknessMm: c.thicknessMm, color: c.color, widthMm: c.widthMm, free: 0 };
    e.free += c.remainingKg - c.reservations.reduce((a, r) => a + r.kg, 0);
    stock.set(k, e);
  }
  for (const s of stock.values())
    if (s.free < minKg) {
      const name = materials.find((m) => m.id === s.materialId)?.name;
      const k = `${name}|${s.thicknessMm}|${s.color}|${s.widthMm}`;
      if (!sugg.has(k)) sugg.set(k, { ...s, kg: Math.ceil(minKg * 2 - s.free), reason: "تحت حد الطلب" });
    }
  return (
    <Shell user={user}>
      <h1 className="h1">أمر شراء جديد</h1>
      <PurchaseForm
        suppliers={suppliers.map((s) => ({ id: s.id, name: s.name }))}
        materials={materials.map((m) => ({ id: m.id, name: m.name }))}
        suggestions={[...sugg.values()].map((s) => ({ ...s, kg: Math.ceil(s.kg) }))}
      />
    </Shell>
  );
}
