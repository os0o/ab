import Link from "next/link";
import Shell from "@/components/Shell";
import ProfileSvg from "@/components/ProfileSvg";
import ActionButton from "@/components/ActionButton";
import ProductionForm from "./ProductionForm";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { setMachineStatusAction, startWorkOrderAction } from "@/app/actions";
import { fmt, MACHINE_STATUS_COLORS, MACHINE_STATUS_LABELS, PRIORITY_LABELS } from "@/lib/labels";
import type { ColoredSide, Segment, SlitPattern } from "@/lib/calc";

export default async function OperatorPage({ searchParams }: { searchParams: Promise<{ machine?: string }> }) {
  const user = await requireUser(["OPERATOR", "PRODUCTION_MANAGER"]);
  const [machines, reasons] = await Promise.all([prisma.machine.findMany({ orderBy: { id: "asc" } }), prisma.scrapReason.findMany({ orderBy: { name: "asc" } })]);
  const sp = await searchParams;
  const machineId = Number(sp.machine) || user.machineId || machines[0]?.id;
  const machine = machines.find((m) => m.id === machineId);
  const wos = machine
    ? await prisma.workOrder.findMany({
        where: { machineId: machine.id, status: { not: "DONE" }, order: { status: { in: ["APPROVED", "IN_PRODUCTION"] } } },
        include: { order: { include: { customer: true } }, line: true },
      })
    : [];
  wos.sort(
    (a, b) =>
      (a.status === "IN_PROGRESS" ? 0 : 1) - (b.status === "IN_PROGRESS" ? 0 : 1) ||
      a.order.priority - b.order.priority ||
      (a.order.dueDate?.getTime() ?? Infinity) - (b.order.dueDate?.getTime() ?? Infinity) ||
      a.id - b.id,
  );
  const blocked = new Set<number>();
  for (const w of wos.filter((x) => x.sequence > 1)) {
    const n = await prisma.workOrder.count({ where: { orderId: w.orderId, sequence: { lt: w.sequence }, status: { not: "DONE" } } });
    if (n) blocked.add(w.id);
  }

  return (
    <Shell user={user}>
      <div className="flex flex-wrap gap-2">
        {machines.map((m) => (
          <Link key={m.id} href={`/operator?machine=${m.id}`} className={m.id === machineId ? "btn-primary" : "btn-secondary"}>
            <span className={`me-1 inline-block h-2 w-2 rounded-full ${MACHINE_STATUS_COLORS[m.status]}`} />
            {m.name}
          </Link>
        ))}
      </div>
      {machine && (
        <section className="card flex flex-wrap items-center gap-3">
          <h1 className="h1">{machine.name}</h1>
          <span className={`badge text-white ${MACHINE_STATUS_COLORS[machine.status]}`}>{MACHINE_STATUS_LABELS[machine.status]}</span>
          <span className="text-sm text-slate-500">{wos.length} أمر شغل في الطابور</span>
          <div className="ms-auto flex gap-2">
            {machine.status !== "BREAKDOWN" && (
              <Link href="/maintenance" className="btn-danger">
                بلاغ عطل
              </Link>
            )}
            {machine.status !== "MAINTENANCE" && (
              <ActionButton action={setMachineStatusAction.bind(null, machine.id, "MAINTENANCE")} label="صيانة" className="btn-secondary" />
            )}
            {(machine.status === "BREAKDOWN" || machine.status === "MAINTENANCE") && (
              <Link href="/maintenance" className="btn-secondary">
                طلب الصيانة المفتوح
              </Link>
            )}
          </div>
        </section>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {wos.map((w) => {
          const d = (w.line?.data ?? {}) as Record<string, unknown>;
          const slit = w.data as unknown as (SlitPattern & { materialKey: string }) | null;
          return (
            <div key={w.id} className={`card space-y-2 ${w.status === "IN_PROGRESS" ? "border-2 border-amber-400" : ""}`}>
              <div className="flex items-center gap-2 text-sm">
                <span className="font-mono font-bold" dir="ltr">{w.order.number}</span>
                <span>{w.order.customer.name}</span>
                <span className={w.order.priority === 1 ? "badge bg-red-100 text-red-700" : "badge bg-slate-100"}>{PRIORITY_LABELS[w.order.priority]}</span>
                {w.order.dueDate && <span className="text-slate-500">تسليم {w.order.dueDate.toLocaleDateString("en-GB")}</span>}
              </div>
              {Array.isArray(d.segments) && <ProfileSvg segments={d.segments as Segment[]} coloredSide={d.coloredSide as ColoredSide | undefined} height={200} />}
              {slit?.strips && (
                <div className="text-sm">
                  <div>{slit.materialKey.replaceAll("|", " / ")} · لفة عرض {slit.coilWidthMm} مم</div>
                  <div className="font-mono text-lg" dir="ltr">
                    {slit.strips.join(" + ")}
                  </div>
                  <div>طول التشغيل {fmt(slit.runLengthM)} م</div>
                </div>
              )}
              <div className="text-lg font-semibold">{w.description}</div>
              {w.line && (
                <div className="text-sm text-slate-600">
                  {w.line.materialName} · {w.line.thicknessMm} مم · {w.line.color} · عرض الفرد {fmt(w.line.stripWidthMm)} مم
                </div>
              )}
              <div className="text-sm">
                المنتج {w.producedQty} من {w.plannedQty} · التالف {w.scrapQty}
              </div>
              {w.status === "PENDING" &&
                (blocked.has(w.id) ? (
                  <div className="text-sm text-amber-700">بانتظار انتهاء التشريح</div>
                ) : (
                  <ActionButton action={startWorkOrderAction.bind(null, w.id)} label="ابدأ التشغيل" />
                ))}
              {w.status === "IN_PROGRESS" && <ProductionForm woId={w.id} remaining={Math.max(0, w.plannedQty - w.producedQty)} reasons={reasons} />}
            </div>
          );
        })}
        {machine && !wos.length && <div className="card text-center text-slate-400">لا توجد أعمال لهذه الماكينة الآن</div>}
      </div>
    </Shell>
  );
}
