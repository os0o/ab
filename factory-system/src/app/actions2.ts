"use server";
// إجراءات المراحل التالية: الصيانة، قطع الغيار، المشتريات، الجودة، الأسعار
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/settings";
import { setMachineStatus } from "@/lib/machineStatus";

type R = { ok: true } | { ok: false; error: string };
type S = { error?: string; ok?: boolean };
const MAINT = ["TECHNICIAN", "PRODUCTION_MANAGER"] as const;

// ───────── الصيانة ─────────

export async function createMaintenanceAction(_: S, f: FormData): Promise<S> {
  const user = await requireUser([...MAINT, "OPERATOR"]);
  const machineId = Number(f.get("machineId"));
  const description = String(f.get("description") ?? "").trim();
  const kind = f.get("kind") === "PREVENTIVE" ? "PREVENTIVE" : "BREAKDOWN";
  if (!machineId || !description) return { error: "اختر الماكينة واكتب الوصف" };
  await prisma.$transaction(async (tx) => {
    await tx.maintenanceRequest.create({ data: { machineId, description, kind, reportedById: user.id } });
    if (kind === "BREAKDOWN") await setMachineStatus(tx, machineId, "BREAKDOWN", description);
  });
  await audit(user.id, "create", "maintenance");
  revalidatePath("/maintenance");
  return { ok: true };
}

export async function startMaintenanceAction(id: number): Promise<R> {
  const user = await requireUser([...MAINT]);
  const r = await prisma.maintenanceRequest.findUnique({ where: { id } });
  if (!r || r.status !== "OPEN") return { ok: false, error: "الطلب غير متاح" };
  await prisma.$transaction(async (tx) => {
    await tx.maintenanceRequest.update({ where: { id }, data: { status: "IN_PROGRESS", startedAt: new Date(), technicianId: user.id } });
    const m = await tx.machine.findUnique({ where: { id: r.machineId } });
    if (m?.status !== "BREAKDOWN") await setMachineStatus(tx, r.machineId, "MAINTENANCE", r.description);
  });
  revalidatePath("/maintenance");
  return { ok: true };
}

export async function closeMaintenanceAction(_: S, f: FormData): Promise<S> {
  const user = await requireUser([...MAINT]);
  const id = Number(f.get("id"));
  const cause = String(f.get("cause") ?? "").trim();
  const actionTaken = String(f.get("actionTaken") ?? "").trim();
  const partId = Number(f.get("partId")) || null;
  const partQty = Number(f.get("partQty")) || 0;
  const r = await prisma.maintenanceRequest.findUnique({ where: { id }, include: { plan: true } });
  if (!r || r.status === "DONE") return { error: "الطلب غير متاح" };
  if (!actionTaken) return { error: "اكتب الإجراء الذي تم" };
  if (partId && partQty > 0) {
    const p = await prisma.sparePart.findUnique({ where: { id: partId } });
    if (!p || p.qty < partQty) return { error: "الكمية غير متوفرة من قطعة الغيار" };
  }
  await prisma.$transaction(async (tx) => {
    const now = new Date();
    await tx.maintenanceRequest.update({
      where: { id },
      data: { status: "DONE", closedAt: now, cause: cause || null, actionTaken, technicianId: r.technicianId ?? user.id, startedAt: r.startedAt ?? now },
    });
    if (partId && partQty > 0) {
      await tx.maintenancePart.create({ data: { requestId: id, partId, qty: partQty } });
      await tx.sparePart.update({ where: { id: partId }, data: { qty: { decrement: partQty } } });
    }
    if (r.plan) {
      const next = new Date(now);
      next.setDate(next.getDate() + r.plan.everyDays);
      await tx.maintenancePlan.update({ where: { id: r.plan.id }, data: { lastDone: now, nextDue: next } });
    }
    const otherOpen = await tx.maintenanceRequest.count({ where: { machineId: r.machineId, status: { not: "DONE" }, id: { not: id } } });
    if (!otherOpen) await setMachineStatus(tx, r.machineId, "IDLE");
  });
  await audit(user.id, "close", "maintenance", id);
  revalidatePath("/maintenance");
  return { ok: true };
}

