// التحميل والتسليم: علامات التركيب، ترتيب التحميل، توزيع البنود على الشاحنات، وتقسيم الربطات.
// كل الدوال هنا نقية (بدون قاعدة بيانات) حتى تُختبر وتُستخدم في المتصفح.

export type ShipLineType = "BRAKE" | "PURLIN" | "CORRUGATED" | "SLITTING" | "LASER";

export type TruckType = { code: string; name: string; bedMm: number; capacityKg: number; /** أجرة المشوار (للتكلفة) */ tripCost: number };

/** أنواع الشاحنات الشائعة. طول الصندوق والحمولة تُعدّل من الإعدادات. */
export const DEFAULT_TRUCKS: TruckType[] = [
  { code: "TRAILER", name: "تريلا سطحة", bedMm: 12500, capacityKg: 25000, tripCost: 1500 },
  { code: "LORRY", name: "لوري", bedMm: 8000, capacityKg: 10000, tripCost: 800 },
  { code: "DYNA", name: "دينا", bedMm: 5000, capacityKg: 4000, tripCost: 400 },
];

/** البروز المسموح خلف الصندوق (مع علم أحمر) */
export const OVERHANG_MM = 1000;

/** صيغة الإعدادات: "الاسم:طول الصندوق مم:الحمولة كجم:أجرة المشوار" مفصولة بفاصلة منقوطة (الأجرة اختيارية) */
export function parseTrucks(value: string | null | undefined): TruckType[] {
  if (!value?.trim()) return DEFAULT_TRUCKS;
  const out: TruckType[] = [];
  value.split(/[;\n]/).forEach((part, i) => {
    const [name, bed, cap, trip] = part.split(":").map((s) => s.trim());
    const bedMm = Number(bed);
    const capacityKg = Number(cap);
    if (name && bedMm > 0 && capacityKg > 0) out.push({ code: `T${i + 1}`, name, bedMm, capacityKg, tripCost: Number(trip) > 0 ? Number(trip) : 0 });
  });
  return out.length ? out : DEFAULT_TRUCKS;
}

export function formatTrucks(list: TruckType[]) {
  return list.map((t) => `${t.name}:${t.bedMm}:${t.capacityKg}:${t.tripCost}`).join("; ");
}

/**
 * بادئة علامة التركيب من نوع البند وعنوانه (مثل رسومات الورشة):
 * BP قاعدة عمود، CL كليت، RP مداد سقف، SG مداد جدار جانبي، EG مداد واجهة،
 * RS زنك سقف، WS زنك جدار، ES زنك واجهة، FL فلاشنج، PL قطعة ليزر، P مسحوب، S زنك، T شريحة.
 */
export function markPrefix(type: ShipLineType, title: string): string {
  const t = title || "";
  if (type === "LASER") {
    if (t.includes("قاعد") || t.includes("قواعد")) return "BP";
    if (t.includes("كليت")) return "CL";
    return "PL";
  }
  if (type === "PURLIN") {
    if (t.includes("سقف")) return "RP";
    if (t.includes("واجه")) return "EG";
    if (t.includes("جدار") || t.includes("جدران")) return "SG";
    return "P";
  }
  if (type === "CORRUGATED") {
    if (t.includes("سقف")) return "RS";
    if (t.includes("واجه")) return "ES";
    if (t.includes("جدار") || t.includes("جدران")) return "WS";
    return "S";
  }
  if (type === "BRAKE") return "FL";
  return "T";
}

/** يرقّم البنود داخل الأوردر: RP-1، RP-2، FL-1 ... حسب ترتيبها */
export function assignMarks(lines: { type: ShipLineType; title: string }[]): string[] {
  const counter = new Map<string, number>();
  return lines.map((l) => {
    const p = markPrefix(l.type, l.title);
    const n = (counter.get(p) ?? 0) + 1;
    counter.set(p, n);
    return `${p}-${n}`;
  });
}

/**
 * ترتيب التحميل حسب تسلسل التركيب في الموقع: ما يُركّب أولاً يُشحن أولاً.
 * القواعد والكليتات مع الهيكل، ثم المدادات، ثم الزنك، ثم الفلاشنج للتشطيب.
 */
export function loadSequence(type: ShipLineType, title: string): number {
  const p = markPrefix(type, title);
  const order: Record<string, number> = { BP: 1, CL: 2, PL: 3, RP: 4, SG: 5, EG: 6, P: 6, RS: 7, WS: 8, ES: 9, S: 9, FL: 10, T: 11 };
  return order[p] ?? 12;
}

export type LoadItem = { lineId: number; mark: string; title: string; lengthMm: number; unitKg: number; qty: number; seq: number };
export type TruckLoad = { items: { lineId: number; qty: number; kg: number }[]; kg: number };

/**
 * توزيع الكميات الجاهزة على شاحنات من نفس النوع بترتيب التركيب، بدون تجاوز الحمولة.
 * البند الواحد ينقسم على أكثر من شاحنة إذا لزم. القطعة الأثقل من حمولة الشاحنة تُعاد في oversize.
 */
export function planTrucks(items: LoadItem[], capacityKg: number): { trucks: TruckLoad[]; oversize: number[] } {
  const trucks: TruckLoad[] = [];
  const oversize: number[] = [];
  let cur: TruckLoad = { items: [], kg: 0 };
  const sorted = [...items].filter((i) => i.qty > 0).sort((a, b) => a.seq - b.seq || a.lineId - b.lineId);
  for (const it of sorted) {
    if (it.unitKg > capacityKg) {
      oversize.push(it.lineId);
      continue;
    }
    let left = it.qty;
    while (left > 0) {
      const fit = it.unitKg > 0 ? Math.floor((capacityKg - cur.kg + 1e-6) / it.unitKg) : left;
      if (fit <= 0) {
        trucks.push(cur);
        cur = { items: [], kg: 0 };
        continue;
      }
      const q = Math.min(fit, left);
      const kg = round2(q * it.unitKg);
      cur.items.push({ lineId: it.lineId, qty: q, kg });
      cur.kg = round2(cur.kg + kg);
      left -= q;
    }
  }
  if (cur.items.length) trucks.push(cur);
  return { trucks, oversize };
}

/** هل القطعة أطول من صندوق الشاحنة؟ "ok" ضمن الصندوق، "overhang" بروز مسموح بعلم أحمر، "too-long" لا تصلح */
export function lengthFit(lengthMm: number, bedMm: number): "ok" | "overhang" | "too-long" {
  if (lengthMm <= bedMm) return "ok";
  if (lengthMm <= bedMm + OVERHANG_MM) return "overhang";
  return "too-long";
}

/**
 * تقسيم البند إلى ربطات للتخزين والرافعة: الربطة لا تتجاوز maxBundleKg
 * ولا تتجاوز العدد الأقصى لكل نوع (المسحوب 25، الزنك والفلاشنج 50، الليزر 100).
 */
export function bundleSizes(type: ShipLineType, unitKg: number, qty: number, maxBundleKg = 2000): number[] {
  if (qty <= 0) return [];
  const maxCount: Record<ShipLineType, number> = { PURLIN: 25, CORRUGATED: 50, BRAKE: 50, LASER: 100, SLITTING: 10 };
  const byKg = unitKg > 0 ? Math.max(1, Math.floor(maxBundleKg / unitKg)) : qty;
  const per = Math.max(1, Math.min(maxCount[type] ?? 50, byKg));
  const n = Math.ceil(qty / per);
  // توزيع متساوٍ تقريباً بدل ربطة أخيرة صغيرة
  const base = Math.floor(qty / n);
  const extra = qty % n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}
