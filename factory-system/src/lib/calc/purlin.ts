import { Segment } from "./geometry";

export type PurlinShape = "C" | "Z";
export type PurlinParams = { shape: PurlinShape; web: number; flange: number; lip: number };

/** أضلاع قطاع سي أو زد (أبعاد خارجية) */
export function purlinSegments(p: PurlinParams): Segment[] {
  if (p.shape === "C") {
    return [
      { length: p.lip, angle: 90 },
      { length: p.flange, angle: 180 },
      { length: p.web, angle: 270 },
      { length: p.flange, angle: 0 },
      { length: p.lip, angle: 90 },
    ];
  }
  return [
    { length: p.lip, angle: 90 },
    { length: p.flange, angle: 0 },
    { length: p.web, angle: 270 },
    { length: p.flange, angle: 0 },
    { length: p.lip, angle: 90 },
  ].filter((s) => s.length > 0);
}

export function purlinLabel(p: PurlinParams, t: number): string {
  return `${p.shape} ${p.web}×${p.flange}×${p.lip} - ${t} مم`;
}
