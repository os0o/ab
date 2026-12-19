import Link from "next/link";
import Shell from "@/components/Shell";
import ActionButton from "@/components/ActionButton";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { setMachineStatusAction } from "@/app/actions";
import { MACHINE_STATUS_COLORS, MACHINE_STATUS_LABELS } from "@/lib/labels";
import { MACHINE_LABELS } from "@/lib/calc";

export default async function MachinesPage() {
  const user = await requireUser(["OPERATOR", "PRODUCTION_MANAGER"]);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const machines = await prisma.machine.findMany({
    orderBy: { id: "asc" },
    include: { workOrders: { where: { status: { not: "DONE" }, order: { status: { in: ["APPROVED", "IN_PRODUCTION"] } } }, select: { status: true } } },
  });
  const logs = await prisma.productionLog.groupBy({
    by: ["workOrderId"],
    where: { createdAt: { gte: today } },
    _sum: { goodQty: true, scrapQty: true },
  });
  const woMachine = new Map(
    (await prisma.workOrder.findMany({ where: { id: { in: logs.map((l) => l.workOrderId) } }, select: { id: true, machineId: true } })).map((w) => [w.id, w.machineId]),
  );
  const todayBy = new Map<number, { good: number; scrap: number }>();
  for (const l of logs) {
    const m = woMachine.get(l.workOrderId)!;
    const e = todayBy.get(m) ?? { good: 0, scrap: 0 };
    e.good += l._sum.goodQty ?? 0;
    e.scrap += l._sum.scrapQty ?? 0;
    todayBy.set(m, e);
  }
  return (
    <Shell user={user}>
      <h1 className="h1">المكائن</h1>
      <div className="grid gap-3 md:grid-cols-3">
        {machines.map((m) => {
          const t = todayBy.get(m.id) ?? { good: 0, scrap: 0 };
          return (
            <div key={m.id} className="card space-y-2">
              <div className="flex items-center gap-2">
                <span className={`h-3 w-3 rounded-full ${MACHINE_STATUS_COLORS[m.status]}`} />
                <Link href={`/operator?machine=${m.id}`} className="text-lg font-bold underline">
                  {m.name}
                </Link>
                <span className="ms-auto text-sm">{MACHINE_STATUS_LABELS[m.status]}</span>
              </div>
              <div className="text-sm text-slate-600">
                {MACHINE_LABELS[m.kind]} · كود {m.code}
                {m.maxLengthMm ? ` · أقصى طول ${m.maxLengthMm} مم` : ""}
                {m.maxThickMm ? ` · أقصى سماكة ${m.maxThickMm} مم` : ""}
              </div>
              <div className="text-sm">
                بالطابور: <b>{m.workOrders.length}</b> · جاري: <b>{m.workOrders.filter((w) => w.status === "IN_PROGRESS").length}</b>
              </div>
              <div className="text-sm">
                إنتاج اليوم: <b>{t.good}</b> سليم · <b className="text-red-600">{t.scrap}</b> تالف
              </div>
              <div className="flex gap-2">
                {(["IDLE", "BREAKDOWN", "MAINTENANCE"] as const)
                  .filter((s) => s !== m.status)
                  .map((s) => (
                    <ActionButton key={s} action={setMachineStatusAction.bind(null, m.id, s)} label={MACHINE_STATUS_LABELS[s]} className="btn-secondary py-1" />
                  ))}
              </div>
            </div>
          );
        })}
      </div>
    </Shell>
  );
}
