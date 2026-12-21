import "server-only";
import type { MachineKind, Prisma } from "@prisma/client";
import { prisma } from "./db";
import { computeLine, ComputedLine, LineInput, materialKey, needsSlitting } from "./lines";
import { planSlitting, weightKg } from "./calc";
import { getBendSettings, getEdgeTrim, getStandardCoilWidths, audit } from "./settings";
import { setMachineStatus } from "./machineStatus";
import { marksFor, refreshDeliveryStatus } from "./shipping";
import { quoteSubtotal } from "./costing";

export type OrderInput = {
  customerName: string;
  customerPhone?: string;
  project?: string;
  dueDate?: string;
  priority: number;
  notes?: string;
  lines: LineInput[];
};

export type MaterialNeed = {
  key: string;
  materialName: string;
  thicknessMm: number;
  color: string;
  widthMm?: number;
  requiredKg: number;
  reservedKg: number;
};

async function computeContext() {
  const [bend, profiles, materials] = await Promise.all([
    getBendSettings(),
    prisma.corrugatedProfile.findMany(),
    prisma.material.findMany(),
  ]);
  const dens = new Map(materials.map((m) => [m.name, m.densityKgM3]));
  return { bend, corrugatedProfiles: profiles, densityFor: (n: string) => dens.get(n) ?? 7850 };
}

export async function computeLines(lines: LineInput[]): Promise<{ ok: true; lines: ComputedLine[] } | { ok: false; error: string }> {
  if (!lines.length) return { ok: false, error: "أضف بنداً واحداً على الأقل" };
  const ctx = await computeContext();
  const out: ComputedLine[] = [];
  for (let i = 0; i < lines.length; i++) {
    const r = computeLine(lines[i], ctx);
    if (!r.ok) return { ok: false, error: `البند ${i + 1}: ${r.error}` };
    out.push(r.line);
  }
  return { ok: true, lines: out };
}

async function nextOrderNumber(tx: Prisma.TransactionClient) {
  const year = new Date().getFullYear();
  const count = await tx.order.count({ where: { number: { startsWith: `${year}-` } } });
  return `${year}-${String(count + 1).padStart(4, "0")}`;
}

export async function saveOrder(input: OrderInput, userId: number, orderId?: number) {
  if (!input.customerName?.trim()) return { ok: false as const, error: "اسم العميل مطلوب" };
  const computed = await computeLines(input.lines);
  if (!computed.ok) return computed;

  const id = await prisma.$transaction(async (tx) => {
    let customer = await tx.customer.findFirst({ where: { name: input.customerName.trim() } });
    if (!customer) customer = await tx.customer.create({ data: { name: input.customerName.trim(), phone: input.customerPhone || null } });
    const header = {
      customerId: customer.id,
      project: input.project || null,
      dueDate: input.dueDate ? new Date(input.dueDate) : null,
      priority: [1, 2, 3].includes(input.priority) ? input.priority : 2,
      notes: input.notes || null,
    };
    const lines = computed.lines.map((l, i) => ({
      position: i + 1,
      type: l.type,
      title: l.title,
      materialName: l.materialName,
      thicknessMm: l.thicknessMm,
      color: l.color,
      lengthMm: l.lengthMm,
      quantity: l.quantity,
      data: l.data as Prisma.InputJsonValue,
      stripWidthMm: l.stripWidthMm,
      weightKg: l.weightKg,
      bends: l.bends,
      machineKind: l.machineKind as MachineKind,
    }));
    if (orderId) {
      const existing = await tx.order.findUnique({ where: { id: orderId } });
      if (!existing || existing.status !== "DRAFT") throw new Error("لا يمكن تعديل أوردر بعد اعتماده");
      await tx.orderLine.deleteMany({ where: { orderId } });
      await tx.order.update({ where: { id: orderId }, data: { ...header, lines: { create: lines } } });
      return orderId;
    }
    const o = await tx.order.create({
      data: { ...header, number: await nextOrderNumber(tx), createdById: userId, lines: { create: lines } },
    });
    return o.id;
  });
  await audit(userId, orderId ? "update" : "create", "order", id);
  return { ok: true as const, id };
}

