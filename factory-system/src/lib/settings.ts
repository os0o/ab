import { prisma } from "./db";
import { BendSettings, DEFAULT_BEND } from "./calc";

export async function getBendSettings(): Promise<BendSettings> {
  const rows = await prisma.setting.findMany({ where: { key: { in: ["kFactor", "radiusFactor", "hemFactor"] } } });
  const m = Object.fromEntries(rows.map((r) => [r.key, Number(r.value)]));
  return {
    kFactor: m.kFactor > 0 ? m.kFactor : DEFAULT_BEND.kFactor,
    radiusFactor: m.radiusFactor > 0 ? m.radiusFactor : DEFAULT_BEND.radiusFactor,
    hemFactor: m.hemFactor >= 0 && m.hemFactor !== undefined && !Number.isNaN(m.hemFactor) ? m.hemFactor : DEFAULT_BEND.hemFactor,
  };
}

export async function getStandardCoilWidths(): Promise<number[]> {
  const row = await prisma.setting.findUnique({ where: { key: "coilWidths" } });
  const list = (row?.value ?? "1000,1220,1250").split(",").map((s) => Number(s.trim())).filter((n) => n > 0);
  return list.length ? list : [1000, 1220, 1250];
}

export async function getEdgeTrim(): Promise<number> {
  const row = await prisma.setting.findUnique({ where: { key: "edgeTrimMm" } });
  const n = Number(row?.value);
  return n >= 0 && row ? n : 10;
}

export async function audit(userId: number | null, action: string, entity: string, entityId?: number, details?: string) {
  await prisma.auditLog.create({ data: { userId, action, entity, entityId, details } });
}