export async function createPlanAction(_: S, f: FormData): Promise<S> {
  await requireUser([...MAINT]);
  const machineId = Number(f.get("machineId"));
  const title = String(f.get("title") ?? "").trim();
  const everyDays = Number(f.get("everyDays"));
  const first = String(f.get("nextDue") ?? "");
  if (!machineId || !title || !(everyDays > 0)) return { error: "أكمل البيانات" };
  const nextDue = first ? new Date(first) : new Date(Date.now() + everyDays * 86400000);
  await prisma.maintenancePlan.create({ data: { machineId, title, everyDays, nextDue } });
  revalidatePath("/maintenance");
  return { ok: true };
}

/** فتح طلب صيانة وقائية من خطة مستحقة */
export async function triggerPlanAction(planId: number): Promise<R> {
  const user = await requireUser([...MAINT]);
  const plan = await prisma.maintenancePlan.findUnique({ where: { id: planId } });
  if (!plan) return { ok: false, error: "غير موجود" };
  const open = await prisma.maintenanceRequest.count({ where: { planId, status: { not: "DONE" } } });
  if (open) return { ok: false, error: "يوجد طلب مفتوح لهذه الخطة" };
  await prisma.maintenanceRequest.create({ data: { machineId: plan.machineId, kind: "PREVENTIVE", description: plan.title, planId, reportedById: user.id } });
  revalidatePath("/maintenance");
  return { ok: true };
}

export async function savePartAction(_: S, f: FormData): Promise<S> {
  await requireUser([...MAINT, "STOREKEEPER"]);
  const code = String(f.get("code") ?? "").trim();
  const name = String(f.get("name") ?? "").trim();
  const qty = Number(f.get("qty"));
  const minQty = Number(f.get("minQty")) || 0;
  const unit = String(f.get("unit") ?? "").trim() || "قطعة";
  if (!code || !name || !(qty >= 0)) return { error: "أكمل البيانات" };
  await prisma.sparePart.upsert({ where: { code }, create: { code, name, qty, minQty, unit }, update: { name, qty, minQty, unit } });
  revalidatePath("/maintenance");
  return { ok: true };
}

// ───────── الجودة ─────────

export async function addScrapReasonAction(_: S, f: FormData): Promise<S> {
  await requireUser(["QUALITY", "PRODUCTION_MANAGER"]);
  const name = String(f.get("name") ?? "").trim();
  if (!name) return { error: "اكتب السبب" };
  if (await prisma.scrapReason.findUnique({ where: { name } })) return { error: "السبب موجود" };
  await prisma.scrapReason.create({ data: { name } });
  revalidatePath("/quality");
  return { ok: true };
}

// ───────── المشتريات ─────────

export async function saveSupplierAction(_: S, f: FormData): Promise<S> {
  await requireUser(["PURCHASING", "PRODUCTION_MANAGER"]);
  const name = String(f.get("name") ?? "").trim();
  const phone = String(f.get("phone") ?? "").trim() || null;
  if (!name) return { error: "اسم المورد مطلوب" };
  await prisma.supplier.upsert({ where: { name }, create: { name, phone }, update: { phone } });
  revalidatePath("/purchasing");
  return { ok: true };
}

export type PurchaseLineInput = { materialId: number; thicknessMm: number; color: string; widthMm: number; kg: number; pricePerKg: number };

export async function createPurchaseAction(supplierId: number, expectedAt: string, notes: string, lines: PurchaseLineInput[]): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  const user = await requireUser(["PURCHASING", "PRODUCTION_MANAGER"]);
  const valid = lines.filter((l) => l.materialId && l.thicknessMm > 0 && l.color.trim() && l.widthMm > 0 && l.kg > 0);
  if (!supplierId) return { ok: false, error: "اختر المورد" };
  if (!valid.length) return { ok: false, error: "أضف سطراً واحداً مكتملاً على الأقل" };
  const year = new Date().getFullYear();
  const count = await prisma.purchaseOrder.count({ where: { number: { startsWith: `PO-${year}-` } } });
  const po = await prisma.purchaseOrder.create({
    data: {
      number: `PO-${year}-${String(count + 1).padStart(4, "0")}`,
      supplierId,
      expectedAt: expectedAt ? new Date(expectedAt) : null,
      notes: notes || null,
      lines: { create: valid.map((l) => ({ ...l, color: l.color.trim() })) },
    },
  });
  await audit(user.id, "create", "purchase", po.id);
  revalidatePath("/purchasing");
  return { ok: true, id: po.id };
}

