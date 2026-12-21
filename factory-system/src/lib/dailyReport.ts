import "server-only";
import { prisma } from "./db";
import { overlapMin } from "./calc";
import { stockPlan } from "./stockPlan";

export type MachineDay = {
  id: number;
  name: string;
  kind: string;
  goodPcs: number;
  scrapPcs: number;
  linearM: number;
  m2: number;
  goodKg: number;
  scrapKg: number;
  downtimeMin: number;
  /** الليزر: متر القص */
  cutM: number;
};

export type StockRow = { key: string; opening: number; receipts: number; issues: number; adjust: number; closing: number; coils: number };

const r1 = (n: number) => Math.round(n * 10) / 10 || 0;

/** بداية ونهاية اليوم بتوقيت الخادم */
export function dayRange(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  const from = new Date(y, m - 1, d, 0, 0, 0, 0);
  const to = new Date(y, m - 1, d + 1, 0, 0, 0, 0);
  return { from, to };
}

export async function dailyReport(date: string) {
  const { from, to } = dayRange(date);
  const [machines, logs, statusLogs, coils, movements, ordersCreated, ordersApproved, completedWos, delivered, openOrders, shipmentsOut] = await Promise.all([
    prisma.machine.findMany({ orderBy: { id: "asc" } }),
    prisma.productionLog.findMany({
      where: { createdAt: { gte: from, lt: to } },
      include: { scrapReason: true, user: true, workOrder: { include: { line: true, order: { include: { customer: true } } } } },
    }),
    prisma.machineStatusLog.findMany({ where: { status: { in: ["BREAKDOWN", "MAINTENANCE"] }, startedAt: { lt: to }, OR: [{ endedAt: null }, { endedAt: { gt: from } }] } }),
    prisma.coil.findMany({ include: { material: true } }),
    prisma.stockMovement.findMany({ where: { createdAt: { gte: from } }, include: { workOrder: true } }),
    prisma.order.findMany({ where: { createdAt: { gte: from, lt: to } }, include: { customer: true, lines: true } }),
    prisma.order.count({ where: { approvedAt: { gte: from, lt: to } } }),
    prisma.workOrder.findMany({ where: { finishedAt: { gte: from, lt: to } }, include: { order: true } }),
    prisma.shipment.count({ where: { deliveredAt: { gte: from, lt: to } } }),
    prisma.order.findMany({ where: { status: { in: ["APPROVED", "IN_PRODUCTION"] } }, include: { customer: true, workOrders: { select: { status: true } } } }),
    prisma.shipment.findMany({
      where: { dispatchedAt: { gte: from, lt: to } },
      include: { items: true, order: { include: { customer: true } } },
      orderBy: { dispatchedAt: "asc" },
    }),
  ]);

  // ── إنتاج كل ماكينة ──
  const byMachine = new Map<number, MachineDay>(
    machines.map((m) => [m.id, { id: m.id, name: m.name, kind: m.kind, goodPcs: 0, scrapPcs: 0, linearM: 0, m2: 0, goodKg: 0, scrapKg: 0, downtimeMin: 0, cutM: 0 }]),
  );
  const scrapReasons = new Map<string, number>();
  for (const l of logs) {
    const w = l.workOrder;
    const md = byMachine.get(w.machineId)!;
    if (w.line) {
      const kgPer = w.line.weightKg / w.line.quantity;
      md.goodPcs += l.goodQty;
      md.scrapPcs += l.scrapQty;
      const cut = (w.line.data as { cutLengthMm?: number }).cutLengthMm;
      if (w.line.type === "LASER") md.cutM += ((cut ?? 0) * (l.goodQty + l.scrapQty)) / 1000;
      else md.linearM += (l.goodQty * w.line.lengthMm) / 1000;
      const cov = (w.line.data as { coveredM2?: number }).coveredM2;
      if (cov) md.m2 += (cov / w.line.quantity) * l.goodQty;
      md.goodKg += kgPer * l.goodQty;
      md.scrapKg += kgPer * l.scrapQty;
    } else {
      // التشريح: الكمية بالمتر الطولي للتشغيل
      const kgPerM = (w.theoreticalKg ?? 0) / Math.max(1, w.plannedQty);
      md.linearM += l.goodQty;
      md.goodKg += kgPerM * l.goodQty;
      md.scrapKg += kgPerM * l.scrapQty;
      md.scrapPcs += l.scrapQty;
    }
    if (l.scrapQty) scrapReasons.set(l.scrapReason?.name ?? "غير محدد", (scrapReasons.get(l.scrapReason?.name ?? "غير محدد") ?? 0) + l.scrapQty);
  }
  for (const s of statusLogs) {
    const md = byMachine.get(s.machineId);
    if (md) md.downtimeMin += overlapMin(s.startedAt, s.endedAt ?? new Date(), from, to);
  }
  const machineRows = [...byMachine.values()].map((m) => ({ ...m, linearM: r1(m.linearM), m2: r1(m.m2), goodKg: r1(m.goodKg), scrapKg: r1(m.scrapKg), cutM: r1(m.cutM), downtimeMin: Math.round(m.downtimeMin) }));
  // الإنتاج النهائي = ماكينات التشكيل فقط (التشريح مرحلة وسيطة)
  const forming = machineRows.filter((m) => m.kind !== "SLITTER");
  const totals = {
    goodKg: r1(forming.reduce((a, m) => a + m.goodKg, 0)),
    scrapKg: r1(machineRows.reduce((a, m) => a + m.scrapKg, 0)),
    goodPcs: forming.reduce((a, m) => a + m.goodPcs, 0),
    linearM: r1(forming.reduce((a, m) => a + m.linearM, 0)),
    m2: r1(forming.reduce((a, m) => a + m.m2, 0)),
    cutM: r1(machineRows.reduce((a, m) => a + m.cutM, 0)),
  };

  // ── أرصدة اللفات: رصيد أول اليوم وآخره لكل صنف ──
  const delta = (coilId: number, after: Date) =>
    movements
      .filter((m) => m.coilId === coilId && m.createdAt >= after)
      .reduce((a, m) => a + (m.type === "RECEIPT" ? m.kg : m.type === "ISSUE" ? -m.kg : m.type === "ADJUST" ? m.kg : 0), 0);
  const stock = new Map<string, StockRow>();
  for (const c of coils) {
    const key = `${c.material.name} ${c.thicknessMm} مم · ${c.color} · ${c.form === "PLATE" ? `ألواح ${c.widthMm}×${c.plateLengthMm}` : c.widthMm}`;
    const e = stock.get(key) ?? { key, opening: 0, receipts: 0, issues: 0, adjust: 0, closing: 0, coils: 0 };
    const closing = c.remainingKg - delta(c.id, to);
    const opening = c.remainingKg - delta(c.id, from);
    const day = movements.filter((m) => m.coilId === c.id && m.createdAt >= from && m.createdAt < to);
    e.opening += opening;
    e.closing += closing;
    e.receipts += day.filter((m) => m.type === "RECEIPT").reduce((a, m) => a + m.kg, 0);
    e.issues += day.filter((m) => m.type === "ISSUE").reduce((a, m) => a + m.kg, 0);
    e.adjust += day.filter((m) => m.type === "ADJUST").reduce((a, m) => a + m.kg, 0);
    if (closing > 1) e.coils++;
    stock.set(key, e);
  }
  const stockRows = [...stock.values()]
    .filter((s) => s.opening > 1 || s.closing > 1 || s.receipts || s.issues)
    .map((s) => ({ ...s, opening: r1(s.opening) || 0, closing: r1(s.closing) || 0, receipts: r1(s.receipts), issues: r1(s.issues), adjust: r1(s.adjust) }));

  // ── الاستهلاك الفعلي مقابل النظري لأوامر الشغل التي صُرف لها اليوم ──
  const dayIssues = movements.filter((m) => m.type === "ISSUE" && m.createdAt >= from && m.createdAt < to);
  const woIds = [...new Set(dayIssues.filter((m) => m.workOrderId).map((m) => m.workOrderId!))];
  const issueWos = await prisma.workOrder.findMany({ where: { id: { in: woIds } }, include: { order: true, machine: true } });
  // تجميع حسب الأوردر والماكينة حتى يبقى الجدول مقروءاً
  const groups = new Map<string, { order: string; machine: string; description: string; t: number; a: number; n: number; done: number }>();
  for (const w of issueWos) {
    const k = `${w.order.number}|${w.machine.name}`;
    const g = groups.get(k) ?? { order: w.order.number, machine: w.machine.name, description: "", t: 0, a: 0, n: 0, done: 0 };
    g.t += w.theoreticalKg ?? 0;
    g.a += w.actualKg;
    g.n++;
    if (w.status === "DONE") g.done++;
    g.description = g.n === 1 ? w.description : `${g.n} أوامر شغل`;
    groups.set(k, g);
  }
  const variance = [...groups.values()].map((g) => ({
    order: g.order,
    machine: g.machine,
    description: g.description,
    theoreticalKg: r1(g.t),
    actualKg: r1(g.a),
    diffKg: r1(g.a - g.t),
    diffPct: g.t ? r1(((g.a - g.t) / g.t) * 100) : 0,
    finished: g.done === g.n,
  }));
  const theoreticalIssueKg = r1(dayIssues.filter((m) => !m.workOrderId).reduce((a, m) => a + m.kg, 0));

  // ── الأوردرات ──
  const now = new Date();
  const late = openOrders.filter((o) => o.dueDate && o.dueDate < now);
  const completedOrders = [...new Set(completedWos.filter((w) => w.order.status === "COMPLETED" || w.order.status === "DELIVERED").map((w) => w.order.number))];
  const created = ordersCreated.map((o) => ({ id: o.id, number: o.number, customer: o.customer.name, kg: r1(o.lines.reduce((a, l) => a + l.weightKg, 0)), status: o.status }));

  const plan = await stockPlan();
  const stockAlerts = plan.rows.filter((x) => x.level !== "ok").map((x) => ({ name: `${x.materialName} ${x.thicknessMm} ${x.color}`, level: x.level, suggestKg: x.suggestKg }));

  return {
    date,
    stockAlerts,
    machineRows,
    totals,
    scrapReasons: [...scrapReasons].sort((a, b) => b[1] - a[1]),
    stockRows,
    variance,
    theoreticalIssueKg,
    created,
    approvedCount: ordersApproved,
    completedOrders,
    deliveredCount: delivered,
    shipments: shipmentsOut.map((s) => ({
      id: s.id,
      number: s.number,
      order: s.order.number,
      customer: s.order.customer.name,
      truck: `${s.truckName}${s.plate ? ` ${s.plate}` : ""}`,
      kg: r1(s.items.reduce((a, i) => a + i.kg, 0)),
      pcs: s.items.reduce((a, i) => a + i.qty, 0),
      status: s.status,
    })),
    late: late.map((o) => ({ id: o.id, number: o.number, customer: o.customer.name, due: o.dueDate!, progress: o.workOrders.length ? Math.round((o.workOrders.filter((w) => w.status === "DONE").length / o.workOrders.length) * 100) : 0 })),
    logsCount: logs.length,
  };
}

