import "server-only";
import { prisma } from "./db";
import type { PriceList } from "./calc";
import { DEFAULT_CALENDAR, type ShiftCalendar } from "./calc";

async function num(key: string, def: number) {
  const r = await prisma.setting.findUnique({ where: { key } });
  const n = Number(r?.value);
  return r && Number.isFinite(n) ? n : def;
}

export async function getPriceList(): Promise<PriceList> {
  const materials = await prisma.material.findMany();
  return {
    materialPerKg: Object.fromEntries(materials.map((m) => [m.name, m.pricePerKg])),
    bendPerMeter: await num("bendPerMeter", 1),
    purlinPerMeter: await num("purlinPerMeter", 2),
    corrugatedPerM2: await num("corrugatedPerM2", 3),
    slittingPerKg: await num("slittingPerKg", 0.1),
    laserPerMeter: await num("laserPerMeter", 1.5),
    laserPerPierce: await num("laserPerPierce", 0.25),
    vatPct: await num("vatPct", 15),
  };
}

export async function getCalendar(): Promise<ShiftCalendar> {
  return { ...DEFAULT_CALENDAR, startHour: await num("shiftStart", 7), endHour: await num("shiftEnd", 17) };
}