/** اعتماد الأوردر: إنشاء أوامر الشغل لكل ماكينة، خطة التشريح، وحجز اللفات */
export async function approveOrder(orderId: number, userId: number) {
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: { lines: true } });
  if (!order) return { ok: false as const, error: "الأوردر غير موجود" };
  if (order.status !== "DRAFT") return { ok: false as const, error: "الأوردر معتمد مسبقاً" };

  const [machines, standardWidths, trim, materials] = await Promise.all([
    prisma.machine.findMany({ include: { _count: { select: { workOrders: { where: { status: { not: "DONE" } } } } } } }),
    getStandardCoilWidths(),
    getEdgeTrim(),
    prisma.material.findMany(),
  ]);
  const dens = new Map(materials.map((m) => [m.name, m.densityKgM3]));
  const pickMachine = (kind: MachineKind) => {
    const list = machines.filter((m) => m.kind === kind && m.status !== "BREAKDOWN");
    const all = list.length ? list : machines.filter((m) => m.kind === kind);
    return all.sort((a, b) => a._count.workOrders - b._count.workOrders)[0];
  };

  // تجميع الشرائح حسب المادة والسماكة واللون
  const groups = new Map<string, typeof order.lines>();
  for (const l of order.lines) {
    if (!needsSlitting(l.type)) continue;
    const k = materialKey(l);
    groups.set(k, [...(groups.get(k) ?? []), l]);
  }

  const coils = await prisma.coil.findMany({
    where: { status: { not: "CONSUMED" } },
    include: { material: true, reservations: { where: { released: false } } },
  });
  const freeKg = new Map(coils.map((c) => [c.id, c.remainingKg - c.reservations.reduce((a, r) => a + r.kg, 0)]));

  const needs: MaterialNeed[] = [];
  const slitWOs: Prisma.WorkOrderCreateManyInput[] = [];
  const formWOs: Prisma.WorkOrderCreateManyInput[] = [];
  const reservations: { coilId: number; kg: number }[] = [];

  const reserve = (need: MaterialNeed, match: (c: (typeof coils)[number]) => boolean) => {
    let left = need.requiredKg;
    for (const c of coils.filter(match).sort((a, b) => (freeKg.get(a.id) ?? 0) - (freeKg.get(b.id) ?? 0))) {
      if (left <= 0) break;
      const f = freeKg.get(c.id) ?? 0;
      if (f <= 0) continue;
      const take = Math.min(f, left);
      reservations.push({ coilId: c.id, kg: Math.round(take * 100) / 100 });
      freeKg.set(c.id, f - take);
      left -= take;
    }
    need.reservedKg = Math.round((need.requiredKg - Math.max(0, left)) * 100) / 100;
    needs.push(need);
  };

  const slitter = pickMachine("SLITTER");
  for (const [key, lines] of groups) {
    const { materialName, thicknessMm, color } = lines[0];
    const sameKey = (c: (typeof coils)[number]) =>
      c.material.name === materialName && c.thicknessMm === thicknessMm && c.color === color;
    const stockWidths = [...new Set(coils.filter((c) => sameKey(c) && (freeKg.get(c.id) ?? 0) > 0).map((c) => c.widthMm))];
    const plan = planSlitting(
      lines.map((l) => ({ widthMm: l.stripWidthMm, linearM: (l.lengthMm * l.quantity) / 1000 })),
      { coilWidths: stockWidths.length ? stockWidths : standardWidths, edgeTrimMm: trim },
    );
    if (plan.unplaceable.length)
      return { ok: false as const, error: `عرض الشريحة ${plan.unplaceable.join("، ")} مم أكبر من عرض اللفات المتاحة` };
    let kg = 0;
    plan.patterns.forEach((p, i) => {
      const pkg = weightKg(p.coilWidthMm, p.runLengthM * 1000, thicknessMm, 1, dens.get(materialName) ?? 7850);
      kg += pkg;
      if (slitter)
        slitWOs.push({
          orderId,
          machineId: slitter.id,
          sequence: 1,
          description: `تشريح ${materialName} ${thicknessMm} مم ${color}: لفة ${p.coilWidthMm} ← ${p.strips.join(" + ")} مم (هالك ${p.wasteMm} مم)`,
          data: { ...p, materialKey: key, patternNo: i + 1 } as Prisma.InputJsonValue,
          plannedQty: Math.max(1, Math.round(p.runLengthM)),
          theoreticalKg: pkg,
        });
    });
    reserve({ key, materialName, thicknessMm, color, requiredKg: Math.round(kg * 100) / 100, reservedKg: 0 }, sameKey);
  }

  // الزنك المضلع يستهلك اللفة بعرضها الكامل
  const corr = new Map<string, { kg: number; width: number; l: (typeof order.lines)[number] }>();
  for (const l of order.lines.filter((x) => x.type === "CORRUGATED")) {
    const k = `${materialKey(l)}|${l.stripWidthMm}`;
    const e = corr.get(k) ?? { kg: 0, width: l.stripWidthMm, l };
    e.kg += l.weightKg;
    corr.set(k, e);
  }
  for (const [key, e] of corr) {
    reserve(
      { key, materialName: e.l.materialName, thicknessMm: e.l.thicknessMm, color: e.l.color, widthMm: e.width, requiredKg: Math.round(e.kg * 100) / 100, reservedKg: 0 },
      (c) => c.material.name === e.l.materialName && c.thicknessMm === e.l.thicknessMm && c.color === e.l.color && c.widthMm === e.width,
    );
  }

  // الليزر يقص من الألواح (أو لفة بنفس المادة والسماكة): الاستهلاك = المستطيل المحيط + مسافة القص
  const laserKg = (l: (typeof order.lines)[number]) => (l.data as { grossKg?: number }).grossKg ?? l.weightKg;
  const las = new Map<string, { kg: number; minW: number; l: (typeof order.lines)[number] }>();
  for (const l of order.lines.filter((x) => x.type === "LASER")) {
    const k = materialKey(l);
    const e = las.get(k) ?? { kg: 0, minW: 0, l };
    e.kg += laserKg(l);
    e.minW = Math.max(e.minW, l.stripWidthMm);
    las.set(k, e);
  }
  for (const [key, e] of las) {
    reserve(
      { key, materialName: e.l.materialName, thicknessMm: e.l.thicknessMm, color: e.l.color, requiredKg: Math.round(e.kg * 100) / 100, reservedKg: 0 },
      (c) => c.material.name === e.l.materialName && c.thicknessMm === e.l.thicknessMm && c.color === e.l.color && c.widthMm >= e.minW,
    );
  }

  for (const l of order.lines) {
    if (l.type === "SLITTING") continue;
    const m = pickMachine(l.machineKind);
    if (!m) return { ok: false as const, error: `لا توجد ماكينة معرّفة لقسم ${l.machineKind}` };
    formWOs.push({
      orderId,
      lineId: l.id,
      machineId: m.id,
      sequence: needsSlitting(l.type) ? 2 : 1,
      description: l.type === "LASER" ? `${l.title}: ${l.quantity} قطعة` : `${l.title}: ${l.quantity} × ${l.lengthMm} مم`,
      plannedQty: l.quantity,
      theoreticalKg: l.type === "CORRUGATED" ? l.weightKg : l.type === "LASER" ? laserKg(l) : null,
    });
  }
  if (!slitter && slitWOs.length === 0 && groups.size > 0)
    return { ok: false as const, error: "لا توجد ماكينة تشريح معرّفة" };

  // تثبيت سعر البيع من عرض السعر وقت الاعتماد (يُعدّل لاحقاً للسعر المتفق عليه)
  const salePrice = order.salePrice ?? (await quoteSubtotal(orderId));
  await prisma.$transaction(async (tx) => {
    const fresh = await tx.order.findUnique({ where: { id: orderId } });
    if (fresh?.status !== "DRAFT") throw new Error("الأوردر معتمد مسبقاً");
    await tx.workOrder.createMany({ data: [...slitWOs, ...formWOs] });
    // علامات التركيب (RP-1، BP-2 ...) تُطبع على الملصقات وسند التسليم
    const marks = marksFor(order.lines);
    for (let i = 0; i < order.lines.length; i++)
      if (!order.lines[i].mark) await tx.orderLine.update({ where: { id: order.lines[i].id }, data: { mark: marks[i] } });
    for (const r of reservations) {
      if (r.kg <= 0) continue;
      await tx.coilReservation.create({ data: { coilId: r.coilId, orderId, kg: r.kg } });
      await tx.stockMovement.create({ data: { coilId: r.coilId, type: "RESERVE", kg: r.kg, reference: order.number } });
      await tx.coil.update({ where: { id: r.coilId }, data: { status: "RESERVED" } });
    }
    await tx.order.update({
      where: { id: orderId },
      data: { status: "APPROVED", approvedAt: new Date(), salePrice, materialNeeds: needs as unknown as Prisma.InputJsonValue },
    });
  });
  await audit(userId, "approve", "order", orderId);
  return { ok: true as const, needs };
}

