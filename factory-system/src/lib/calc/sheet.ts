import { bendAngles, Segment } from "./geometry";

export type BendSettings = {
  /** معامل K لموقع المحور المحايد (0.33 افتراضي) */
  kFactor: number;
  /** نصف القطر الداخلي = radiusFactor × السماكة */
  radiusFactor: number;
  /** خصم الثنية المقفولة (180°) = hemFactor × السماكة */
  hemFactor: number;
};

export const DEFAULT_BEND: BendSettings = { kFactor: 0.33, radiusFactor: 1, hemFactor: 0.5 };

export const STEEL_DENSITY = 7850; // kg/m3

/**
 * خصم الثني لزاوية انحراف θ (بالدرجات) عند أخذ الأبعاد من الخارج.
 * BD = 2 (R+T) tan(θ/2) − (π θ / 180)(R + K T)
 */
export function bendDeduction(deflectionDeg: number, t: number, s: BendSettings = DEFAULT_BEND): number {
  const theta = Math.abs(deflectionDeg);
  if (theta < 0.01) return 0;
  if (theta >= 179) return s.hemFactor * t;
  const r = s.radiusFactor * t;
  const ossb = (r + t) * Math.tan(((theta / 2) * Math.PI) / 180);
  const ba = ((Math.PI * theta) / 180) * (r + s.kFactor * t);
  return 2 * ossb - ba;
}

/** عرض الفرد (الشريحة قبل الثني) من الأبعاد الخارجية */
export function developedWidth(segments: Segment[], t: number, s: BendSettings = DEFAULT_BEND): number {
  const total = segments.reduce((a, b) => a + b.length, 0);
  const deductions = bendAngles(segments).reduce((a, d) => a + bendDeduction(d, t, s), 0);
  return Math.round((total - deductions) * 10) / 10;
}

/** الوزن بالكيلو */
export function weightKg(widthMm: number, lengthMm: number, thicknessMm: number, qty = 1, density = STEEL_DENSITY): number {
  const kg = widthMm * lengthMm * thicknessMm * density * 1e-9 * qty;
  return Math.round(kg * 100) / 100;
}
