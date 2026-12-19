"use server";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { MachineStatus, Prisma, Role } from "@prisma/client";
import { prisma } from "@/lib/db";
import { createSession, destroySession, requireUser } from "@/lib/auth";
import { approveOrder, cancelOrder, deliverOrder, logProduction, OrderInput, saveOrder, startWorkOrder } from "@/lib/orders";
import { audit } from "@/lib/settings";
import type { ColoredSide, Segment } from "@/lib/calc";

export type ActionResult = { ok: true; id?: number } | { ok: false; error: string };

function fail(e: unknown): ActionResult {
  return { ok: false, error: e instanceof Error ? e.message : "حدث خطأ غير متوقع" };
}

export async function loginAction(_: unknown, form: FormData): Promise<{ error?: string }> {
  const username = String(form.get("username") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const user = await prisma.user.findUnique({ where: { username } });
  if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash)))
    return { error: "اسم المستخدم أو كلمة المرور غير صحيحة" };
  await createSession(user.id);
  await audit(user.id, "login", "user", user.id);
  redirect(user.role === "OPERATOR" ? "/operator" : "/");
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}

export async function saveOrderAction(input: OrderInput, orderId?: number): Promise<ActionResult> {
  const user = await requireUser(["SALES", "PRODUCTION_MANAGER"]);
  try {
    const r = await saveOrder(input, user.id, orderId);
    if (r.ok) revalidatePath("/orders");
    return r;
  } catch (e) {
    return fail(e);
  }
}

export async function approveOrderAction(orderId: number): Promise<ActionResult> {
  const user = await requireUser(["PRODUCTION_MANAGER"]);
  try {
    const r = await approveOrder(orderId, user.id);
    revalidatePath(`/orders/${orderId}`);
    return r.ok ? { ok: true } : r;
  } catch (e) {
    return fail(e);
  }
}

export async function cancelOrderAction(orderId: number): Promise<ActionResult> {
  const user = await requireUser(["PRODUCTION_MANAGER"]);
  const r = await cancelOrder(orderId, user.id);
  revalidatePath(`/orders/${orderId}`);
  return r;
}

export async function deliverOrderAction(orderId: number): Promise<ActionResult> {
  const user = await requireUser(["PRODUCTION_MANAGER", "STOREKEEPER"]);
  const r = await deliverOrder(orderId, user.id);
  revalidatePath(`/orders/${orderId}`);
  return r;
}

export async function startWorkOrderAction(woId: number): Promise<ActionResult> {
  const user = await requireUser(["OPERATOR", "PRODUCTION_MANAGER"]);
  const r = await startWorkOrder(woId, user.id);
  revalidatePath("/operator");
  return r;
}

export async function logProductionAction(woId: number, good: number, scrap: number, finish: boolean, note?: string): Promise<ActionResult> {
  const user = await requireUser(["OPERATOR", "PRODUCTION_MANAGER"]);
  const r = await logProduction(woId, user.id, good, scrap, finish, note);
  revalidatePath("/operator");
  return r;
}

export async function setMachineStatusAction(machineId: number, status: MachineStatus): Promise<ActionResult> {
  const user = await requireUser(["OPERATOR", "PRODUCTION_MANAGER"]);
  await prisma.machine.update({ where: { id: machineId }, data: { status } });
  await audit(user.id, `status:${status}`, "machine", machineId);
  revalidatePath("/machines");
  revalidatePath("/operator");
  return { ok: true };
}

export async function saveTemplateAction(name: string, segments: Segment[], coloredSide: ColoredSide): Promise<string | null> {
  const user = await requireUser(["SALES", "PRODUCTION_MANAGER"]);
  if (!name.trim() || !segments.length) return "الاسم والرسم مطلوبان";
  const exists = await prisma.profileTemplate.findUnique({ where: { name: name.trim() } });
  if (exists) return "يوجد شكل بنفس الاسم";
  const t = await prisma.profileTemplate.create({
    data: { name: name.trim(), data: { segments, coloredSide } as unknown as Prisma.InputJsonValue },
  });
  await audit(user.id, "create", "profile_template", t.id);
  revalidatePath("/library");
  return null;
}

export async function deleteTemplateAction(id: number): Promise<ActionResult> {
  const user = await requireUser(["PRODUCTION_MANAGER"]);
  await prisma.profileTemplate.delete({ where: { id } });
  await audit(user.id, "delete", "profile_template", id);
  revalidatePath("/library");
  return { ok: true };
}

