// حسابات ماكينة الليزر: المساحة، طول القص، عدد الثقوب، الوقت، وترتيب القطع على اللوح

export type LaserShape = "RECT" | "CIRCLE" | "GUSSET";

export type LaserPart = {
  shape: LaserShape;
  /** RECT: العرض · CIRCLE: القطر الخارجي · GUSSET: الضلع الأفقي */
  widthMm: number;
  /** RECT: الطول · CIRCLE: يُتجاهل (يساوي القطر) · GUSSET: الضلع الرأسي */
  lengthMm: number;
  /** عدد الثقوب في القطعة */
  holes: number;
  /** قطر الثقب مم */
  holeDiaMm: number;
  /** فقط للدائرة: قطر الفتحة الوسطى (حلقة) */
  innerDiaMm?: number;
  /** فقط للكوع (GUSSET): قص الزاوية القائمة لمرور اللحام مم */
  snipMm?: number;
};

export type LaserCalc = {
  netAreaMm2: number;
  /** مساحة المستطيل المحيط بالقطعة */
  boxW: number;
  boxL: number;
  /** طول القص للقطعة الواحدة مم */
  cutLengthMm: number;
  /** عدد مرات الثقب (بداية كل قص) للقطعة */
  pierces: number;
};

export type LaserCheck = { ok: true; calc: LaserCalc } | { ok: false; error: string };

const PI = Math.PI;

export function laserPart(p: LaserPart): LaserCheck {
  const W = Number(p.widthMm);
  const L = Number(p.lengthMm);
  const n = Math.max(0, Math.round(Number(p.holes) || 0));
  const d = Number(p.holeDiaMm) || 0;
  if (n > 0 && !(d > 0)) return { ok: false, error: "اكتب قطر الثقوب" };
  const holesArea = n * PI * (d / 2) ** 2;
  const holesCut = n * PI * d;

  if (p.shape === "CIRCLE") {
    if (!(W > 0)) return { ok: false, error: "قطر الدائرة مطلوب" };
    const inner = Number(p.innerDiaMm) || 0;
    if (inner >= W) return { ok: false, error: "الفتحة الوسطى أكبر من القطر" };
    const net = PI * (W / 2) ** 2 - PI * (inner / 2) ** 2 - holesArea;
    if (net <= 0) return { ok: false, error: "الثقوب أكبر من القطعة" };
    return {
      ok: true,
      calc: { netAreaMm2: net, boxW: W, boxL: W, cutLengthMm: PI * W + PI * inner + holesCut, pierces: 1 + n + (inner > 0 ? 1 : 0) },
    };
  }

  if (!(W > 0) || !(L > 0)) return { ok: false, error: "أبعاد القطعة مطلوبة" };

  if (p.shape === "GUSSET") {
    const s = Math.max(0, Number(p.snipMm) || 0);
    if (s >= Math.min(W, L)) return { ok: false, error: "قص الزاوية أكبر من الكوع" };
    const net = (W * L) / 2 - (s * s) / 2 - holesArea;
    if (net <= 0) return { ok: false, error: "الثقوب أكبر من القطعة" };
    // الوتر + الضلعان ناقص القص + وتر القص
    const cut = Math.hypot(W, L) + (W - s) + (L - s) + s * Math.SQRT2 + holesCut;
    return { ok: true, calc: { netAreaMm2: net, boxW: W, boxL: L, cutLengthMm: cut, pierces: 1 + n } };
  }

  const net = W * L - holesArea;
  if (net <= 0) return { ok: false, error: "الثقوب أكبر من القطعة" };
  return { ok: true, calc: { netAreaMm2: net, boxW: W, boxL: L, cutLengthMm: 2 * (W + L) + holesCut, pierces: 1 + n } };
}

/** سرعة القص التقريبية لحديد أسود على ليزر فايبر 3 كيلوواط (مم/دقيقة) */
const SPEED: [number, number][] = [
  [1, 25000],
  [2, 10000],
  [3, 5500],
  [4, 4000],
  [5, 3200],
  [6, 2700],
  [8, 1900],
  [10, 1400],
  [12, 1100],
  [16, 800],
  [20, 600],
  [25, 400],
];

export function cutSpeed(thicknessMm: number) {
  const t = Math.max(SPEED[0][0], Math.min(SPEED[SPEED.length - 1][0], thicknessMm));
  for (let i = 1; i < SPEED.length; i++) {
    const [t1, v1] = SPEED[i - 1];
    const [t2, v2] = SPEED[i];
    if (t <= t2) return v1 + ((t - t1) / (t2 - t1)) * (v2 - v1);
  }
  return SPEED[SPEED.length - 1][1];
}

/** زمن القطعة الواحدة بالدقائق: القص + الثقب */
export function laserMinutes(c: LaserCalc, thicknessMm: number) {
  const pierceSec = 0.5 + 0.15 * thicknessMm;
  return c.cutLengthMm / cutSpeed(thicknessMm) + (c.pierces * pierceSec) / 60;
}

export type NestResult = {
  perPlate: number;
  plates: number;
  /** نسبة استغلال اللوح الممتلئ % (مساحة القطع الصافية ÷ مساحة اللوح) */
  utilizationPct: number;
  rotated: boolean;
};

/**
 * ترتيب شبكي للقطع على اللوح (تقدير سريع وواقعي).
 * gap: المسافة بين القطع وحافة اللوح.
 * الكوع يُرتَّب أزواجاً متقابلة (كل اثنين في مستطيل واحد).
 */
export function nestOnPlate(c: LaserCalc, qty: number, plateW: number, plateL: number, gap = 10, shape: LaserShape = "RECT"): NestResult | null {
  if (!(plateW > 0 && plateL > 0) || qty <= 0) return null;
  const pair = shape === "GUSSET" ? 2 : 1;
  const fit = (w: number, l: number) => Math.floor((plateW - gap) / (w + gap)) * Math.floor((plateL - gap) / (l + gap)) * pair;
  const bw = shape === "GUSSET" ? c.boxW + gap : c.boxW;
  const a = fit(bw, c.boxL);
  const b = fit(c.boxL, bw);
  const perPlate = Math.max(a, b);
  if (perPlate <= 0) return null;
  const plates = Math.ceil(qty / perPlate);
  return {
    perPlate,
    plates,
    utilizationPct: Math.round(((c.netAreaMm2 * perPlate) / (plateW * plateL)) * 1000) / 10,
    rotated: b > a,
  };
}

/**
 * الاستهلاك النظري للمادة (كجم): مساحة المستطيل المحيط مع مسافة القص لكل قطعة.
 * هذا ما يُقارن به وزن الميزان في التقرير اليومي.
 */
export function laserGrossKg(c: LaserCalc, qty: number, thicknessMm: number, density: number, gap = 10, shape: LaserShape = "RECT") {
  const area = shape === "GUSSET" ? ((c.boxW + gap) * (c.boxL + gap)) / 2 : (c.boxW + gap) * (c.boxL + gap);
  return (area * qty * thicknessMm * density) / 1e9;
}

export const LASER_SHAPE_LABELS: Record<LaserShape, string> = {
  RECT: "لوح مستطيل (قاعدة / وصلة)",
  CIRCLE: "دائرة / حلقة (فلنجة)",
  GUSSET: "كوع تقوية (مثلث)",
};
