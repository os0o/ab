import "server-only";
import { prisma } from "./db";
import { oee, overlapMin, type ShiftCalendar } from "./calc";

/** دقائق الدوام المخطط بين تاريخين */
export function plannedMinutes(from: Date, to: Date, cal: ShiftCalendar) {
  let total = 0;
  const d = new Date(from);
  d.setHours(0, 0, 0, 0);
  while (d < to) {
    if (!cal.offDays.includes(d.getDay())) {
      const s = new Date(d);
      s.setHours(cal.startHour, 0, 0, 0);
      const e = new Date(d);
      e.setHours(cal.endHour, 0, 0, 0);
      total += overlapMin(s, e, from, to);
    }
    d.setDate(d.getDate() + 1);
  }
  return total;
}

export async function machineOee(from: Date, to: Date, cal: ShiftCalendar) {
  const [machines, statusLogs, prod] = await Promise.all([
    prisma.machine.findMany({ orderBy: { id: "asc" } }),
    prisma.machineStatusLog.findMany({
      where: { status: { in: ["BREAKDOWN", "MAINTENANCE"] }, startedAt: { lt: to }, OR: [{ endedAt: null }, { endedAt: { gt: from } }] },
    }),
    prisma.productionLog.findMany({ where: { createdAt: { gte: from, lt: to } }, include: { workOrder: { select: { machineId: true } } } }),
  ]);
  const planned = plannedMinutes(from, to, cal);
  return machines.map((m) => {
    // التوقف داخل ساعات الدوام فقط
    let down = 0;
    for (const l of statusLogs.filter((s) => s.machineId === m.id)) {
      const s = l.startedAt > from ? l.startedAt : from;
      const e = l.endedAt && l.endedAt < to ? l.endedAt : to;
      if (e > s) down += plannedMinutes(s, e, cal);
    }
    const logs = prod.filter((p) => p.workOrder.machineId === m.id);
    const good = logs.reduce((a, b) => a + b.goodQty, 0);
    const scrap = logs.reduce((a, b) => a + b.scrapQty, 0);
    return {
      machine: m,
      downtimeMin: Math.round(down),
      plannedMin: Math.round(planned),
      good,
      scrap,
      ...oee({ plannedMin: planned, downtimeMin: down, totalUnits: good + scrap, goodUnits: good, idealMinPerUnit: m.minutesPerUnit }),
    };
  });
}