export async function receiveCoilAction(_: unknown, form: FormData): Promise<{ error?: string; ok?: boolean }> {
  const user = await requireUser(["STOREKEEPER", "PRODUCTION_MANAGER"]);
  const code = String(form.get("code") ?? "").trim();
  const materialId = Number(form.get("materialId"));
  const thicknessMm = Number(form.get("thicknessMm"));
  const color = String(form.get("color") ?? "").trim();
  const widthMm = Number(form.get("widthMm"));
  const weightKg = Number(form.get("weightKg"));
  if (!code || !materialId || !(thicknessMm > 0) || !color || !(widthMm > 0) || !(weightKg > 0))
    return { error: "أكمل كل بيانات اللفة" };
  if (await prisma.coil.findUnique({ where: { code } })) return { error: "رقم اللفة مستخدم" };
  const coil = await prisma.coil.create({
    data: { code, materialId, thicknessMm, color, widthMm, weightKg, remainingKg: weightKg, movements: { create: { type: "RECEIPT", kg: weightKg, reference: "استلام" } } },
  });
  await audit(user.id, "receive", "coil", coil.id);
  revalidatePath("/inventory");
  return { ok: true };
}

export async function adjustCoilAction(coilId: number, actualKg: number): Promise<ActionResult> {
  const user = await requireUser(["STOREKEEPER", "PRODUCTION_MANAGER"]);
  const coil = await prisma.coil.findUnique({ where: { id: coilId } });
  if (!coil || !(actualKg >= 0)) return { ok: false, error: "قيمة غير صحيحة" };
  const diff = Math.round((actualKg - coil.remainingKg) * 100) / 100;
  await prisma.$transaction([
    prisma.coil.update({ where: { id: coilId }, data: { remainingKg: actualKg, status: actualKg <= 1 ? "CONSUMED" : coil.status === "CONSUMED" ? "AVAILABLE" : coil.status } }),
    prisma.stockMovement.create({ data: { coilId, type: "ADJUST", kg: diff, reference: "جرد" } }),
  ]);
  await audit(user.id, "adjust", "coil", coilId, `diff=${diff}`);
  revalidatePath("/inventory");
  return { ok: true };
}

export async function saveSettingsAction(_: unknown, form: FormData): Promise<{ error?: string; ok?: boolean }> {
  const user = await requireUser([]);
  const keys = ["kFactor", "radiusFactor", "hemFactor", "coilWidths", "edgeTrimMm"];
  for (const key of keys) {
    const value = String(form.get(key) ?? "").trim();
    if (!value) continue;
    await prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
  }
  await audit(user.id, "update", "settings");
  revalidatePath("/settings");
  return { ok: true };
}

export async function createUserAction(_: unknown, form: FormData): Promise<{ error?: string; ok?: boolean }> {
  const admin = await requireUser([]);
  const username = String(form.get("username") ?? "").trim();
  const name = String(form.get("name") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const role = String(form.get("role")) as Role;
  const machineId = Number(form.get("machineId")) || null;
  if (!username || !name || password.length < 6) return { error: "أكمل البيانات (كلمة المرور 6 أحرف على الأقل)" };
  if (await prisma.user.findUnique({ where: { username } })) return { error: "اسم المستخدم موجود" };
  const u = await prisma.user.create({ data: { username, name, role, machineId, passwordHash: await bcrypt.hash(password, 10) } });
  await audit(admin.id, "create", "user", u.id);
  revalidatePath("/settings");
  return { ok: true };
}

export async function toggleUserAction(userId: number): Promise<ActionResult> {
  const admin = await requireUser([]);
  if (admin.id === userId) return { ok: false, error: "لا يمكنك إيقاف حسابك" };
  const u = await prisma.user.findUnique({ where: { id: userId } });
  if (!u) return { ok: false, error: "غير موجود" };
  await prisma.user.update({ where: { id: userId }, data: { active: !u.active } });
  revalidatePath("/settings");
  return { ok: true };
}

export async function saveCorrugatedProfileAction(_: unknown, form: FormData): Promise<{ error?: string; ok?: boolean }> {
  await requireUser(["PRODUCTION_MANAGER"]);
  const code = String(form.get("code") ?? "").trim();
  const name = String(form.get("name") ?? "").trim();
  const coilWidthMm = Number(form.get("coilWidthMm"));
  const coverWidthMm = Number(form.get("coverWidthMm"));
  if (!code || !name || !(coilWidthMm > 0) || !(coverWidthMm > 0)) return { error: "أكمل البيانات" };
  await prisma.corrugatedProfile.upsert({ where: { code }, create: { code, name, coilWidthMm, coverWidthMm }, update: { name, coilWidthMm, coverWidthMm } });
  revalidatePath("/settings");
  return { ok: true };
}
