// تخطيط المخزون: هل يكفي المخزون الحر للأوردرات المعتمدة والمسودات والاستهلاك المعتاد حتى يصل الشراء؟

export type StockPlanInput = {
  key: string;
  /** المخزون الحر (الرصيد ناقص المحجوز) */
  freeKg: number;
  /** نقص الأوردرات المعتمدة (المطلوب ناقص المحجوز) */
  shortageKg: number;
  /** احتياج تقديري لأوردرات المسودة */
  draftKg: number;
  /** الصرف في آخر consumptionDays يوم */
  issuedKg: number;
};

export type StockPlanOptions = { consumptionDays: number; leadTimeDays: number; minStockKg: number; orderLotKg: number };

export type StockPlanRow = StockPlanInput & {
  dailyKg: number;
  /** أيام التغطية بالمخزون الحر بعد خصم المسودات (Infinity إذا لا يوجد استهلاك) */
  coverDays: number;
  /** الكمية المقترحة للشراء مقربة لوزن اللفة */
  suggestKg: number;
  level: "short" | "low" | "ok";
  reason: string;
};

export function planStock(rows: StockPlanInput[], o: StockPlanOptions): StockPlanRow[] {
  return rows
    .map((r) => {
      const dailyKg = o.consumptionDays > 0 ? r.issuedKg / o.consumptionDays : 0;
      const afterDrafts = r.freeKg - r.draftKg;
      const coverDays = dailyKg > 0 ? Math.max(0, afterDrafts) / dailyKg : Infinity;
      // ما نحتاجه ليصل الشراء: النقص + المسودات + استهلاك فترة التوريد + الحد الأدنى − الحر
      const need = r.shortageKg + r.draftKg + dailyKg * o.leadTimeDays + o.minStockKg - r.freeKg;
      const lot = o.orderLotKg > 0 ? o.orderLotKg : 1;
      const suggestKg = need > 0.5 ? Math.ceil(need / lot) * lot : 0;
      let level: StockPlanRow["level"] = "ok";
      let reason = coverDays === Infinity ? "لا يوجد استهلاك حديث" : `يكفي ${Math.floor(coverDays)} يوم`;
      if (r.shortageKg > 0.5) {
        level = "short";
        reason = "ينقص لأوردرات معتمدة";
      } else if (afterDrafts < 0) {
        level = "short";
        reason = "لا يكفي أوردرات المسودة";
      } else if (coverDays < o.leadTimeDays) {
        level = "low";
        reason = afterDrafts <= 0.5 ? "نفد المخزون الحر وعليه استهلاك" : `ينتهي خلال ${Math.floor(coverDays)} يوم وفترة التوريد ${o.leadTimeDays} يوم`;
      } else if (r.freeKg < o.minStockKg) {
        level = "low";
        reason = "تحت الحد الأدنى";
      }
      return { ...r, dailyKg: Math.round(dailyKg * 10) / 10, coverDays, suggestKg, level, reason };
    })
    .sort((a, b) => rank(a.level) - rank(b.level) || b.suggestKg - a.suggestKg);
}

function rank(l: StockPlanRow["level"]) {
  return l === "short" ? 0 : l === "low" ? 1 : 2;
}
