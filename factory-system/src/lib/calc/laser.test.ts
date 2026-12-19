import { describe, expect, it } from "vitest";
import { cutSpeed, generateHangar, DEFAULT_HANGAR, laserGrossKg, laserPart, nestOnPlate } from "./index";
import { computeLine } from "../lines";

describe("الليزر", () => {
  it("قاعدة 300×400 بأربع ثقوب Ø24", () => {
    const r = laserPart({ shape: "RECT", widthMm: 300, lengthMm: 400, holes: 4, holeDiaMm: 24 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.calc.netAreaMm2).toBeCloseTo(120000 - 4 * Math.PI * 144, 3);
    expect(r.calc.cutLengthMm).toBeCloseTo(1400 + 4 * Math.PI * 24, 3);
    expect(r.calc.pierces).toBe(5);
  });

  it("الوزن والاستهلاك من اللوح", () => {
    const r = computeLine(
      { type: "LASER", materialName: "حديد", thicknessMm: 16, color: "أسود", lengthMm: 400, quantity: 10, laser: { shape: "RECT", widthMm: 300, lengthMm: 400, holes: 0, holeDiaMm: 0 } },
      { corrugatedProfiles: [] },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.line.weightKg).toBeCloseTo(0.3 * 0.4 * 0.016 * 7850 * 10, 3); // 150.72
    expect(r.line.grossKg!).toBeGreaterThan(r.line.weightKg);
    expect(r.line.machineKind).toBe("LASER");
  });

  it("الدائرة: الطول = القطر، والحلقة تنقص المساحة", () => {
    const r = computeLine(
      { type: "LASER", materialName: "حديد", thicknessMm: 10, color: "أسود", lengthMm: 999, quantity: 1, laser: { shape: "CIRCLE", widthMm: 200, lengthMm: 0, holes: 0, holeDiaMm: 0, innerDiaMm: 100 } },
      { corrugatedProfiles: [] },
    );
    expect(r.ok && r.line.lengthMm).toBe(200);
    const c = laserPart({ shape: "CIRCLE", widthMm: 200, lengthMm: 200, holes: 0, holeDiaMm: 0, innerDiaMm: 100 });
    expect(c.ok && c.calc.netAreaMm2).toBeCloseTo(Math.PI * (10000 - 2500), 3);
  });

  it("الكوع: نصف المستطيل ناقص قص الزاوية", () => {
    const c = laserPart({ shape: "GUSSET", widthMm: 200, lengthMm: 300, holes: 0, holeDiaMm: 0, snipMm: 20 });
    expect(c.ok && c.calc.netAreaMm2).toBeCloseTo(30000 - 200, 3);
  });

  it("أخطاء الإدخال", () => {
    expect(laserPart({ shape: "RECT", widthMm: 0, lengthMm: 100, holes: 0, holeDiaMm: 0 }).ok).toBe(false);
    expect(laserPart({ shape: "RECT", widthMm: 100, lengthMm: 100, holes: 2, holeDiaMm: 0 }).ok).toBe(false);
    expect(laserPart({ shape: "CIRCLE", widthMm: 100, lengthMm: 0, holes: 0, holeDiaMm: 0, innerDiaMm: 120 }).ok).toBe(false);
  });

  it("ترتيب على لوح 1500×3000", () => {
    const c = laserPart({ shape: "RECT", widthMm: 300, lengthMm: 400, holes: 0, holeDiaMm: 0 });
    if (!c.ok) throw new Error();
    const n = nestOnPlate(c.calc, 50, 1500, 3000, 10)!;
    // 4 × 7 = 28 أو 3 × 9 = 27 → 28
    expect(n.perPlate).toBe(28);
    expect(n.plates).toBe(2);
    expect(nestOnPlate(c.calc, 1, 200, 200)).toBeNull();
    expect(laserGrossKg(c.calc, 1, 10, 7850, 10)).toBeCloseTo((310 * 410 * 10 * 7850) / 1e9, 6);
  });

  it("السرعة تقل مع السماكة", () => {
    expect(cutSpeed(1)).toBeGreaterThan(cutSpeed(6));
    expect(cutSpeed(7)).toBeLessThan(cutSpeed(6));
    expect(cutSpeed(7)).toBeGreaterThan(cutSpeed(8));
  });

  it("مولّد الهنجر يحسب قواعد الأعمدة والكليتات", () => {
    const h = {
      ...DEFAULT_HANGAR,
      roofSheet: { ...DEFAULT_HANGAR.roofSheet, coverWidthMm: 1000 },
      wallSheet: { ...DEFAULT_HANGAR.wallSheet, coverWidthMm: 1000 },
    };
    const r = generateHangar(h);
    const laser = r.lines.filter((l) => l.type === "LASER");
    // 40 م / 6 = 7 فتحات → 8 إطارات × 2 عمود + أعمدة الواجهة (20/5 = 4 فتحات → 3 أعمدة × 2)
    const base = laser.find((l) => l.title.startsWith("قواعد"));
    expect(base && base.type === "LASER" && base.quantity).toBe(16 + 6);
    const roof = laser.find((l) => l.title.includes("السقف"));
    expect(roof && roof.type === "LASER" && roof.quantity).toBe(r.roofPurlinRows * 2 * 8);
    const off = generateHangar({ ...h, plates: { ...h.plates!, enabled: false } });
    expect(off.lines.some((l) => l.type === "LASER")).toBe(false);
  });
});
