// تحويل بند الأوردر كما يدخله المستخدم إلى بند محسوب (عرض الفرد، الوزن، الماكينة)
import {
  bendAngles,
  BendSettings,
  ColoredSide,
  chooseBrake,
  corrugatedTotals,
  CorrugatedProfileDef,
  DEFAULT_BEND,
  developedWidth,
  LaserPart,
  laserGrossKg,
  laserMinutes,
  laserPart,
  MachineKindKey,
  purlinLabel,
  PurlinParams,
  purlinSegments,
  Segment,
  weightKg,
} from "./calc";

type Common = { materialName: string; thicknessMm: number; color: string; lengthMm: number; quantity: number; title?: string };

export type LineInput =
  | (Common & { type: "BRAKE"; segments: Segment[]; coloredSide: ColoredSide })
  | (Common & { type: "PURLIN"; purlin: PurlinParams })
  | (Common & { type: "CORRUGATED"; profileCode: string })
  | (Common & { type: "SLITTING"; stripWidthMm: number })
  | (Common & { type: "LASER"; laser: LaserPart });

export type ComputedLine = {
  type: LineInput["type"];
  title: string;
  materialName: string;
  thicknessMm: number;
  color: string;
  lengthMm: number;
  quantity: number;
  data: Record<string, unknown>;
  stripWidthMm: number;
  weightKg: number;
  bends: number;
  machineKind: MachineKindKey;
  /** للزنك: المساحة المغطاة م² */
  coveredM2?: number;
  /** لليزر: الاستهلاك النظري من اللوح كجم (مع مسافات القص) */
  grossKg?: number;
};

export type ComputeContext = {
  bend?: BendSettings;
  corrugatedProfiles: CorrugatedProfileDef[];
  densityFor?: (material: string) => number;
};

export type ComputeResult = { ok: true; line: ComputedLine } | { ok: false; error: string };

export function computeLine(input: LineInput, ctx: ComputeContext): ComputeResult {
  const bend = ctx.bend ?? DEFAULT_BEND;
  const density = ctx.densityFor?.(input.materialName) ?? 7850;
  const t = Number(input.thicknessMm);
  // الدائرة طولها = قطرها
  if (input.type === "LASER" && input.laser.shape === "CIRCLE") input = { ...input, lengthMm: input.laser.widthMm };
  const L = Math.round(Number(input.lengthMm));
  const q = Math.round(Number(input.quantity));
  if (!(t > 0)) return { ok: false, error: "السماكة مطلوبة" };
  if (!(L > 0)) return { ok: false, error: "الطول مطلوب" };
  if (!(q > 0)) return { ok: false, error: "العدد مطلوب" };
  const base = { materialName: input.materialName, thicknessMm: t, color: input.color, lengthMm: L, quantity: q };

  switch (input.type) {
    case "BRAKE": {
      const segs = input.segments.filter((s) => s.length > 0);
      if (segs.length === 0) return { ok: false, error: "ارسم القطاع أولاً" };
      const m = chooseBrake(L);
      if (!m.ok) return { ok: false, error: m.error };
      const w = developedWidth(segs, t, bend);
      return {
        ok: true,
        line: {
          ...base,
          type: "BRAKE",
          title: input.title?.trim() || "قطعة طعاجة",
          data: { segments: segs, coloredSide: input.coloredSide },
          stripWidthMm: w,
          weightKg: weightKg(w, L, t, q, density),
          bends: bendAngles(segs).length,
          machineKind: m.kind,
        },
      };
    }
    case "PURLIN": {
      const p = input.purlin;
      if (!(p.web > 0 && p.flange > 0 && p.lip >= 0)) return { ok: false, error: "مقاس المسحوب غير مكتمل" };
      const segs = purlinSegments(p);
      const w = developedWidth(segs, t, bend);
      return {
        ok: true,
        line: {
          ...base,
          type: "PURLIN",
          title: input.title?.trim() || purlinLabel(p, t),
          data: { purlin: p, segments: segs },
          stripWidthMm: w,
          weightKg: weightKg(w, L, t, q, density),
          bends: bendAngles(segs).length,
          machineKind: "PURLIN_CZ",
        },
      };
    }
    case "CORRUGATED": {
      const prof = ctx.corrugatedProfiles.find((p) => p.code === input.profileCode);
      if (!prof) return { ok: false, error: "اختر نوع التضليع" };
      const tot = corrugatedTotals(prof, L, q, t, density);
      return {
        ok: true,
        line: {
          ...base,
          type: "CORRUGATED",
          title: input.title?.trim() || `زنك ${prof.name}`,
          data: { profileCode: prof.code, coverWidthMm: prof.coverWidthMm, coveredM2: tot.coveredM2 },
          stripWidthMm: prof.coilWidthMm,
          weightKg: tot.weightKg,
          bends: 0,
          machineKind: "CORRUGATED",
          coveredM2: tot.coveredM2,
        },
      };
    }
    case "LASER": {
      const part = { ...input.laser, lengthMm: L };
      const r = laserPart(part);
      if (!r.ok) return { ok: false, error: r.error };
      const c = r.calc;
      const net = (c.netAreaMm2 * q * t * density) / 1e9;
      const gross = laserGrossKg(c, q, t, density, 10, part.shape);
      const minutes = laserMinutes(c, t);
      const name = part.shape === "CIRCLE" ? `فلنجة Ø${part.widthMm}` : part.shape === "GUSSET" ? `كوع ${part.widthMm}×${L}` : `لوح ${part.widthMm}×${L}`;
      const holes = part.holes > 0 ? ` · ${part.holes} ثقوب Ø${part.holeDiaMm}` : "";
      return {
        ok: true,
        line: {
          ...base,
          type: "LASER",
          title: input.title?.trim() || `${name} سماكة ${t}${holes}`,
          data: {
            laser: part,
            netAreaMm2: Math.round(c.netAreaMm2),
            cutLengthMm: Math.round(c.cutLengthMm),
            pierces: c.pierces,
            minutesPerPart: Math.round(minutes * 100) / 100,
            grossKg: Math.round(gross * 100) / 100,
          },
          stripWidthMm: Math.min(c.boxW, c.boxL),
          weightKg: net,
          bends: 0,
          machineKind: "LASER",
          grossKg: gross,
        },
      };
    }
    case "SLITTING": {
      const w = Number(input.stripWidthMm);
      if (!(w > 0)) return { ok: false, error: "عرض الشريحة مطلوب" };
      return {
        ok: true,
        line: {
          ...base,
          type: "SLITTING",
          title: input.title?.trim() || `شريحة ${w} مم`,
          data: {},
          stripWidthMm: w,
          weightKg: weightKg(w, L, t, q, density),
          bends: 0,
          machineKind: "SLITTER",
        },
      };
    }
  }
}

export function materialKey(l: { materialName: string; thicknessMm: number; color: string }) {
  return `${l.materialName}|${l.thicknessMm}|${l.color}`;
}

/** هل يحتاج البند شريحة من التشريح؟ (الزنك يأخذ عرض اللفة كاملاً) */
export function needsSlitting(type: LineInput["type"]) {
  return type === "BRAKE" || type === "PURLIN" || type === "SLITTING";
}
