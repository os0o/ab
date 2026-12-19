// مولّد أوردر الهنجر: من مقاسات المبنى إلى بنود المصنع (مدادات، زنك، فلاشنج)
// كل الأطوال بالمليمتر

import type { Segment } from "./geometry";
import type { PurlinShape } from "./purlin";
import type { LaserPart } from "./laser";

export type Section = { shape: PurlinShape; web: number; flange: number; lip: number; thicknessMm: number; materialName: string; color: string };
export type Sheet = { profileCode: string; coverWidthMm: number; thicknessMm: number; materialName: string; color: string };
export type Flashing = { thicknessMm: number; materialName: string; color: string; pieceMm: number; lapMm: number };

/** ألواح الليزر للهيكل: قواعد الأعمدة وألواح تثبيت المدادات */
export type Plates = {
  enabled: boolean;
  materialName: string;
  color: string;
  baseWMm: number;
  baseLMm: number;
  baseTMm: number;
  baseHoles: number;
  baseHoleDiaMm: number;
  cleatWMm: number;
  cleatTMm: number;
  cleatHoleDiaMm: number;
};

export type HangarInput = {
  spanMm: number; // العرض
  lengthMm: number; // الطول
  eaveHeightMm: number; // ارتفاع الجدار عند الحافة
  roofType: "GABLE" | "MONO";
  slopePct: number; // ميل السقف %
  baySpacingMm: number; // المسافة بين الإطارات
  endBaySpacingMm: number; // المسافة بين أعمدة الواجهة
  purlinSpacingMm: number; // أقصى مسافة بين مدادات السقف
  girtSpacingMm: number; // أقصى مسافة بين مدادات الجدار
  purlinLapMm: number; // تراكب المدادات عند الإطار (لزد)
  eaveOverhangMm: number; // بروز الزنك عند الحافة
  maxSheetMm: number; // أقصى طول لوح (النقل)
  sheetLapMm: number; // تراكب الألواح عند الوصل
  cladSides: boolean; // تكسية الجدران الجانبية
  cladEnds: boolean; // تكسية الواجهات
  roofPurlin: Section;
  girt: Section;
  roofSheet: Sheet;
  wallSheet: Sheet;
  flashing: Flashing;
  plates?: Plates;
};

export type Cut = { lengthMm: number; quantity: number };

export type GeneratedLine =
  | { type: "PURLIN"; group: string; title: string; section: Section; cuts: Cut[] }
  | { type: "CORRUGATED"; group: string; title: string; sheet: Sheet; cuts: Cut[] }
  | { type: "BRAKE"; group: string; title: string; flashing: Flashing; segments: Segment[]; lengthMm: number; quantity: number; runMm: number }
  | { type: "LASER"; group: string; title: string; materialName: string; thicknessMm: number; color: string; part: LaserPart; quantity: number };

export type HangarResult = {
  rise: number;
  rafter: number;
  bays: number[];
  roofPurlinRows: number;
  sideGirtRows: number;
  roofAreaM2: number;
  wallAreaM2: number;
  lines: GeneratedLine[];
  warnings: string[];
};

const up = (n: number, step: number) => Math.ceil(n / step - 1e-9) * step;

/** تجميع أطوال متكررة في قائمة قص */
export function groupCuts(lengths: number[], mult = 1): Cut[] {
  const m = new Map<number, number>();
  for (const l of lengths) m.set(l, (m.get(l) ?? 0) + mult);
  return [...m].map(([lengthMm, quantity]) => ({ lengthMm, quantity })).sort((a, b) => b.lengthMm - a.lengthMm);
}

/** تقسيم طول على عدة قطع مع تراكب إذا تجاوز أقصى طول */
export function splitLength(len: number, max: number, lap: number): number[] {
  if (len <= max) return [len];
  const k = Math.ceil((len - lap) / (max - lap));
  const piece = up((len + (k - 1) * lap) / k, 10);
  return Array(k).fill(piece);
}

