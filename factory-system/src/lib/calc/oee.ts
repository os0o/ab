// مؤشر الفعالية الكلية للمعدة OEE = التوافر × الأداء × الجودة

export type OeeInput = {
  /** الوقت المخطط للتشغيل بالدقائق خلال الفترة */
  plannedMin: number;
  /** دقائق التوقف بسبب عطل أو صيانة */
  downtimeMin: number;
  /** عدد الوحدات المنتجة (سليم + تالف) */
  totalUnits: number;
  goodUnits: number;
  /** الزمن القياسي للوحدة بالدقائق */
  idealMinPerUnit: number;
};

export function oee(i: OeeInput) {
  const runMin = Math.max(0, i.plannedMin - i.downtimeMin);
  const availability = i.plannedMin > 0 ? runMin / i.plannedMin : 0;
  const performance = runMin > 0 ? Math.min(1, (i.totalUnits * i.idealMinPerUnit) / runMin) : 0;
  const quality = i.totalUnits > 0 ? i.goodUnits / i.totalUnits : 0;
  const r = (n: number) => Math.round(n * 1000) / 10;
  return { availability: r(availability), performance: r(performance), quality: r(quality), oee: r(availability * performance * quality) };
}

/** دقائق تقاطع فترة [a1,a2] مع [b1,b2] */
export function overlapMin(a1: Date, a2: Date, b1: Date, b2: Date) {
  const s = Math.max(a1.getTime(), b1.getTime());
  const e = Math.min(a2.getTime(), b2.getTime());
  return e > s ? (e - s) / 60000 : 0;
}
