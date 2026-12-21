import Link from "next/link";
import { notFound } from "next/navigation";
import Shell from "@/components/Shell";
import ActionButton from "@/components/ActionButton";
import ProfileSvg from "@/components/ProfileSvg";
import LaserPartSvg from "@/components/LaserPartSvg";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { approveOrderAction, cancelOrderAction } from "@/app/actions";
import { getShipLines } from "@/lib/shipping";
import { orderCosts } from "@/lib/costing";
import CostCard from "@/components/CostCard";
import { SHIPMENT_STATUS_COLORS, SHIPMENT_STATUS_LABELS } from "@/lib/shipLabels";
import { fmt, LINE_TYPE_LABELS, ORDER_STATUS_COLORS, ORDER_STATUS_LABELS, PRIORITY_LABELS, WO_STATUS_LABELS } from "@/lib/labels";
import { MACHINE_LABELS, type ColoredSide, type Segment, type SlitPattern, type LaserPart } from "@/lib/calc";
import type { MaterialNeed } from "@/lib/orders";

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser(["SALES", "PRODUCTION_MANAGER", "STOREKEEPER"]);
  const id = Number((await params).id);
  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      customer: true,
      createdBy: true,
      lines: { orderBy: { position: "asc" } },
      workOrders: { include: { machine: true }, orderBy: [{ sequence: "asc" }, { id: "asc" }] },
      reservations: { where: { released: false }, include: { coil: true } },
      shipments: { include: { items: true }, orderBy: { id: "asc" } },
    },
  });
  if (!order) notFound();
  const shipLines = await getShipLines(id);
  const cost = isMgrRole(user.role) && order.status !== "DRAFT" && order.status !== "CANCELLED" ? (await orderCosts([id])).get(id) : undefined;
  const shipById = new Map(shipLines.map((l) => [l.lineId, l]));
  const canShip = (isMgrRole(user.role) || user.role === "STOREKEEPER") && ["APPROVED", "IN_PRODUCTION", "COMPLETED"].includes(order.status);
  const readyKg = shipLines.reduce((a, l) => a + l.ready * l.unitKg, 0);
  const shippedKg = shipLines.reduce((a, l) => a + l.shipped * l.unitKg, 0);
  const deliveredKg = shipLines.reduce((a, l) => a + l.delivered * l.unitKg, 0);
  const isMgr = user.role === "ADMIN" || user.role === "PRODUCTION_MANAGER";
  const canEdit = order.status === "DRAFT" && (isMgr || user.role === "SALES");
  const needs = (order.materialNeeds as unknown as MaterialNeed[] | null) ?? [];
  const totalKg = order.lines.reduce((a, b) => a + b.weightKg, 0);
  const slits = order.workOrders.filter((w) => w.machine.kind === "SLITTER");
  const forms = order.workOrders.filter((w) => w.machine.kind !== "SLITTER");
  const done = order.workOrders.filter((w) => w.status === "DONE").length;

  return (
    <Shell user={user}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="h1">أوردر <bdi dir="ltr">{order.number}</bdi></h1>
        <span className={`badge ${ORDER_STATUS_COLORS[order.status]}`}>{ORDER_STATUS_LABELS[order.status]}</span>
        <div className="ms-auto flex flex-wrap gap-2">
          {canEdit && (
            <Link href={`/orders/${id}/edit`} className="btn-secondary">
              تعديل
            </Link>
          )}
          {isMgr && order.status === "DRAFT" && (
            <ActionButton action={approveOrderAction.bind(null, id)} label="اعتماد وإرسال للإنتاج" />
          )}
          {(isMgr || user.role === "SALES") && (
            <Link href={`/orders/${id}/quote`} className="btn-secondary" target="_blank">
              عرض سعر
            </Link>
          )}
          <Link href={`/orders/${id}/print`} className="btn-secondary" target="_blank">
            طباعة أوراق الشغل
          </Link>
          {order.workOrders.length > 0 && (
            <Link href={`/orders/${id}/labels`} className="btn-secondary" target="_blank">
              ملصقات الربطات
            </Link>
          )}
          {canShip && readyKg > 0 && (
            <Link href={`/orders/${id}/ship`} className="btn-primary">
              سند تحميل جديد
            </Link>
          )}
          {isMgr && ["DRAFT", "APPROVED", "IN_PRODUCTION"].includes(order.status) && (
            <ActionButton action={cancelOrderAction.bind(null, id)} label="إلغاء الأوردر" confirmLabel="اضغط مرة أخرى للتأكيد" className="btn-danger" />
          )}
        </div>
      </div>

      <section className="card grid gap-2 text-sm md:grid-cols-4">
        <div>العميل: <b>{order.customer.name}</b> {order.customer.phone && <span dir="ltr">({order.customer.phone})</span>}</div>
        <div>المشروع: <b>{order.project || "—"}</b></div>
        <div>التسليم: <b>{order.dueDate?.toLocaleDateString("en-GB") ?? "—"}</b></div>
        <div>الأولوية: <b>{PRIORITY_LABELS[order.priority]}</b></div>
        <div>أنشأه: {order.createdBy.name}</div>
        <div>الوزن الإجمالي: <b>{fmt(totalKg, 2)} كجم</b></div>
        <div>الإنجاز: <b>{order.workOrders.length ? `${done} من ${order.workOrders.length} أوامر شغل` : "لم يُعتمد بعد"}</b></div>
        {order.notes && <div className="md:col-span-4">ملاحظات: {order.notes}</div>}
      </section>

      {order.workOrders.length > 0 && (
        <section className="card">
          <div className="mb-2 flex flex-wrap items-center gap-3">
            <h2 className="font-bold">التحميل والتسليم</h2>
            <span className="text-sm text-slate-500">
              جاهز في الساحة <b>{fmt(readyKg)}</b> كجم · محمّل <b>{fmt(shippedKg)}</b> كجم · مستلم عند العميل <b>{fmt(deliveredKg)}</b> من {fmt(totalKg)} كجم
            </span>
          </div>
          <div className="mb-3 h-2.5 overflow-hidden rounded-full bg-slate-200" title="مستلم / محمّل / جاهز">
            <div className="flex h-full">
              <div className="bg-emerald-600" style={{ width: `${totalKg ? (deliveredKg / totalKg) * 100 : 0}%` }} />
              <div className="bg-blue-500" style={{ width: `${totalKg ? ((shippedKg - deliveredKg) / totalKg) * 100 : 0}%` }} />
              <div className="bg-amber-400" style={{ width: `${totalKg ? (readyKg / totalKg) * 100 : 0}%` }} />
            </div>
          </div>
          {order.shipments.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {order.shipments.map((s) => (
                <Link key={s.id} href={`/shipments/${s.id}`} className="rounded-xl border border-slate-200 px-3 py-2 text-sm hover:border-brand-500">
                  <b dir="ltr">{s.number}</b> · {s.truckName} · {fmt(s.items.reduce((a, i) => a + i.kg, 0))} كجم{" "}
                  <span className={`badge ${SHIPMENT_STATUS_COLORS[s.status]}`}>{SHIPMENT_STATUS_LABELS[s.status]}</span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="text-sm text-slate-500">لم تخرج أي شاحنة بعد.</div>
          )}
        </section>
      )}

      {cost && <CostCard orderId={id} cost={cost} salePrice={order.salePrice} canEditPrice />}

      {needs.length > 0 && (
        <section className="card">
          <h2 className="mb-2 font-bold">المواد المطلوبة من المخزن</h2>
          <table className="table">
            <thead>
              <tr>
                <th>المادة</th>
                <th>السماكة</th>
                <th>اللون</th>
                <th>عرض اللفة</th>
                <th>المطلوب كجم</th>
                <th>المحجوز كجم</th>
                <th>الحالة</th>
              </tr>
            </thead>
            <tbody>
              {needs.map((n) => {
                const short = n.requiredKg - n.reservedKg;
                return (
                  <tr key={n.key}>
                    <td>{n.materialName}</td>
                    <td>{n.thicknessMm}</td>
                    <td>{n.color}</td>
                    <td>{n.widthMm ?? "حسب خطة التشريح"}</td>
                    <td>{fmt(n.requiredKg)}</td>
                    <td>{fmt(n.reservedKg)}</td>
                    <td>{short > 0.5 ? <span className="font-bold text-red-600">نقص {fmt(short)} كجم</span> : <span className="text-green-700">متوفر ومحجوز</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {order.reservations.length > 0 && (
            <div className="mt-2 text-xs text-slate-500">
              اللفات المحجوزة: {order.reservations.map((r) => `${r.coil.code} (${fmt(r.kg)} كجم)`).join("، ")}
            </div>
          )}
        </section>
      )}

      {slits.length > 0 && (
        <section className="card">
          <h2 className="mb-2 font-bold">خطة التشريح</h2>
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>الوصف</th>
                <th>توزيع الشرائح على اللفة</th>
                <th>طول التشغيل م</th>
                <th>الهالك</th>
                <th>الحالة</th>
              </tr>
            </thead>
            <tbody>
              {slits.map((w, i) => {
                const p = w.data as unknown as SlitPattern;
                return (
                  <tr key={w.id}>
                    <td>{i + 1}</td>
                    <td className="text-xs">{w.description}</td>
                    <td>
                      <SlitBar p={p} />
                    </td>
                    <td>{fmt(p.runLengthM)}</td>
                    <td>
                      {fmt(p.wasteMm)} مم ({p.wastePct}%)
                    </td>
                    <td>{WO_STATUS_LABELS[w.status]}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="font-bold">البنود</h2>
        {order.lines.map((l) => {
          const d = l.data as Record<string, unknown>;
          const wos = forms.filter((w) => w.lineId === l.id);
          return (
            <div key={l.id} className="card grid gap-4 md:grid-cols-[260px_1fr]">
              <div>
                {Array.isArray(d.segments) ? (
                  <ProfileSvg segments={d.segments as Segment[]} coloredSide={d.coloredSide as ColoredSide | undefined} height={180} />
                ) : d.laser ? (
                  <LaserPartSvg part={d.laser as LaserPart} lengthMm={l.lengthMm} height={180} />
                ) : (
                  <div className="flex h-24 items-center justify-center rounded bg-slate-50 text-slate-400">{LINE_TYPE_LABELS[l.type]}</div>
                )}
              </div>
              <div className="space-y-1 text-sm">
                <div className="text-base font-semibold">
                  {shipById.get(l.id) && order.workOrders.length > 0 && (
                    <span className="badge me-2 bg-steel-900 text-white" dir="ltr">
                      {shipById.get(l.id)!.mark}
                    </span>
                  )}
                  {l.position}. {l.title} <span className="text-sm font-normal text-slate-500">({LINE_TYPE_LABELS[l.type]})</span>
                </div>
                <div>
                  {l.materialName} · {l.thicknessMm} مم · {l.color}
                </div>
                <div>
                  الطول <b>{l.lengthMm}</b> مم × العدد <b>{l.quantity}</b>
                </div>
                <div>
                  عرض الفرد <b>{fmt(l.stripWidthMm)}</b> مم {l.bends > 0 && <>· الثنيات <b>{l.bends}</b></>} · الوزن <b>{fmt(l.weightKg, 2)}</b> كجم
                  {typeof d.coveredM2 === "number" && <> · المساحة المغطاة <b>{fmt(d.coveredM2 as number, 2)}</b> م²</>}
                  {typeof d.cutLengthMm === "number" && (
                    <>
                      {" "}· قص <b>{fmt(((d.cutLengthMm as number) * l.quantity) / 1000)}</b> م · ثقب <b>{(d.pierces as number) * l.quantity}</b> · من اللوح <b>{fmt(d.grossKg as number, 1)}</b> كجم
                    </>
                  )}
                </div>
                <div>
                  القسم: <b>{MACHINE_LABELS[l.machineKind]}</b>
                </div>
                {shipById.get(l.id) && shipById.get(l.id)!.shipped > 0 && (
                  <div className="text-slate-600">
                    محمّل {shipById.get(l.id)!.shipped} من {l.quantity} · مستلم {shipById.get(l.id)!.delivered}
                  </div>
                )}
                {wos.map((w) => (
                  <div key={w.id} className="text-slate-600">
                    أمر شغل على {w.machine.name}: {WO_STATUS_LABELS[w.status]} · منتج {w.producedQty}/{w.plannedQty} · تالف {w.scrapQty}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </section>
    </Shell>
  );
}

function isMgrRole(role: string) {
  return role === "ADMIN" || role === "PRODUCTION_MANAGER";
}

function SlitBar({ p }: { p: SlitPattern }) {
  return (
    <div className="flex h-6 w-72 overflow-hidden rounded border border-slate-400 text-[10px]" dir="ltr">
      {p.strips.map((s, i) => (
        <div
          key={i}
          className="flex items-center justify-center border-e border-white bg-blue-500 text-white"
          style={{ width: `${(s / p.coilWidthMm) * 100}%` }}
          title={`${s} مم`}
        >
          {s}
        </div>
      ))}
      <div className="flex-1 bg-red-200" title="هالك" />
    </div>
  );
}