/** أطوال الفتحات بين الإطارات */
export function bayLengths(total: number, bay: number): number[] {
  const n = Math.floor(total / bay + 1e-9);
  const rest = Math.round(total - n * bay);
  const out = Array(n).fill(bay) as number[];
  if (rest > 0) out.push(rest);
  return out;
}

function trimProfile(kind: "RIDGE" | "GUTTER" | "BARGE" | "CORNER" | "EAVE" | "BASE", slopeDeg: number): Segment[] {
  switch (kind) {
    case "RIDGE":
      return [
        { length: 20, angle: 90 },
        { length: 200, angle: slopeDeg },
        { length: 200, angle: 360 - slopeDeg },
        { length: 20, angle: 270 },
      ];
    case "GUTTER":
      return [
        { length: 15, angle: 180 },
        { length: 120, angle: 270 },
        { length: 150, angle: 0 },
        { length: 100, angle: 90 },
        { length: 15, angle: 0 },
      ];
    case "BARGE":
      return [
        { length: 15, angle: 0 },
        { length: 150, angle: 90 },
        { length: 150, angle: 180 },
        { length: 15, angle: 270 },
      ];
    case "CORNER":
      return [
        { length: 15, angle: 90 },
        { length: 120, angle: 0 },
        { length: 120, angle: 270 },
        { length: 15, angle: 180 },
      ];
    case "EAVE":
      return [
        { length: 100, angle: 0 },
        { length: 100, angle: 270 },
        { length: 15, angle: 180 },
      ];
    case "BASE":
      return [
        { length: 50, angle: 270 },
        { length: 40, angle: 0 },
        { length: 15, angle: 270 },
      ];
  }
}

