import { describe, expect, it } from "vitest";
import { assignMarks, bundleSizes, lengthFit, loadSequence, parseTrucks, planTrucks, DEFAULT_TRUCKS } from "./shipping";

describe("علامات التركيب", () => {
  it("ترقّم كل نوع على حدة", () => {
    const marks = assignMarks([
      { type: "LASER", title: "قواعد الأعمدة 300×400×16" },
      { type: "PURLIN", title: "مدادات السقف Z200" },
      { type: "PURLIN", title: "مدادات السقف Z200" },
      { type: "PURLIN", title: "مدادات الجدران الجانبية C200" },
      { type: "PURLIN", title: "مدادات الواجهات C200" },
      { type: "CORRUGATED", title: "زنك السقف" },
      { type: "CORRUGATED", title: "زنك الواجهات (أطوال متدرجة)" },
      { type: "BRAKE", title: "ريدج" },
      { type: "LASER", title: "كليت مداد" },
    ]);
    expect(marks).toEqual(["BP-1", "RP-1", "RP-2", "SG-1", "EG-1", "RS-1", "ES-1", "FL-1", "CL-1"]);
  });
  it("ترتيب التحميل يتبع التركيب", () => {
    expect(loadSequence("LASER", "قاعدة")).toBeLessThan(loadSequence("PURLIN", "مدادات السقف"));
    expect(loadSequence("PURLIN", "مدادات السقف")).toBeLessThan(loadSequence("CORRUGATED", "زنك السقف"));
    expect(loadSequence("CORRUGATED", "زنك السقف")).toBeLessThan(loadSequence("BRAKE", "ريدج"));
  });
});

describe("توزيع الشاحنات", () => {
  it("لا يتجاوز الحمولة ويقسم البند على شاحنتين", () => {
    const { trucks } = planTrucks(
      [
        { lineId: 2, mark: "RS-1", title: "زنك", lengthMm: 9000, unitKg: 30, qty: 400, seq: 7 },
        { lineId: 1, mark: "BP-1", title: "قاعدة", lengthMm: 400, unitKg: 15, qty: 22, seq: 1 },
      ],
      10000,
    );
    expect(trucks.length).toBe(2);
    expect(trucks[0].items[0].lineId).toBe(1); // القواعد أولاً
    for (const t of trucks) expect(t.kg).toBeLessThanOrEqual(10000);
    const shipped = trucks.flatMap((t) => t.items).filter((i) => i.lineId === 2).reduce((a, b) => a + b.qty, 0);
    expect(shipped).toBe(400);
  });
  it("القطعة الأثقل من الشاحنة تُستبعد", () => {
    const r = planTrucks([{ lineId: 1, mark: "X", title: "", lengthMm: 1, unitKg: 5000, qty: 1, seq: 1 }], 4000);
    expect(r.oversize).toEqual([1]);
    expect(r.trucks.length).toBe(0);
  });
  it("الطول مقابل صندوق الشاحنة", () => {
    expect(lengthFit(12000, 12500)).toBe("ok");
    expect(lengthFit(13200, 12500)).toBe("overhang");
    expect(lengthFit(14000, 12500)).toBe("too-long");
  });
  it("قراءة أنواع الشاحنات من الإعدادات", () => {
    expect(parseTrucks("")).toEqual(DEFAULT_TRUCKS);
    const t = parseTrucks("تريلا:13600:26000:1700; دينا:5000:4000");
    expect(t.map((x) => x.bedMm)).toEqual([13600, 5000]);
    expect(t.map((x) => x.tripCost)).toEqual([1700, 0]);
  });
});

describe("الربطات", () => {
  it("المسحوب 25 قطعة كحد أقصى وتوزيع متساوٍ", () => {
    expect(bundleSizes("PURLIN", 40, 60)).toEqual([20, 20, 20]);
  });
  it("حد الوزن 2 طن", () => {
    const b = bundleSizes("CORRUGATED", 50, 100);
    expect(Math.max(...b) * 50).toBeLessThanOrEqual(2000);
    expect(b.reduce((a, c) => a + c, 0)).toBe(100);
  });
});
