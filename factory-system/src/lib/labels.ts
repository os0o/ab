export const ORDER_STATUS_LABELS: Record<string, string> = {
  DRAFT: "مسودة",
  APPROVED: "معتمد",
  IN_PRODUCTION: "قيد التنفيذ",
  COMPLETED: "مكتمل",
  DELIVERED: "مُسلَّم",
  CANCELLED: "ملغي",
};

export const ORDER_STATUS_COLORS: Record<string, string> = {
  DRAFT: "bg-slate-100 text-slate-700",
  APPROVED: "bg-blue-100 text-blue-800",
  IN_PRODUCTION: "bg-amber-100 text-amber-800",
  COMPLETED: "bg-green-100 text-green-800",
  DELIVERED: "bg-emerald-200 text-emerald-900",
  CANCELLED: "bg-red-100 text-red-700",
};

export const WO_STATUS_LABELS: Record<string, string> = { PENDING: "بانتظار", IN_PROGRESS: "جاري", DONE: "منتهي" };

export const MACHINE_STATUS_LABELS: Record<string, string> = {
  RUNNING: "تعمل",
  IDLE: "متوقفة",
  BREAKDOWN: "عطل",
  MAINTENANCE: "صيانة",
};
export const MACHINE_STATUS_COLORS: Record<string, string> = {
  RUNNING: "bg-green-500",
  IDLE: "bg-slate-400",
  BREAKDOWN: "bg-red-500",
  MAINTENANCE: "bg-amber-500",
};

export const LINE_TYPE_LABELS: Record<string, string> = {
  BRAKE: "طعاجة",
  PURLIN: "مسحوب سي/زد",
  CORRUGATED: "زنك مضلع",
  SLITTING: "تشريح",
  LASER: "ليزر",
};

export const PRIORITY_LABELS: Record<number, string> = { 1: "عاجل", 2: "عادي", 3: "منخفض" };

export const COIL_STATUS_LABELS: Record<string, string> = { AVAILABLE: "متاحة", RESERVED: "محجوزة جزئياً", CONSUMED: "مستهلكة" };
export const MOVEMENT_LABELS: Record<string, string> = {
  RECEIPT: "استلام",
  RESERVE: "حجز",
  RELEASE: "فك حجز",
  ISSUE: "صرف",
  ADJUST: "تسوية جرد",
};

export function fmt(n: number, d = 1) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: d }).format(n);
}

export const PURCHASE_STATUS_LABELS: Record<string, string> = {
  DRAFT: "مسودة",
  SENT: "مرسل للمورد",
  PARTIAL: "استلام جزئي",
  RECEIVED: "مستلم بالكامل",
  CANCELLED: "ملغي",
};