export type DailyReport = Awaited<ReturnType<typeof dailyReport>>;

/** ملخص نصي جاهز للواتساب */
export function whatsappSummary(r: DailyReport, company: string) {
  const t = (kg: number) => (kg / 1000).toFixed(2);
  const lines: string[] = [];
  lines.push(`*التقرير اليومي${company ? ` - ${company}` : ""}*`);
  lines.push(`📅 ${r.date}`);
  lines.push("");
  lines.push(`*الإنتاج:* ${t(r.totals.goodKg)} طن · ${r.totals.linearM} م.ط · ${r.totals.m2} م² · ${r.totals.goodPcs} قطعة`);
  const scrapPct = r.totals.goodKg + r.totals.scrapKg ? ((r.totals.scrapKg / (r.totals.goodKg + r.totals.scrapKg)) * 100).toFixed(2) : "0";
  lines.push(`*التالف:* ${r.totals.scrapKg} كجم (${scrapPct}%)`);
  lines.push("");
  for (const m of r.machineRows) {
    if (!m.goodPcs && !m.linearM && !m.cutM && !m.downtimeMin) continue;
    const parts = [m.kind === "SLITTER" ? `${m.linearM} م تشغيل` : `${m.goodPcs} قطعة`, `${t(m.goodKg)} طن`];
    if (m.cutM) parts.push(`${m.cutM} م قص`);
    if (m.scrapPcs) parts.push(`تالف ${m.scrapPcs}`);
    if (m.downtimeMin) parts.push(`توقف ${(m.downtimeMin / 60).toFixed(1)} س`);
    lines.push(`▫️ ${m.name}: ${parts.join(" · ")}`);
  }
  lines.push("");
  const rec = r.stockRows.reduce((a, s) => a + s.receipts, 0);
  const iss = r.stockRows.reduce((a, s) => a + s.issues, 0);
  const close = r.stockRows.reduce((a, s) => a + s.closing, 0);
  lines.push(`*المخزون:* وارد ${t(rec)} طن · صادر ${t(iss)} طن · الرصيد ${t(close)} طن`);
  const shortItems = r.stockAlerts.filter((a) => a.level === "short");
  const lowItems = r.stockAlerts.filter((a) => a.level === "low");
  if (shortItems.length) lines.push(`📦 ينقص للأوردرات: ${shortItems.map((a) => a.name).join("، ")}`);
  if (lowItems.length) lines.push(`📦 اطلب قبل أن ينتهي: ${lowItems.map((a) => a.name).join("، ")}`);
  const over = r.variance.filter((v) => v.diffPct > 3);
  if (over.length) lines.push(`⚠️ استهلاك أعلى من النظري: ${over.map((v) => `${v.order} (+${v.diffPct}%)`).join("، ")}`);
  lines.push("");
  lines.push(`*الأوردرات:* جديدة ${r.created.length} (${t(r.created.reduce((a, o) => a + o.kg, 0))} طن) · معتمدة ${r.approvedCount} · مكتملة ${r.completedOrders.length} · شحنات مستلمة ${r.deliveredCount}`);
  if (r.shipments.length)
    lines.push(`🚚 *الشحن:* ${r.shipments.length} شاحنة · ${t(r.shipments.reduce((a, s) => a + s.kg, 0))} طن (${r.shipments.map((s) => s.customer).filter((c, i, a) => a.indexOf(c) === i).join("، ")})`);
  if (r.late.length) lines.push(`🔴 متأخرة: ${r.late.map((o) => `${o.number} ${o.customer}`).join("، ")}`);
  return lines.join("\n");
}