async function releaseReservations(tx: Prisma.TransactionClient, orderId: number, reference: string) {
  const res = await tx.coilReservation.findMany({ where: { orderId, released: false } });
  for (const r of res) {
    await tx.coilReservation.update({ where: { id: r.id }, data: { released: true } });
    await tx.stockMovement.create({ data: { coilId: r.coilId, type: "RELEASE", kg: r.kg, reference } });
    await refreshCoilStatus(tx, r.coilId);
  }
}

export async function refreshCoilStatus(tx: Prisma.TransactionClient, coilId: number) {
  const c = await tx.coil.findUnique({ where: { id: coilId }, include: { reservations: { where: { released: false } } } });
  if (!c) return;
  const status = c.remainingKg <= 1 ? "CONSUMED" : c.reservations.length ? "RESERVED" : "AVAILABLE";
  if (status !== c.status) await tx.coil.update({ where: { id: coilId }, data: { status } });
}

export async function cancelOrder(orderId: number, userId: number) {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order || ["COMPLETED", "DELIVERED", "CANCELLED"].includes(order.status))
    return { ok: false as const, error: "لا يمكن إلغاء هذا الأوردر" };
  await prisma.$transaction(async (tx) => {
    await releaseReservations(tx, orderId, `إلغاء ${order.number}`);
    await tx.workOrder.deleteMany({ where: { orderId, status: "PENDING" } });
    await tx.order.update({ where: { id: orderId }, data: { status: "CANCELLED" } });
  });
  await audit(userId, "cancel", "order", orderId);
  return { ok: true as const };
}

