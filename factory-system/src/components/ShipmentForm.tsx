"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createShipmentAction } from "@/app/shipActions";
import { lengthFit, planTrucks, type TruckType } from "@/lib/calc/shipping";

export type ShipFormLine = {
  lineId: number;
  mark: string;
  title: string;
  lengthMm: number;
  unitKg: number;
  ready: number;
  seq: number;
};

const nf = (n: number, d = 0) => new Intl.NumberFormat("en-US", { maximumFractionDigits: d }).format(n);

export default function ShipmentForm({ orderId, lines, trucks }: { orderId: number; lines: ShipFormLine[]; trucks: TruckType[] }) {
  const router = useRouter();
  const [truckIndex, setTruckIndex] = useState(0);
  const [plate, setPlate] = useState("");
  const [driverName, setDriverName] = useState("");
  const [driverPhone, setDriverPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [qty, setQty] = useState<Record<number, number>>({});
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const truck = trucks[truckIndex];
  const sorted = useMemo(() => [...lines].sort((a, b) => a.seq - b.seq || a.lineId - b.lineId), [lines]);

  const loadable = (l: ShipFormLine) => lengthFit(l.lengthMm, truck.bedMm) !== "too-long";
  const totalKg = sorted.reduce((a, l) => a + (qty[l.lineId] ?? 0) * l.unitKg, 0);
  const pct = truck.capacityKg ? (totalKg / truck.capacityKg) * 100 : 0;
  const over = totalKg > truck.capacityKg;
  const readyKg = sorted.reduce((a, l) => a + l.ready * l.unitKg, 0);
  const fullPlan = useMemo(
    () => planTrucks(sorted.filter(loadable).map((l) => ({ ...l, qty: l.ready })), truck.capacityKg),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sorted, truck],
  );
  const tooLong = sorted.filter((l) => l.ready > 0 && !loadable(l));

  const autoFill = () => {
    const first = fullPlan.trucks[0];
    const next: Record<number, number> = {};
    first?.items.forEach((i) => (next[i.lineId] = i.qty));
    setQty(next);
  };

  const submit = () =>
    start(async () => {
      setError("");
      const r = await createShipmentAction(orderId, {
        truckIndex,
        plate,
        driverName,
        driverPhone,
        notes,
        items: Object.entries(qty).map(([lineId, q]) => ({ lineId: Number(lineId), qty: q })),
      });
      if (!r.ok) setError(r.error);
      else if (r.id) router.push(`/shipments/${r.id}`);
    });

  return (
    <div className="space-y-5">
      <section className="card grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <label className="field">
          <span>نوع الشاحنة</span>
          <select className="input" value={truckIndex} onChange={(e) => setTruckIndex(Number(e.target.value))}>
            {trucks.map((t, i) => (
              <option key={t.code} value={i}>
                {t.name} · صندوق {nf(t.bedMm / 1000, 1)} م · {nf(t.capacityKg / 1000, 1)} طن
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>رقم اللوحة</span>
          <input className="input" value={plate} onChange={(e) => setPlate(e.target.value)} placeholder="أ ب ج 1234" />
        </label>
        <label className="field">
          <span>السائق</span>
          <input className="input" value={driverName} onChange={(e) => setDriverName(e.target.value)} />
        </label>
        <label className="field">
          <span>جوال السائق</span>
          <input className="input" dir="ltr" value={driverPhone} onChange={(e) => setDriverPhone(e.target.value)} placeholder="05xxxxxxxx" />
        </label>
        <label className="field">
          <span>ملاحظات</span>
          <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
      </section>

      <section className="card space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="section-title mb-0">البنود الجاهزة للتحميل</h2>
          <span className="text-sm text-slate-500">مرتبة حسب تسلسل التركيب في الموقع: القواعد ثم المدادات ثم الزنك ثم الفلاشنج</span>
          <div className="ms-auto flex gap-2">
            <button type="button" className="btn-secondary" onClick={autoFill} disabled={!fullPlan.trucks.length}>
              تعبئة تلقائية حتى الحمولة
            </button>
            <button type="button" className="btn-secondary" onClick={() => setQty({})}>
              تفريغ
            </button>
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 p-3 text-sm">
          الجاهز كله <b>{nf(readyKg)} كجم</b> ويحتاج{" "}
          <b>
            {fullPlan.trucks.length} × {truck.name}
          </b>
          {fullPlan.trucks.length > 0 && (
            <span className="text-slate-500"> ({fullPlan.trucks.map((t) => `${nf(t.kg)} كجم`).join(" + ")})</span>
          )}
          {tooLong.length > 0 && (
            <div className="mt-1 font-semibold text-red-700">
              أطول من صندوق {truck.name} بأكثر من متر: {tooLong.map((l) => l.mark).join("، ")}. اختر شاحنة أطول لها.
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>العلامة</th>
                <th>البند</th>
                <th>الطول مم</th>
                <th>وزن القطعة</th>
                <th>الجاهز</th>
                <th>الكمية المحملة</th>
                <th>الوزن كجم</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((l) => {
                const fit = lengthFit(l.lengthMm, truck.bedMm);
                const q = qty[l.lineId] ?? 0;
                return (
                  <tr key={l.lineId} className={l.ready === 0 ? "text-slate-400" : ""}>
                    <td>
                      <b dir="ltr">{l.mark}</b>
                    </td>
                    <td>{l.title}</td>
                    <td>
                      {nf(l.lengthMm)}
                      {fit === "overhang" && <span className="badge ms-1 bg-amber-100 text-amber-800">بروز، علّق علماً أحمر</span>}
                      {fit === "too-long" && <span className="badge ms-1 bg-red-100 text-red-700">أطول من الصندوق</span>}
                    </td>
                    <td>{nf(l.unitKg, 1)}</td>
                    <td>{l.ready}</td>
                    <td>
                      <input
                        className="input w-24"
                        type="number"
                        min={0}
                        max={l.ready}
                        disabled={l.ready === 0}
                        value={q || ""}
                        onChange={(e) => {
                          const v = Math.max(0, Math.min(l.ready, Math.round(Number(e.target.value) || 0)));
                          setQty((s) => ({ ...s, [l.lineId]: v }));
                        }}
                      />
                    </td>
                    <td>{q ? nf(q * l.unitKg, 1) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div>
          <div className="mb-1 flex justify-between text-sm">
            <span>
              حمولة الشاحنة: <b className={over ? "text-red-700" : ""}>{nf(totalKg)} كجم</b> من {nf(truck.capacityKg)}
            </span>
            <span>{nf(pct)}%</span>
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-slate-200">
            <div className={`h-full ${over ? "bg-red-500" : pct > 85 ? "bg-amber-500" : "bg-brand-600"}`} style={{ width: `${Math.min(100, pct)}%` }} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn-primary" onClick={submit} disabled={pending || over || totalKg <= 0}>
            {pending ? "…" : "إنشاء سند التسليم"}
          </button>
          {over && <span className="text-sm text-red-600">الحمولة أكبر من الشاحنة</span>}
          {error && <span className="text-sm text-red-600">{error}</span>}
        </div>
      </section>
    </div>
  );
}
