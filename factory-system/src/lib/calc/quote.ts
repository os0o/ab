// عرض السعر: المادة بالكيلو + أجور التشكيل + الضريبة

export type PriceList = {
  /** سعر الكيلو لكل مادة */
  materialPerKg: Record<string, number>;
  /** سعر الثنية لكل متر طولي (طعاجة) */
  bendPerMeter: number;
  /** أجور التشكيل للمسحوب لكل متر */
  purlinPerMeter: number;
  /** أجور تشكيل الزنك لكل م² مغطى */
  corrugatedPerM2: number;
  /** أجور التشريح لكل كيلو */
  slittingPerKg: number;
  /** أجور الليزر لكل متر قص */
  laserPerMeter?: number;
  /** أجور الليزر لكل ثقب (بداية قص) */
  laserPerPierce?: number;
  /** نسبة الضريبة % */
  vatPct: number;
};

export type QuoteLine = {
  type: "BRAKE" | "PURLIN" | "CORRUGATED" | "SLITTING" | "LASER";
  title: string;
  materialName: string;
  lengthMm: number;
  quantity: number;
  weightKg: number;
  bends: number;
  coveredM2?: number;
  /** لليزر: طول القص للقطعة مم، عدد الثقب للقطعة، والوزن المستهلك من اللوح */
  cutLengthMm?: number;
  pierces?: number;
  grossKg?: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

export function priceLine(l: QuoteLine, p: PriceList) {
  const material = (l.type === "LASER" && l.grossKg ? l.grossKg : l.weightKg) * (p.materialPerKg[l.materialName] ?? 0);
  const meters = (l.lengthMm / 1000) * l.quantity;
  let labor = 0;
  if (l.type === "BRAKE") labor = l.bends * meters * p.bendPerMeter + l.weightKg * p.slittingPerKg;
  if (l.type === "PURLIN") labor = meters * p.purlinPerMeter + l.weightKg * p.slittingPerKg;
  if (l.type === "CORRUGATED") labor = (l.coveredM2 ?? 0) * p.corrugatedPerM2;
  if (l.type === "SLITTING") labor = l.weightKg * p.slittingPerKg;
  if (l.type === "LASER")
    labor = l.quantity * (((l.cutLengthMm ?? 0) / 1000) * (p.laserPerMeter ?? 0) + (l.pierces ?? 0) * (p.laserPerPierce ?? 0));
  const total = material + labor;
  return { material: r2(material), labor: r2(labor), total: r2(total), unit: l.quantity ? r2(total / l.quantity) : 0 };
}

export function priceOrder(lines: QuoteLine[], p: PriceList) {
  const priced = lines.map((l) => ({ line: l, ...priceLine(l, p) }));
  const subtotal = r2(priced.reduce((a, b) => a + b.total, 0));
  const vat = r2((subtotal * p.vatPct) / 100);
  return { lines: priced, subtotal, vat, total: r2(subtotal + vat) };
}
