import { describe, expect, it } from "vitest";
import { bayLengths, generateHangar, splitLength, type HangarInput } from "./index";

const base: HangarInput = {
  spanMm: 20000,
  lengthMm: 40000,
  eaveHeightMm: 6000,
  roofType: "GABLE",
  slopePct: 10,
  baySpacingMm: 6000,
  endBaySpacingMm: 5000,
  purlinSpacingMm: 1500,
  girtSpacingMm: 1500,
  purlinLapMm: 0,
  eaveOverhangMm: 150,
  maxSheetMm: 12000,
  sheetLapMm: 200,
  cladSides: true,
  cladEnds: true,
  roofPurlin: { shape: "Z", web: 200, flange: 70, lip: 20, thicknessMm: 2, materialName: "م", color: "x" },
  girt: { shape: "C", web: 150, flange: 60, lip: 20, thicknessMm: 1.5, materialName: "م", color: "x" },
  roofSheet: { profileCode: "R", coverWidthMm: 1000, thicknessMm: 0.5, materialName: "م", color: "x" },
  wallSheet: { profileCode: "R", coverWidthMm: 1000, thicknessMm: 0.4, materialName: "م", color: "x" },
  flashing: { thicknessMm: 0.5, materialName: "م", color: "x", pieceMm: 3000, lapMm: 100 },
};

const total = (cuts: { quantity: number }[]) => cuts.reduce((a, c) => a + c.quantity, 0);

describe("hangar helpers", () => {
  it("splits bays with remainder", () => {
    expect(bayLengths(40000, 6000)).toEqual([6000, 6000, 6000, 6000, 6000, 6000, 4000]);
  });
  it("splits long sheets with lap", () => {
    expect(splitLength(11000, 12000, 200)).toEqual([11000]);
    const p = splitLength(15000, 12000, 200);
    expect(p.length).toBe(2);
    expect(p[0] * 2 - 200).toBeGreaterThanOrEqual(15000);
  });
});

describe("generateHangar", () => {
  const r = generateHangar(base);
  it("computes rise and rafter for a 20m gable at 10%", () => {
    expect(r.rise).toBe(1000);
    expect(r.rafter).toBe(10050);
  });
  it("roof purlins: rows per slope × 2 slopes × 7 bays", () => {
    const roof = r.lines.find((l) => l.title.startsWith("مدادات السقف"))!;
    expect(r.roofPurlinRows).toBe(8); // ceil(10050/1500)=7 +1
    expect(roof.type === "PURLIN" && total(roof.cuts)).toBe(8 * 2 * 7);
  });
  it("roof sheets cover the length on both slopes", () => {
    const s = r.lines.find((l) => l.title === "زنك السقف")!;
    expect(s.type === "CORRUGATED" && s.cuts).toEqual([{ lengthMm: 10200, quantity: 80 }]);
  });
  it("end wall sheets are stepped up to the ridge", () => {
    const e = r.lines.find((l) => l.title.startsWith("زنك الواجهات"))!;
    if (e.type !== "CORRUGATED") throw new Error();
    expect(total(e.cuts)).toBe(40); // 20 sheets × 2 ends
    expect(e.cuts[0].lengthMm).toBe(7000); // at ridge
    expect(e.cuts.at(-1)!.lengthMm).toBe(6100); // at the corner: 6000 + 100
  });
  it("ridge cap pieces with lap", () => {
    const rc = r.lines.find((l) => l.title.startsWith("قبعة"))!;
    expect(rc.type === "BRAKE" && rc.quantity).toBe(Math.ceil((40000 - 100) / 2900));
  });
  it("mono slope has a taller high wall and no ridge", () => {
    const m = generateHangar({ ...base, roofType: "MONO", slopePct: 5 });
    expect(m.rise).toBe(1000);
    expect(m.lines.some((l) => l.title.startsWith("قبعة"))).toBe(false);
    const side = m.lines.find((l) => l.title === "زنك الجدران الجانبية")!;
    expect(side.type === "CORRUGATED" && side.cuts.map((c) => c.lengthMm)).toEqual([7000, 6000]);
  });
});
