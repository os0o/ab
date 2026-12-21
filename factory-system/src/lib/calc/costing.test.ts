import { describe, expect, it } from "vitest";
import { costOrder } from "./costing";
import { planStock } from "./stockplan";

describe("تكلفة الأوردر", () => {
  it("المادة + المكائن + النقل + المصاريف العامة", () => {
    const r = costOrder({
      revenue: 10000,
      material: [
        { kg: 1000, costPerKg: 4 },
        { kg: 500, costPerKg: 5 },
      ],
      machines: [
        { name: "المسحوب", minutes: 120, hourlyCost: 100 },
        { name: "المسحوب", minutes: 60, hourlyCost: 100 },
      ],
      transport: 500,
      overheadPct: 10,
    });
    expect(r.material).toBe(6500);
    expect(r.machine).toBe(300);
    expect(r.machineHours).toBe(3);
    expect(r.direct).toBe(7300);
    expect(r.overhead).toBe(730);
    expect(r.total).toBe(8030);
    expect(r.profit).toBe(1970);
    expect(r.marginPct).toBe(19.7);
    expect(r.byMachine).toHaveLength(1);
  });
  it("خسارة عند تكلفة أعلى من البيع", () => {
    const r = costOrder({ revenue: 1000, material: [{ kg: 300, costPerKg: 4 }], machines: [], transport: 0, overheadPct: 0 });
    expect(r.profit).toBe(-200);
    expect(r.marginPct).toBe(-20);
  });
});

describe("تخطيط المخزون", () => {
  const o = { consumptionDays: 30, leadTimeDays: 14, minStockKg: 500, orderLotKg: 5000 };
  it("نقص لأوردر معتمد يُقترح شراؤه مقرباً لوزن اللفة", () => {
    const [r] = planStock([{ key: "a", freeKg: 0, shortageKg: 3200, draftKg: 0, issuedKg: 0 }], o);
    expect(r.level).toBe("short");
    expect(r.suggestKg).toBe(5000);
  });
  it("مخزون ينتهي قبل وصول الشراء", () => {
    // 300 كجم يومياً، الحر 3000 = 10 أيام < 14
    const [r] = planStock([{ key: "b", freeKg: 3000, shortageKg: 0, draftKg: 0, issuedKg: 9000 }], o);
    expect(r.level).toBe("low");
    expect(Math.round(r.coverDays)).toBe(10);
    expect(r.suggestKg).toBe(5000); // 4200 + 500 − 3000 = 1700 → 5000
  });
  it("مخزون كافٍ", () => {
    const [r] = planStock([{ key: "c", freeKg: 20000, shortageKg: 0, draftKg: 1000, issuedKg: 3000 }], o);
    expect(r.level).toBe("ok");
    expect(r.suggestKg).toBe(0);
  });
  it("الترتيب: النقص أولاً", () => {
    const rows = planStock(
      [
        { key: "ok", freeKg: 20000, shortageKg: 0, draftKg: 0, issuedKg: 0 },
        { key: "short", freeKg: 0, shortageKg: 100, draftKg: 0, issuedKg: 0 },
      ],
      o,
    );
    expect(rows[0].key).toBe("short");
  });
});