export async function startWorkOrder(woId: number, userId: number) {
  const wo = await prisma.workOrder.findUnique({ where: { id: woId }, include: { order: true } });
  if (!wo || wo.status !== "PENDING") return { ok: false as const, error: "أمر الشغل غير متاح" };
  if (!["APPROVED", "IN_PRODUCTION"].includes(wo.order.status)) return { ok: false as const, error: "الأوردر غير معتمد" };
  if (wo.sequence > 1) {
    const pendingSlit = await prisma.workOrder.count({ where: { orderId: wo.orderId, sequence: { lt: wo.sequence }, status: { not: "DONE" } } });
    if (pendingSlit > 0) return { ok: false as const, error: "يجب إنهاء التشريح لهذا الأوردر أولاً" };
  }
  const machine = await prisma.machine.findUnique({ where: { id: wo.machineId } });
  if (machine && (machine.status === "BREAKDOWN" || machine.status === "MAINTENANCE"))
    return { ok: false as const, error: "الماكينة متوقفة لعطل أو صيانة" };
  await prisma.$transaction(async (tx) => {
    await tx.workOrder.update({ where: { id: woId }, data: { status: "IN_PROGRESS", startedAt: new Date() } });
    await setMachineStatus(tx, wo.machineId, "RUNNING");
    await tx.order.update({ where: { id: wo.orderId }, data: { status: "IN_PRODUCTION" } });
  });
  await audit(userId, "start", "work_order", woId);
  return { ok: true as const };
}