export async function setPurchaseStatusAction(id: number, status: "SENT" | "CANCELLED"): Promise<R> {
  await requireUser(["PURCHASING", "PRODUCTION_MANAGER"]);
  const po = await prisma.purchaseOrder.findUnique({ where: { id } });
  if (!po || ["RECEIVED", "CANCELLED"].includes(po.status)) return { ok: false, error: "لا يمكن تغيير الحالة" };
  await prisma.purchaseOrder.update({ where: { id }, data: { status } });
  revalidatePath(`/purchasing/${id}`);
  return { ok: true };
}

/** استلام سطر شراء: ينشئ لفة في المخزن */
export async function receivePurchaseLineAction(_: S, f: FormData): Promise<S> {
  const user = await requireUser(["STOREKEEPER", "PURCHASING", "PRODUCTION_MANAGER"]);
  const lineId = Number(f.get("lineId"));
  const code = String(f.get("code") ?? "").trim();
  const kg = Number(f.get("kg"));
  const line = await prisma.purchaseLine.findUnique({ where: { id: lineId }, include: { purchase: true } });
  if (!line || ["RECEIVED", "CANCELLED", "DRAFT"].includes(line.purchase.status)) return { error: "أمر الشراء غير جاهز للاستلام (أرسله للمورد أولاً)" };
  if (!code || !(kg > 0)) return { error: "اكتب رقم اللفة والوزن" };
  if (await prisma.coil.findUnique({ where: { code } })) return { error: "رقم اللفة مستخدم" };
  await prisma.$transaction(async (tx) => {
    await tx.coil.create({
      data: {
        code,
        materialId: line.materialId,
        thicknessMm: line.thicknessMm,
        color: line.color,
        widthMm: line.widthMm,
        weightKg: kg,
        remainingKg: kg,
        costPerKg: line.pricePerKg > 0 ? line.pricePerKg : null,
        movements: { create: { type: "RECEIPT", kg, reference: line.purchase.number } },
      },
    });
    await tx.purchaseLine.update({ where: { id: lineId }, data: { receivedKg: { increment: kg } } });
    const lines = await tx.purchaseLine.findMany({ where: { purchaseId: line.purchaseId } });
    const done = lines.every((l) => l.receivedKg >= l.kg * 0.98);
    await tx.purchaseOrder.update({ where: { id: line.purchaseId }, data: { status: done ? "RECEIVED" : "PARTIAL" } });
  });
  await audit(user.id, "receive", "purchase_line", lineId);
  revalidatePath(`/purchasing/${line.purchaseId}`);
  revalidatePath("/inventory");
  return { ok: true };
}

// ───────── الأسعار ─────────

export async function saveMaterialPricesAction(_: S, f: FormData): Promise<S> {
  await requireUser([]);
  const materials = await prisma.material.findMany();
  for (const m of materials) {
    const v = Number(f.get(`price_${m.id}`));
    if (Number.isFinite(v) && v >= 0) await prisma.material.update({ where: { id: m.id }, data: { pricePerKg: v } });
  }
  revalidatePath("/settings");
  return { ok: true };
}

export async function saveMachineRatesAction(_: S, f: FormData): Promise<S> {
  await requireUser([]);
  const machines = await prisma.machine.findMany();
  for (const m of machines) {
    const v = Number(f.get(`rate_${m.id}`));
    if (v > 0) await prisma.machine.update({ where: { id: m.id }, data: { minutesPerUnit: v } });
  }
  revalidatePath("/settings");
  return { ok: true };
}

/** تكلفة شراء الكيلو لكل مادة وتكلفة ساعة كل ماكينة */
export async function saveCostSettingsAction(_: S, f: FormData): Promise<S> {
  const user = await requireUser([]);
  for (const m of await prisma.material.findMany()) {
    const v = Number(f.get(`cost_${m.id}`));
    if (f.get(`cost_${m.id}`) !== null && Number.isFinite(v) && v >= 0) await prisma.material.update({ where: { id: m.id }, data: { costPerKg: v } });
  }
  for (const m of await prisma.machine.findMany()) {
    const v = Number(f.get(`hour_${m.id}`));
    if (f.get(`hour_${m.id}`) !== null && Number.isFinite(v) && v >= 0) await prisma.machine.update({ where: { id: m.id }, data: { hourlyCost: v } });
  }
  for (const key of ["overheadPct", "leadTimeDays", "coilOrderKg"]) {
    const value = String(f.get(key) ?? "").trim();
    if (value !== "" && Number(value) >= 0) await prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
  }
  await audit(user.id, "update", "cost_settings");
  revalidatePath("/settings");
  return { ok: true };
}
