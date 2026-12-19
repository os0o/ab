import Link from "next/link";
import Shell from "@/components/Shell";
import ActionButton from "@/components/ActionButton";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { setMachineStatusAction } from "@/app/actions";
import { MACHINE_STATUS_COLORS, MACHINE_STATUS_LABELS } from "@/lib/labels";
import { MACHINE_LABELS } from "@/lib/calc";
import { machineOee } from "@/lib/oeeData";
import { getCalendar } from "@/lib/pricing";
import { fmt } from "@/lib/labels";

export default async function MachinesPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const user = await requireUser(["OPERATOR", "PRODUCTION_MANAGER", "TECHNICIAN"]);
  const days = Math.min(90, Math.max(1, Number((await searchParams).days) || 7));
  const oeeRows = await machineOee(new Date(Date.now() - days * 86400000), new Date(), await getCalendar());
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
      <section className="card overflow-x-auto">
        <div className="mb-2 flex flex-wrap items-center gap-3">
          <h2 className="font-bold">مؤشر الفعالية الكلية OEE</h2>
          <form className="flex items-center gap-2 text-sm">
            آخر
            <select name="days" defaultValue={days} className="input w-24">
              {[1, 7, 30, 90].map((d) => (
                <option key={d} value={d}>
                  {d} يوم
                </option>
              ))}
            </select>
            <button className="btn-secondary">عرض</button>
          </form>
          <span className="text-xs text-slate-500">OEE = التوافر (وقت الدوام بدون أعطال وصيانة) × الأداء (الإنتاج الفعلي مقابل زمن الوحدة القياسي) × الجودة (السليم من الإجمالي)</span>
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>الماكينة</th>
              <th>التوقف (ساعة)</th>
              <th>الإنتاج</th>
              <th>التوافر</th>
              <th>الأداء</th>
              <th>الجودة</th>
              <th>OEE</th>
            </tr>
          </thead>
          <tbody>
            {oeeRows.map((r) => (
              <tr key={r.machine.id}>
                <td>{r.machine.name}</td>
                <td>{fmt(r.downtimeMin / 60, 1)}</td>
                <td>
                  {r.good} سليم / {r.scrap} تالف
                </td>
                <td>{r.availability}%</td>
                <td>{r.performance}%</td>
                <td>{r.good + r.scrap ? `${r.quality}%` : "—"}</td>
                <td className={`font-bold ${r.oee >= 60 ? "text-green-700" : r.oee >= 40 ? "text-amber-600" : "text-red-600"}`}>{r.good + r.scrap ? `${r.oee}%` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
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
