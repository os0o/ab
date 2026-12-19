export type MachineKindKey = "SLITTER" | "BRAKE_3M" | "BRAKE_6M" | "PURLIN_CZ" | "CORRUGATED" | "LASER";

export const MACHINE_LABELS: Record<MachineKindKey, string> = {
  SLITTER: "التشريح",
  BRAKE_3M: "الطعاجة 3 متر",
  BRAKE_6M: "الطعاجة 6 متر",
  PURLIN_CZ: "المسحوب سي وزد",
  CORRUGATED: "الزنك المضلع",
  LASER: "الليزر",
};

export type BrakeChoice = { ok: true; kind: MachineKindKey } | { ok: false; error: string };

/** اختيار الطعاجة حسب طول القطعة */
export function chooseBrake(lengthMm: number): BrakeChoice {
  if (!(lengthMm > 0)) return { ok: false, error: "طول القطعة غير صحيح" };
  if (lengthMm <= 3000) return { ok: true, kind: "BRAKE_3M" };
  if (lengthMm <= 6000) return { ok: true, kind: "BRAKE_6M" };
  return { ok: false, error: "الطول أكبر من 6 متر: قسّم القطعة إلى قطعتين أو أكثر" };
}