export async function logProduction(woId: number, userId: number, goodQty: number, scrapQty: number, finish: boolean, note?: string, scrapReasonId?: number | null) {
  const wo = await prisma.workOrder.findUnique({ where: { id: woId }, include: { order: true } });
  if (!wo || wo.status !== "IN_PROGRESS") return { ok: false as const, error: "ابدأ أمر الشغل أولاً" };
  const g = Math.max(0, Math.round(goodQty) || 0);
  const s = Math.max(0, Math.round(scrapQty) || 0);
  await prisma.$transaction(async (tx) => {
    await tx.productionLog.create({ data: { workOrderId: woId, userId, goodQty: g, scrapQty: s, note: note || null, scrapReasonId: s > 0 && scrapReasonId ? scrapReasonId : null } });
    await tx.workOrder.update({
      where: { id: woId },
      data: {
        producedQty: { increment: g },
        scrapQty: { increment: s },
        ...(finish ? { status: "DONE", finishedAt: new Date() } : {}),
      },
    });
    if (finish) {
      const busy = await tx.workOrder.count({ where: { machineId: wo.machineId, status: "IN_PROGRESS", id: { not: woId } } });
      const mc = await tx.machine.findUnique({ where: { id: wo.machineId } });
      if (!busy && mc?.status === "RUNNING") await setMachineStatus(tx, wo.machineId, "IDLE");
      const open = await tx.workOrder.count({ where: { orderId: wo.orderId, status: { not: "DONE" } } });
      if (open === 0) {
        // إذا سجّل المشغلون الصرف الفعلي من الميزان نفك باقي الحجز، وإلا نصرف الكمية المحجوزة (النظرية)
        const weighed = await tx.stockMovement.count({ where: { type: "ISSUE", workOrder: { orderId: wo.orderId } } });
        const res = await tx.coilReservation.findMany({ where: { orderId: wo.orderId, released: false } });
        for (const r of res) {
          await tx.coilReservation.update({ where: { id: r.id }, data: { released: true } });
          if (weighed) {
            await tx.stockMovement.create({ data: { coilId: r.coilId, type: "RELEASE", kg: r.kg, reference: wo.order.number } });
          } else {
            await tx.coil.update({ where: { id: r.coilId }, data: { remainingKg: { decrement: r.kg } } });
            await tx.stockMovement.create({ data: { coilId: r.coilId, type: "ISSUE", kg: r.kg, reference: `${wo.order.number} (نظري)` } });
          }
          await refreshCoilStatus(tx, r.coilId);
        }
        await tx.order.update({ where: { id: wo.orderId }, data: { status: "COMPLETED" } });
      }
    }
  });
  if (finish) await refreshDeliveryStatus(wo.orderId);
  await audit(userId, finish ? "finish" : "log", "work_order", woId, `good=${g} scrap=${s}`);
  return { ok: true as const };
}


/** صرف فعلي من لفة بوزن الميزان بعد التشغيل */
export async function issueFromCoil(woId: number, userId: number, coilId: number, afterKg: number) {
  const wo = await prisma.workOrder.findUnique({ where: { id: woId }, include: { order: true } });
  const coil = await prisma.coil.findUnique({ where: { id: coilId } });
  if (!wo || !coil) return { ok: false as const, error: "بيانات غير صحيحة" };
  if (!Number.isFinite(afterKg)) return { ok: false as const, error: "اكتب وزن اللفة بعد التشغيل" };
  if (afterKg < 0) return { ok: false as const, error: "الوزن لا يكون سالباً: إذا انتهت اللفة اكتب 0 ثم اختر لفة أخرى" };
  const used = Math.round((coil.remainingKg - afterKg) * 100) / 100;
  if (used <= 0) return { ok: false as const, error: `الوزن بعد التشغيل يجب أن يكون أقل من الرصيد الحالي ${coil.remainingKg} كجم` };
  const remnantRow = await prisma.setting.findUnique({ where: { key: "remnantKg" } });
  const remnantKg = Number(remnantRow?.value) || 150;
  await prisma.$transaction(async (tx) => {
    await tx.coil.update({ where: { id: coilId }, data: { remainingKg: afterKg, isRemnant: afterKg > 1 && afterKg < remnantKg } });
    await tx.stockMovement.create({ data: { coilId, type: "ISSUE", kg: used, workOrderId: woId, reference: wo.order.number } });
    await tx.workOrder.update({ where: { id: woId }, data: { actualKg: { increment: used } } });
    // تخفيض حجز هذا الأوردر على نفس اللفة بقدر المصروف
    let left = used;
    for (const r of await tx.coilReservation.findMany({ where: { orderId: wo.orderId, coilId, released: false } })) {
      if (left <= 0) break;
      const take = Math.min(r.kg, left);
      left -= take;
      if (r.kg - take <= 0.01) await tx.coilReservation.update({ where: { id: r.id }, data: { released: true } });
      else await tx.coilReservation.update({ where: { id: r.id }, data: { kg: r.kg - take } });
    }
    await refreshCoilStatus(tx, coilId);
  });
  await audit(userId, "issue", "coil", coilId, `wo=${woId} kg=${used}`);
  return { ok: true as const, used };
}
