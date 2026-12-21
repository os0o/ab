import "server-only";
import { prisma } from "./db";
import { planStock, type StockPlanRow } from "./calc";
import type { MaterialNeed } from "./orders";

const CONSUMPTION_DAYS = 30;

async function num(key: string, def: number) {
  const r = await prisma.setting.findUnique({ where: { key } });
  const n = Number(r?.value);
  return r && Number.isFinite(n) && n >= 0 ? n : def;
}

export type PlanRow = StockPlanRow & {
  materialName: string;
  thicknessMm: number;
  color: string;
  widths: number[];
  coils: number;
  orders: string[];
  drafts: string[];
};

/** تخطيط المخزون لكل صنف (المادة + السماكة + اللون) */
export async function stockPlan() {
  const since = new Date(Date.now() - CONSUMPTION_DAYS * 86400000);
  const [coils, active, drafts, issues, leadTimeDays, minStockKg, orderLotKg] = await Promise.all([
    prisma.coil.findMany({ where: { status: { not: "CONSUMED" } }, include: { material: true, reservations: { where: { released: false } } } }),
    prisma.order.findMany({ where: { status: { in: ["APPROVED", "IN_PRODUCTION"] } }, select: { number: true, materialNeeds: true } }),
    prisma.order.findMany({ where: { status: "DRAFT" }, select: { number: true, lines: true } }),
    prisma.stockMovement.findMany({ where: { type: "ISSUE", createdAt: { gte: since } }, include: { coil: { include: { material: true } } } }),
    num("leadTimeDays", 14),
    num("minStockKg", 500),
    num("coilOrderKg", 5000),
  ]);
  const k = (m: string, t: number, c: string) => `${m}|${t}|${c}`;
  const map = new Map<string, Omit<PlanRow, keyof StockPlanRow | "key"> & { key: string; freeKg: number; shortageKg: number; draftKg: number; issuedKg: number }>();
  const get = (m: string, t: number, c: string) => {
    const key = k(m, t, c);
    let e = map.get(key);
    if (!e) {
      e = { key, materialName: m, thicknessMm: t, color: c, widths: [], coils: 0, orders: [], drafts: [], freeKg: 0, shortageKg: 0, draftKg: 0, issuedKg: 0 };
      map.set(key, e);
    }
    return e;
  };
  for (const c of coils) {
    const e = get(c.material.name, c.thicknessMm, c.color);
    e.freeKg += Math.max(0, c.remainingKg - c.reservations.reduce((a, r) => a + r.kg, 0));
    e.coils++;
    if (!e.widths.includes(c.widthMm)) e.widths.push(c.widthMm);
  }
  for (const o of active)
    for (const n of (o.materialNeeds as unknown as MaterialNeed[] | null) ?? []) {
      const short = n.requiredKg - n.reservedKg;
      if (short <= 0.5) continue;
      const e = get(n.materialName, n.thicknessMm, n.color);
      e.shortageKg += short;
      if (!e.orders.includes(o.number)) e.orders.push(o.number);
    }
  for (const o of drafts)
    for (const l of o.lines) {
      const e = get(l.materialName, l.thicknessMm, l.color);
      e.draftKg += (l.data as { grossKg?: number }).grossKg ?? l.weightKg;
      if (!e.drafts.includes(o.number)) e.drafts.push(o.number);
    }
  for (const m of issues) get(m.coil.material.name, m.coil.thicknessMm, m.coil.color).issuedKg += m.kg;

  const extra = new Map([...map].map(([key, e]) => [key, e]));
  const rows = planStock(
    [...map.values()].map((e) => ({ key: e.key, freeKg: round(e.freeKg), shortageKg: round(e.shortageKg), draftKg: round(e.draftKg), issuedKg: round(e.issuedKg) })),
    { consumptionDays: CONSUMPTION_DAYS, leadTimeDays, minStockKg, orderLotKg },
  ).map((r) => {
    const e = extra.get(r.key)!;
    return { ...r, materialName: e.materialName, thicknessMm: e.thicknessMm, color: e.color, widths: e.widths.sort((a, b) => a - b), coils: e.coils, orders: e.orders, drafts: e.drafts } as PlanRow;
  });
  return { rows, leadTimeDays, minStockKg, orderLotKg, consumptionDays: CONSUMPTION_DAYS };
}

function round(n: number) {
  return Math.round(n * 10) / 10;
}
