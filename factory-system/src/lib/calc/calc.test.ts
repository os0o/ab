import { describe, expect, it } from "vitest";
import {
  bendAngles,
  bendDeduction,
  chooseBrake,
  corrugatedTotals,
  deflection,
  developedWidth,
  planSlitting,
  points,
  purlinSegments,
  snapAngle,
  weightKg,
} from "./index";
import { computeLine } from "../lines";

describe("geometry", () => {
  it("computes deflection in (-180,180]", () => {
    expect(deflection(0, 90)).toBe(90);
    expect(deflection(0, 270)).toBe(-90);
    expect(deflection(90, 270)).toBe(180);
    expect(deflection(350, 10)).toBe(20);
  });
  it("traces points and bends", () => {
    const segs = [
      { length: 50, angle: 90 },
      { length: 100, angle: 0 },
      { length: 50, angle: 270 },
    ];
    expect(points(segs).at(-1)).toEqual({ x: 100, y: 0 });
    expect(bendAngles(segs)).toEqual([-90, -90]);
  });
  it("snaps angles", () => {
    expect(snapAngle(44)).toBe(45);
    expect(snapAngle(-3)).toBe(0);
    expect(snapAngle(358)).toBe(0);
  });
});

describe("sheet", () => {
  it("bend deduction for 90° with R=T, K=0.33 is ≈1.911T", () => {
    // 2*(2T) - (π/2)(1.33T) = 4T - 2.089T = 1.911T
    expect(bendDeduction(90, 1)).toBeCloseTo(1.911, 2);
    expect(bendDeduction(0, 1)).toBe(0);
    expect(bendDeduction(180, 1)).toBe(0.5);
  });
  it("developed width of a U channel 50/100/50 at 1mm", () => {
    const segs = [
      { length: 50, angle: 90 },
      { length: 100, angle: 0 },
      { length: 50, angle: 270 },
    ];
    expect(developedWidth(segs, 1)).toBeCloseTo(200 - 2 * 1.911, 1);
  });
  it("weight of 1000x1000x1 steel is 7.85kg", () => {
    expect(weightKg(1000, 1000, 1)).toBe(7.85);
  });
});

describe("machines", () => {
  it("chooses brake by length", () => {
    expect(chooseBrake(2500)).toEqual({ ok: true, kind: "BRAKE_3M" });
    expect(chooseBrake(3000)).toEqual({ ok: true, kind: "BRAKE_3M" });
    expect(chooseBrake(4500)).toEqual({ ok: true, kind: "BRAKE_6M" });
    expect(chooseBrake(6500).ok).toBe(false);
  });
});

describe("purlin", () => {
  it("C and Z have four 90° bends and same strip width", () => {
    const c = purlinSegments({ shape: "C", web: 200, flange: 70, lip: 20 });
    const z = purlinSegments({ shape: "Z", web: 200, flange: 70, lip: 20 });
    expect(bendAngles(c).map(Math.abs)).toEqual([90, 90, 90, 90]);
    expect(bendAngles(z).map(Math.abs)).toEqual([90, 90, 90, 90]);
    expect(developedWidth(c, 2)).toBe(developedWidth(z, 2));
  });
});

describe("corrugated", () => {
  it("computes areas and weight", () => {
    const r = corrugatedTotals({ code: "T", name: "x", coilWidthMm: 1000, coverWidthMm: 900 }, 5000, 10, 0.5);
    expect(r.coveredM2).toBe(45);
    expect(r.sheetM2).toBe(50);
    expect(r.weightKg).toBeCloseTo(196.25, 2);
  });
});

describe("slitting", () => {
  it("packs strips with little waste and covers all meters", () => {
    const { patterns, unplaceable } = planSlitting(
      [
        { widthMm: 300, linearM: 100 },
        { widthMm: 400, linearM: 50 },
        { widthMm: 1300, linearM: 10 },
      ],
      { coilWidths: [1000, 1250], edgeTrimMm: 10 },
    );
    expect(unplaceable).toEqual([1300]);
    const produced = new Map<number, number>();
    for (const p of patterns) {
      expect(p.usedMm).toBeLessThanOrEqual(p.coilWidthMm - 10);
      for (const s of p.strips) produced.set(s, (produced.get(s) ?? 0) + p.runLengthM);
    }
    expect(produced.get(300)).toBeCloseTo(100, 1);
    expect(produced.get(400)).toBeCloseTo(50, 1);
  });
});

describe("computeLine", () => {
  const ctx = { corrugatedProfiles: [{ code: "R1", name: "شبه منحرف", coilWidthMm: 1220, coverWidthMm: 1000 }] };
  it("brake line picks 6m machine", () => {
    const r = computeLine(
      {
        type: "BRAKE",
        materialName: "مجلفن",
        thicknessMm: 0.5,
        color: "أبيض",
        lengthMm: 4000,
        quantity: 10,
        coloredSide: "left",
        segments: [
          { length: 20, angle: 90 },
          { length: 100, angle: 0 },
        ],
      },
      ctx,
    );
    expect(r.ok && r.line.machineKind).toBe("BRAKE_6M");
    expect(r.ok && r.line.bends).toBe(1);
  });
  it("rejects missing values", () => {
    const r = computeLine(
      { type: "CORRUGATED", materialName: "م", thicknessMm: 0.4, color: "x", lengthMm: 0, quantity: 1, profileCode: "R1" },
      ctx,
    );
    expect(r.ok).toBe(false);
  });
});
