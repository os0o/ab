import { STEEL_DENSITY, weightKg } from "./sheet";

export type CorrugatedProfileDef = { code: string; name: string; coilWidthMm: number; coverWidthMm: number };

export function corrugatedTotals(
  profile: CorrugatedProfileDef,
  lengthMm: number,
  qty: number,
  thicknessMm: number,
  density = STEEL_DENSITY,
) {
  const coveredM2 = Math.round(((profile.coverWidthMm * lengthMm * qty) / 1e6) * 100) / 100;
  const sheetM2 = Math.round(((profile.coilWidthMm * lengthMm * qty) / 1e6) * 100) / 100;
  return { coveredM2, sheetM2, weightKg: weightKg(profile.coilWidthMm, lengthMm, thicknessMm, qty, density) };
}
