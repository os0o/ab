import { notFound } from "next/navigation";
import ProfileSvg from "@/components/ProfileSvg";
import LaserPartSvg from "@/components/LaserPartSvg";
import PrintButton from "@/components/PrintButton";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fmt, PRIORITY_LABELS } from "@/lib/labels";
import type { ColoredSide, Segment, SlitPattern, LaserPart } from "@/lib/calc";

// ورقة شغل لكل ماكينة: الرسم بالأبعاد، الطول، العدد
export default async function PrintPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const id = Number((await params).id);
  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      customer: true,
      lines: { orderBy: { position: "asc" } },
      workOrders: { include: { machine: true, line: true }, orderBy: [{ sequence: "asc" }, { id: "asc" }] },
    },
  });
  if (!order) notFound();

  const groups = new Map<string, typeof order.workOrders>();
  for (const w of order.workOrders) groups.set(w.machine.name, [...(groups.get(w.machine.name) ?? []), w]);

  const Header = ({ title }: { title: string }) => (
    <div className="mb-3 flex items-center justify-between border-b-2 border-black pb-2">
      <div className="text-lg font-bold">{title}</div>
      <div className="text-sm">
        أوردر <b className="font-mono" dir="ltr">{order.number}</b> · {order.customer.name} · {order.project} · تسليم {order.dueDate?.toLocaleDateString("en-GB") ?? "—"} ·{" "}
        {PRIORITY_LABELS[order.priority]}
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6 bg-white p-6">
      <div className="no-print flex gap-2">
        <PrintButton />
        {!order.workOrders.length && <span className="text-sm text-amber-700">الأوردر لم يُعتمد بعد: هذه معاينة للبنود فقط</span>}
      </div>

      {!order.workOrders.length && (
        <section>
          <Header title="معاينة البنود" />
          <LinesGrid lines={order.lines.map((l) => ({ line: l, qty: l.quantity }))} />
        </section>
      )}

      {[...groups].map(([machine, wos]) => (
        <section key={machine} style={{ breakAfter: "page" }}>
          <Header title={`ورقة شغل: ${machine}`} />
          {wos[0].machine.kind === "SLITTER" ? (
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border p-1">#</th>
                  <th className="border p-1">اللفة</th>
                  <th className="border p-1">الشرائح (مم)</th>
                  <th className="border p-1">طول التشغيل م</th>
                  <th className="border p-1">الهالك</th>
                  <th className="border p-1">تم ✓</th>
                </tr>
              </thead>
              <tbody>
                {wos.map((w, i) => {
                  const p = w.data as unknown as SlitPattern & { materialKey: string };
                  return (
                    <tr key={w.id}>
                      <td className="border p-1">{i + 1}</td>
                      <td className="border p-1">
                        {p.materialKey.replaceAll("|", " / ")} · عرض {p.coilWidthMm}
                      </td>
                      <td className="border p-1 font-mono" dir="ltr">
                        {p.strips.join(" + ")}
                      </td>
                      <td className="border p-1">{fmt(p.runLengthM)}</td>
                      <td className="border p-1">{fmt(p.wasteMm)} مم</td>
                      <td className="border p-1" />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <LinesGrid lines={wos.filter((w) => w.line).map((w) => ({ line: w.line!, qty: w.plannedQty }))} />
          )}
          <div className="mt-6 flex justify-between text-sm">
            <span>المشغل: ____________</span>
            <span>البداية: ________</span>
            <span>النهاية: ________</span>
            <span>التالف: ________</span>
          </div>
        </section>
      ))}
    </div>
  );
}

type L = { id: number; position: number; title: string; materialName: string; thicknessMm: number; color: string; lengthMm: number; stripWidthMm: number; bends: number; weightKg: number; data: unknown };

function LinesGrid({ lines }: { lines: { line: L; qty: number }[] }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {lines.map(({ line: l, qty }) => {
        const d = l.data as Record<string, unknown>;
        return (
          <div key={l.id} className="card">
            {Array.isArray(d.segments) && <ProfileSvg segments={d.segments as Segment[]} coloredSide={d.coloredSide as ColoredSide | undefined} height={200} />}
            {d.laser ? <LaserPartSvg part={d.laser as LaserPart} lengthMm={l.lengthMm} height={200} /> : null}
            <div className="mt-2 text-sm">
              <div className="font-bold">
                {l.position}. {l.title}
              </div>
              <div>
                {l.materialName} · {l.thicknessMm} مم · {l.color}
              </div>
              <div className="text-base">
                الطول <b>{l.lengthMm}</b> مم · العدد <b>{qty}</b>
              </div>
              <div>
                {d.laser ? `قص ${fmt(((d.cutLengthMm as number) * qty) / 1000)} م · ${(d.pierces as number) * qty} ثقب` : `عرض الفرد ${fmt(l.stripWidthMm)} مم`} {l.bends > 0 && `· ${l.bends} ثنيات`} · {fmt(l.weightKg, 1)} كجم
              </div>
              {d.coloredSide ? <div className="text-xs text-blue-700">الخط الأزرق المتقطع = الوجه الملون</div> : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