export function generateHangar(h: HangarInput): HangarResult {
  const warnings: string[] = [];
  const W = h.spanMm;
  const L = h.lengthMm;
  const H = h.eaveHeightMm;
  const s = h.slopePct / 100;
  const gable = h.roofType === "GABLE";
  const run = gable ? W / 2 : W;
  const rise = Math.round(run * s);
  const rafter = Math.round(Math.hypot(run, rise));
  const slopeDeg = (Math.atan(s) * 180) / Math.PI;
  const slopes = gable ? 2 : 1;
  const bays = bayLengths(L, h.baySpacingMm);
  const lines: GeneratedLine[] = [];

  // ── مدادات السقف ──
  const roofPurlinRows = Math.ceil(rafter / h.purlinSpacingMm - 1e-9) + 1;
  const purlinPieces = bays.map((b, i) => (i < bays.length - 1 ? b + h.purlinLapMm : b));
  lines.push({
    type: "PURLIN",
    group: "السقف",
    title: `مدادات السقف ${h.roofPurlin.shape}`,
    section: h.roofPurlin,
    cuts: groupCuts(purlinPieces, roofPurlinRows * slopes),
  });

  // ── مدادات الجدران ──
  const sideGirtRows = Math.max(1, Math.ceil(H / h.girtSpacingMm - 1e-9));
  if (h.cladSides) {
    const girtPieces = bays.map((b, i) => (i < bays.length - 1 ? b + h.purlinLapMm : b));
    // الجملون: جداران بنفس الارتفاع. الميل الواحد: الجدار العالي يأخذ صفوفاً أكثر
    const highRows = gable ? sideGirtRows : Math.max(1, Math.ceil((H + rise) / h.girtSpacingMm - 1e-9));
    lines.push({
      type: "PURLIN",
      group: "الجدران الجانبية",
      title: `مدادات الجدران الجانبية ${h.girt.shape}`,
      section: h.girt,
      cuts: groupCuts(girtPieces, sideGirtRows + highRows),
    });
  }
  if (h.cladEnds) {
    const endBays = bayLengths(W, h.endBaySpacingMm);
    lines.push({
      type: "PURLIN",
      group: "الواجهات",
      title: `مدادات الواجهات ${h.girt.shape}`,
      section: h.girt,
      cuts: groupCuts(endBays, sideGirtRows * 2),
    });
  }

  // ── زنك السقف ──
  const roofSheetsPerSlope = Math.ceil(L / h.roofSheet.coverWidthMm - 1e-9);
  const roofSheetLen = up(rafter + h.eaveOverhangMm, 10);
  const roofParts = splitLength(roofSheetLen, h.maxSheetMm, h.sheetLapMm);
  if (roofParts.length > 1) warnings.push(`لوح السقف ${roofSheetLen} مم أطول من ${h.maxSheetMm}: قُسّم إلى ${roofParts.length} قطع بتراكب ${h.sheetLapMm} مم`);
  lines.push({ type: "CORRUGATED", group: "السقف", title: "زنك السقف", sheet: h.roofSheet, cuts: groupCuts(roofParts, roofSheetsPerSlope * slopes) });

  // ── زنك الجدران الجانبية ──
  const sideCount = Math.ceil(L / h.wallSheet.coverWidthMm - 1e-9);
  if (h.cladSides) {
    const lens = gable ? [up(H, 50), up(H, 50)] : [up(H, 50), up(H + rise, 50)];
    const all = lens.flatMap((l) => Array(sideCount).fill(0).flatMap(() => splitLength(l, h.maxSheetMm, h.sheetLapMm)));
    lines.push({ type: "CORRUGATED", group: "الجدران الجانبية", title: "زنك الجدران الجانبية", sheet: h.wallSheet, cuts: groupCuts(all) });
  }

  // ── زنك الواجهات: أطوال متدرجة تحت الميل ──
  if (h.cladEnds) {
    const cover = h.wallSheet.coverWidthMm;
    const n = Math.ceil(W / cover - 1e-9);
    const heightAt = (x: number) => H + (gable ? s * (W / 2 - Math.abs(x - W / 2)) : s * x);
    const lens: number[] = [];
    for (let i = 0; i < n; i++) {
      const x1 = i * cover;
      const x2 = Math.min(W, (i + 1) * cover);
      // أعلى نقطة يغطيها اللوح (قد تكون القمة في منتصفه)
      let top = Math.max(heightAt(x1), heightAt(x2));
      if (gable && x1 < W / 2 && x2 > W / 2) top = heightAt(W / 2);
      lens.push(...splitLength(up(top, 50), h.maxSheetMm, h.sheetLapMm));
    }
    lines.push({ type: "CORRUGATED", group: "الواجهات", title: "زنك الواجهات (أطوال متدرجة)", sheet: h.wallSheet, cuts: groupCuts(lens, 2) });
  }

  // ── الفلاشنج ──
  const f = h.flashing;
  const pieces = (runMm: number) => Math.ceil((runMm - f.lapMm) / (f.pieceMm - f.lapMm) - 1e-9);
  const addTrim = (title: string, kind: Parameters<typeof trimProfile>[0], runMm: number) => {
    if (runMm <= 0) return;
    lines.push({ type: "BRAKE", group: "الفلاشنج", title, flashing: f, segments: trimProfile(kind, slopeDeg), lengthMm: f.pieceMm, quantity: pieces(runMm), runMm: Math.round(runMm) });
  };
  if (gable) addTrim("قبعة السقف (الريدج)", "RIDGE", L);
  addTrim("مزراب", "GUTTER", gable ? 2 * L : L);
  if (!gable) addTrim("فلاشنج الحافة العالية", "EAVE", L);
  if (h.cladEnds || h.cladSides) addTrim("رفرف الواجهة (بارج)", "BARGE", rafter * slopes * 2);
  if (h.cladEnds && h.cladSides) addTrim("زاوية الأركان الخارجية", "CORNER", gable ? 4 * H : 2 * H + 2 * (H + rise));
  if (h.cladEnds || h.cladSides) addTrim("فلاشنج القاعدة", "BASE", (h.cladSides ? 2 * L : 0) + (h.cladEnds ? 2 * W : 0));

  // ── ألواح الليزر: قواعد الأعمدة وألواح تثبيت المدادات (كليت) ──
  const pl = h.plates;
  if (pl?.enabled) {
    const frames = bays.length + 1;
    const endPosts = h.cladEnds ? Math.max(0, bayLengths(W, h.endBaySpacingMm).length - 1) * 2 : 0;
    const columns = frames * 2 + endPosts;
    const mk = (title: string, part: LaserPart, quantity: number, t: number) =>
      quantity > 0 && lines.push({ type: "LASER", group: "ألواح الليزر", title, materialName: pl.materialName, thicknessMm: t, color: pl.color, part, quantity });
    mk(
      `قواعد الأعمدة ${pl.baseWMm}×${pl.baseLMm}×${pl.baseTMm}`,
      { shape: "RECT", widthMm: pl.baseWMm, lengthMm: pl.baseLMm, holes: pl.baseHoles, holeDiaMm: pl.baseHoleDiaMm },
      columns,
      pl.baseTMm,
    );
    // كل صف مدادات يحتاج كليت على كل إطار
    const roofCleats = roofPurlinRows * slopes * frames;
    mk(
      `كليت مدادات السقف ${pl.cleatWMm}×${h.roofPurlin.web}`,
      { shape: "RECT", widthMm: pl.cleatWMm, lengthMm: h.roofPurlin.web, holes: 2, holeDiaMm: pl.cleatHoleDiaMm },
      roofCleats,
      pl.cleatTMm,
    );
    const highRows = gable ? sideGirtRows : Math.max(1, Math.ceil((H + rise) / h.girtSpacingMm - 1e-9));
    const wallCleats = (h.cladSides ? (sideGirtRows + highRows) * frames : 0) + (h.cladEnds ? sideGirtRows * (endPosts + 4) : 0);
    mk(
      `كليت مدادات الجدران ${pl.cleatWMm}×${h.girt.web}`,
      { shape: "RECT", widthMm: pl.cleatWMm, lengthMm: h.girt.web, holes: 2, holeDiaMm: pl.cleatHoleDiaMm },
      wallCleats,
      pl.cleatTMm,
    );
  }

  if (h.purlinSpacingMm > 1800) warnings.push("مسافة المدادات أكبر من 1.8 م: تأكد من تحمّل الزنك والأحمال");
  if (h.baySpacingMm > 7500 && h.roofPurlin.web < 250) warnings.push("مسافة الإطارات كبيرة على مقاس المداد المختار");

  const roofAreaM2 = Math.round(((rafter + h.eaveOverhangMm) * L * slopes) / 1e4) / 100;
  const wallAreaM2 =
    Math.round(((h.cladSides ? (gable ? 2 * H : 2 * H + rise) * L : 0) + (h.cladEnds ? 2 * (H * W + (gable ? (W * rise) / 2 : (W * rise) / 2)) : 0)) / 1e4) / 100;

  return { rise, rafter, bays, roofPurlinRows, sideGirtRows, roofAreaM2, wallAreaM2, lines, warnings };
}

export const DEFAULT_HANGAR: Omit<HangarInput, "roofSheet" | "wallSheet"> & { roofSheet: Omit<Sheet, "coverWidthMm">; wallSheet: Omit<Sheet, "coverWidthMm"> } = {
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
  roofPurlin: { shape: "Z", web: 200, flange: 70, lip: 20, thicknessMm: 2, materialName: "", color: "" },
  girt: { shape: "C", web: 150, flange: 60, lip: 20, thicknessMm: 1.5, materialName: "", color: "" },
  roofSheet: { profileCode: "", thicknessMm: 0.5, materialName: "", color: "" },
  wallSheet: { profileCode: "", thicknessMm: 0.4, materialName: "", color: "" },
  flashing: { thicknessMm: 0.5, materialName: "", color: "", pieceMm: 3000, lapMm: 100 },
  plates: {
    enabled: true,
    materialName: "",
    color: "",
    baseWMm: 300,
    baseLMm: 400,
    baseTMm: 16,
    baseHoles: 4,
    baseHoleDiaMm: 24,
    cleatWMm: 100,
    cleatTMm: 6,
    cleatHoleDiaMm: 14,
  },
};
