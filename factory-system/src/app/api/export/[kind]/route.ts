// تصدير إلى Excel بصيغة CSV (UTF-8 مع BOM ليفتح العربي صحيحاً في Excel)
import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { MACHINE_LABELS } from "@/lib/calc";
import { COIL_STATUS_LABELS, LINE_TYPE_LABELS, MOVEMENT_LABELS, ORDER_STATUS_LABELS, PRIORITY_LABELS } from "@/lib/labels";

const ALLOWED: Record<string, string[]> = {
  orders: ["ADMIN", "PRODUCTION_MANAGER", "SALES", "STOREKEEPER"],
  lines: ["ADMIN", "PRODUCTION_MANAGER", "SALES"],
  production: ["ADMIN", "PRODUCTION_MANAGER", "QUALITY"],
  stock: ["ADMIN", "PRODUCTION_MANAGER", "STOREKEEPER", "PURCHASING"],
  movements: ["ADMIN", "PRODUCTION_MANAGER", "STOREKEEPER"],
  maintenance: ["ADMIN", "PRODUCTION_MANAGER", "TECHNICIAN"],
};

function csv(rows: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? "" : String(v);
    // منع حقن الصيغ في Excel
    const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return "\uFEFF" + rows.map((r) => r.map(esc).join(",")).join("\r\n");
}

const d = (x: Date | null | undefined) => (x ? x.toISOString().slice(0, 16).replace("T", " ") : "");

export async function GET(req: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  const user = await currentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  if (!ALLOWED[kind]) return new Response("Not found", { status: 404 });
  if (!ALLOWED[kind].includes(user.role)) return new Response("Forbidden", { status: 403 });
  const days = Math.min(3650, Math.max(1, Number(req.nextUrl.searchParams.get("days")) || 90));
  const since = new Date(Date.now() - days * 86400000);
  let rows: (string | number | null | undefined)[][] = [];

  if (kind === "orders") {
    const orders = await prisma.order.findMany({ where: { createdAt: { gte: since } }, include: { customer: true, lines: true, workOrders: true }, orderBy: { createdAt: "desc" } });
    rows = [["رقم الأوردر", "العميل", "المشروع", "التاريخ", "التسليم", "الأولوية", "الحالة", "عدد البنود", "الوزن كجم", "أوامر شغل منتهية", "إجمالي أوامر الشغل"]];
    for (const o of orders)
      rows.push([o.number, o.customer.name, o.project, d(o.createdAt), d(o.dueDate), PRIORITY_LABELS[o.priority], ORDER_STATUS_LABELS[o.status], o.lines.length, o.lines.reduce((a, l) => a + l.weightKg, 0).toFixed(2), o.workOrders.filter((w) => w.status === "DONE").length, o.workOrders.length]);
  } else if (kind === "lines") {
    const lines = await prisma.orderLine.findMany({ where: { order: { createdAt: { gte: since } } }, include: { order: { include: { customer: true } } }, orderBy: [{ orderId: "desc" }, { position: "asc" }] });
    rows = [["رقم الأوردر", "العميل", "#", "النوع", "الوصف", "المادة", "السماكة", "اللون", "الطول مم", "العدد", "عرض الفرد مم", "الثنيات", "الوزن كجم", "القسم"]];
    for (const l of lines)
      rows.push([l.order.number, l.order.customer.name, l.position, LINE_TYPE_LABELS[l.type], l.title, l.materialName, l.thicknessMm, l.color, l.lengthMm, l.quantity, l.stripWidthMm, l.bends, l.weightKg, MACHINE_LABELS[l.machineKind]]);
  } else if (kind === "production") {
    const logs = await prisma.productionLog.findMany({ where: { createdAt: { gte: since } }, include: { user: true, scrapReason: true, workOrder: { include: { machine: true, order: true, line: true } } }, orderBy: { createdAt: "desc" } });
    rows = [["التاريخ", "الأوردر", "الماكينة", "البند", "سليم", "تالف", "سبب التالف", "المشغل", "ملاحظة"]];
    for (const l of logs) rows.push([d(l.createdAt), l.workOrder.order.number, l.workOrder.machine.name, l.workOrder.line?.title ?? "تشريح", l.goodQty, l.scrapQty, l.scrapReason?.name, l.user.name, l.note]);
  } else if (kind === "stock") {
    const coils = await prisma.coil.findMany({ include: { material: true, reservations: { where: { released: false } } }, orderBy: { code: "asc" } });
    rows = [["رقم اللفة", "المادة", "السماكة", "اللون", "العرض", "الوزن الأصلي", "المتبقي", "محجوز", "الحالة", "تاريخ الاستلام"]];
    for (const c of coils)
      rows.push([c.code, c.material.name, c.thicknessMm, c.color, c.widthMm, c.weightKg, c.remainingKg, c.reservations.reduce((a, r) => a + r.kg, 0), COIL_STATUS_LABELS[c.status], d(c.receivedAt)]);
  } else if (kind === "movements") {
    const mv = await prisma.stockMovement.findMany({ where: { createdAt: { gte: since } }, include: { coil: true }, orderBy: { createdAt: "desc" } });
    rows = [["التاريخ", "اللفة", "الحركة", "الكمية كجم", "المرجع"]];
    for (const m of mv) rows.push([d(m.createdAt), m.coil.code, MOVEMENT_LABELS[m.type], m.kg, m.reference]);
  } else if (kind === "maintenance") {
    const reqs = await prisma.maintenanceRequest.findMany({ where: { createdAt: { gte: since } }, include: { machine: true, parts: { include: { part: true } } }, orderBy: { createdAt: "desc" } });
    rows = [["التاريخ", "الماكينة", "النوع", "الوصف", "الحالة", "السبب", "الإجراء", "قطع الغيار", "المدة بالساعات"]];
    for (const r of reqs)
      rows.push([d(r.createdAt), r.machine.name, r.kind === "BREAKDOWN" ? "عطل" : "وقائية", r.description, r.status, r.cause, r.actionTaken, r.parts.map((p) => `${p.part.name}×${p.qty}`).join(" / "), r.closedAt ? ((r.closedAt.getTime() - r.createdAt.getTime()) / 3600000).toFixed(1) : ""]);
  }

  return new Response(csv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${kind}-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
