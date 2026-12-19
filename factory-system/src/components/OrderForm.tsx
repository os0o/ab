"use client";
// صفحة تنزيل الأوردر: رأس الأوردر + بنود (طعاجة مرسومة، مسحوب، زنك، تشريح) مع حساب لحظي
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { BendSettings, ColoredSide, CorrugatedProfileDef, LaserPart, LaserShape, PurlinShape, Segment } from "@/lib/calc";
import { LASER_SHAPE_LABELS, laserPart, MACHINE_LABELS, nestOnPlate, purlinSegments } from "@/lib/calc";
import LaserPartSvg from "./LaserPartSvg";
import { computeLine, LineInput } from "@/lib/lines";
import { fmt, LINE_TYPE_LABELS } from "@/lib/labels";
import ProfileEditor, { Template } from "./ProfileEditor";
import ProfileSvg from "./ProfileSvg";
import HangarWizard from "./HangarWizard";
import type { GeneratedLine } from "@/lib/calc";
import { saveOrderAction, saveTemplateAction } from "@/app/actions";

type CutRow = { lengthMm: number; quantity: number };

export type DraftLine = {
  key: string;
  type: LineInput["type"];
  title: string;
  materialName: string;
  thicknessMm: number;
  color: string;
  // BRAKE / SLITTING: طول وعدد واحد
  lengthMm: number;
  quantity: number;
  segments: Segment[];
  coloredSide: ColoredSide;
  purlin: { shape: PurlinShape; web: number; flange: number; lip: number };
  profileCode: string;
  stripWidthMm: number;
  // PURLIN / CORRUGATED: قائمة أطوال
  cuts: CutRow[];
  // LASER
  laser: LaserPart;
};

export const DEFAULT_LASER: LaserPart = { shape: "RECT", widthMm: 300, lengthMm: 400, holes: 4, holeDiaMm: 22, innerDiaMm: 0, snipMm: 20 };
const PLATES = [
  [1250, 2500],
  [1500, 3000],
  [1500, 6000],
  [2000, 6000],
] as const;

export type OrderHeader = {
  customerName: string;
  customerPhone: string;
  project: string;
  dueDate: string;
  priority: number;
  notes: string;
};

type Props = {
  orderId?: number;
  initialHeader?: OrderHeader;
  initialLines?: DraftLine[];
  materials: { name: string; densityKgM3: number }[];
  colors: string[];
  thicknesses: number[];
  profiles: CorrugatedProfileDef[];
  templates: Template[];
  bend: BendSettings;
  customers: string[];
};

let seq = 0;
const newKey = () => `l${Date.now()}_${seq++}`;

export function blankLine(type: LineInput["type"], prev?: DraftLine, defaults?: { material: string; color: string; thickness: number; profile: string; plateMaterial?: string }): DraftLine {
  return {
    key: newKey(),
    type,
    title: "",
    materialName: (type === "LASER" ? defaults?.plateMaterial : undefined) ?? prev?.materialName ?? defaults?.material ?? "",
    thicknessMm: type === "LASER" ? (prev?.type === "LASER" ? prev.thicknessMm : 12) : (prev?.thicknessMm ?? defaults?.thickness ?? 0.5),
    color: prev?.color ?? defaults?.color ?? "",
    lengthMm: type === "SLITTING" ? 1000 : type === "LASER" ? 400 : 3000,
    quantity: 1,
    segments: [],
    coloredSide: "left",
    purlin: { shape: "C", web: 200, flange: 70, lip: 20 },
    profileCode: defaults?.profile ?? "",
    stripWidthMm: 300,
    cuts: [{ lengthMm: 6000, quantity: 1 }],
    laser: { ...DEFAULT_LASER },
  };
}

/** تحويل بند المسودة إلى بنود إدخال (قائمة الأطوال تتحول لعدة بنود) */
export function expandLine(d: DraftLine): LineInput[] {
  const common = { materialName: d.materialName, thicknessMm: Number(d.thicknessMm), color: d.color, title: d.title };
  switch (d.type) {
    case "BRAKE":
      return [{ ...common, type: "BRAKE", lengthMm: d.lengthMm, quantity: d.quantity, segments: d.segments, coloredSide: d.coloredSide }];
    case "SLITTING":
      return [{ ...common, type: "SLITTING", lengthMm: d.lengthMm, quantity: d.quantity, stripWidthMm: d.stripWidthMm }];
    case "PURLIN":
      return d.cuts.map((c) => ({ ...common, type: "PURLIN", lengthMm: c.lengthMm, quantity: c.quantity, purlin: d.purlin }));
    case "CORRUGATED":
      return d.cuts.map((c) => ({ ...common, type: "CORRUGATED", lengthMm: c.lengthMm, quantity: c.quantity, profileCode: d.profileCode }));
    case "LASER":
      return [{ ...common, type: "LASER", lengthMm: d.lengthMm, quantity: d.quantity, laser: { ...d.laser, lengthMm: d.lengthMm } }];
  }
}

export default function OrderForm(props: Props) {
  const router = useRouter();
  const defaults = {
    material: props.materials[0]?.name ?? "",
    color: props.colors[0] ?? "",
    thickness: props.thicknesses[0] ?? 0.5,
    profile: props.profiles[0]?.code ?? "",
    plateMaterial: props.materials.find((m) => m.name.includes("أسود"))?.name,
  };
  const [header, setHeader] = useState<OrderHeader>(
    props.initialHeader ?? { customerName: "", customerPhone: "", project: "", dueDate: "", priority: 2, notes: "" },
  );
  const [lines, setLines] = useState<DraftLine[]>(props.initialLines ?? []);
  const [openKey, setOpenKey] = useState<string | null>(props.initialLines?.[0]?.key ?? null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [wizard, setWizard] = useState(!props.orderId && !props.initialLines?.length);

  const ctx = useMemo(() => {
    const dens = new Map(props.materials.map((m) => [m.name, m.densityKgM3]));
    return { bend: props.bend, corrugatedProfiles: props.profiles, densityFor: (n: string) => dens.get(n) ?? 7850 };
  }, [props.bend, props.profiles, props.materials]);

  const results = useMemo(() => lines.map((l) => expandLine(l).map((i) => computeLine(i, ctx))), [lines, ctx]);

  const totals = useMemo(() => {
    let kg = 0;
    const byMachine = new Map<string, number>();
    for (const rs of results)
      for (const r of rs)
        if (r.ok) {
          kg += r.line.weightKg;
          byMachine.set(r.line.machineKind, (byMachine.get(r.line.machineKind) ?? 0) + r.line.quantity);
        }
    return { kg, byMachine };
  }, [results]);

  const update = (key: string, patch: Partial<DraftLine>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const add = (type: LineInput["type"]) => {
    const l = blankLine(type, lines[lines.length - 1], defaults);
    setLines((ls) => [...ls, l]);
    setOpenKey(l.key);
  };

  const addGenerated = (gen: GeneratedLine[], label: string) => {
    const out: DraftLine[] = gen.map((g) => {
      const b = blankLine(g.type, undefined, defaults);
      if (g.type === "PURLIN")
        return {
          ...b,
          title: `${g.title} - ${g.section.web}×${g.section.flange}×${g.section.lip}`,
          materialName: g.section.materialName,
          thicknessMm: g.section.thicknessMm,
          color: g.section.color,
          purlin: { shape: g.section.shape, web: g.section.web, flange: g.section.flange, lip: g.section.lip },
          cuts: g.cuts,
        };
      if (g.type === "LASER")
        return { ...b, title: g.title, materialName: g.materialName, thicknessMm: g.thicknessMm, color: g.color, laser: g.part, lengthMm: g.part.lengthMm, quantity: g.quantity };
      if (g.type === "CORRUGATED")
        return { ...b, title: g.title, materialName: g.sheet.materialName, thicknessMm: g.sheet.thicknessMm, color: g.sheet.color, profileCode: g.sheet.profileCode, cuts: g.cuts };
      return {
        ...b,
        title: g.title,
        materialName: g.flashing.materialName,
        thicknessMm: g.flashing.thicknessMm,
        color: g.flashing.color,
        segments: g.segments,
        lengthMm: g.lengthMm,
        quantity: g.quantity,
      };
    });
    setLines((ls) => [...ls, ...out]);
    setOpenKey(null);
    setWizard(false);
    setHeader((hd) => ({ ...hd, notes: hd.notes || label }));
  };

  const save = () => {
    setError("");
    const inputs = lines.flatMap(expandLine);
    start(async () => {
      const r = await saveOrderAction({ ...header, lines: inputs }, props.orderId);
      if (!r.ok) setError(r.error);
      else router.push(`/orders/${r.id}`);
    });
  };

  return (
    <div className="space-y-4">
      <section className="card grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <label className="field">
          <span>العميل *</span>
          <input className="input" list="customers" value={header.customerName} onChange={(e) => setHeader({ ...header, customerName: e.target.value })} />
          <datalist id="customers">
            {props.customers.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span>الجوال</span>
          <input className="input" dir="ltr" value={header.customerPhone} onChange={(e) => setHeader({ ...header, customerPhone: e.target.value })} />
        </label>
        <label className="field">
          <span>المشروع / الموقع</span>
          <input className="input" value={header.project} onChange={(e) => setHeader({ ...header, project: e.target.value })} />
        </label>
        <label className="field">
          <span>تاريخ التسليم</span>
          <input type="date" className="input" value={header.dueDate} onChange={(e) => setHeader({ ...header, dueDate: e.target.value })} />
        </label>
        <label className="field">
          <span>الأولوية</span>
          <select className="input" value={header.priority} onChange={(e) => setHeader({ ...header, priority: Number(e.target.value) })}>
            <option value={1}>عاجل</option>
            <option value={2}>عادي</option>
            <option value={3}>منخفض</option>
          </select>
        </label>
        <label className="field">
          <span>ملاحظات</span>
          <input className="input" value={header.notes} onChange={(e) => setHeader({ ...header, notes: e.target.value })} />
        </label>
      </section>

      {wizard ? (
        <HangarWizard materials={props.materials} colors={props.colors} profiles={props.profiles} onAdd={addGenerated} onClose={() => setWizard(false)} />
      ) : (
        <button type="button" className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand-500/40 bg-brand-50/50 py-4 font-semibold text-brand-700 transition hover:bg-brand-50" onClick={() => setWizard(true)}>
          🏗️ مولّد أوردر الهنجر: احسب كل المدادات والزنك والفلاشنج من مقاسات الهنجر
        </button>
      )}

      {lines.map((l, idx) => {
        const rs = results[idx] ?? [];
        const firstErr = rs.find((r) => !r.ok);
        const okLines = rs.flatMap((r) => (r.ok ? [r.line] : []));
        const open = openKey === l.key;
        const kg = okLines.reduce((a, b) => a + b.weightKg, 0);
        return (
          <section key={l.key} className="card">
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded bg-slate-800 px-2 py-0.5 text-sm text-white">{idx + 1}</span>
              <span className="font-semibold">{LINE_TYPE_LABELS[l.type]}</span>
              <span className="text-slate-600">{l.title || okLines[0]?.title}</span>
              {okLines[0] && (
                <span className="text-sm text-slate-500">
                  {MACHINE_LABELS[okLines[0].machineKind]} · {l.type === "LASER" ? `${okLines[0].quantity} قطعة` : `عرض الفرد ${fmt(okLines[0].stripWidthMm)} مم`} · {fmt(kg, 2)} كجم
                </span>
              )}
              {firstErr && !firstErr.ok && <span className="text-sm text-red-600">{firstErr.error}</span>}
              <div className="ms-auto flex gap-2">
                <button type="button" className="btn-secondary py-1" onClick={() => setOpenKey(open ? null : l.key)}>
                  {open ? "طي" : "تعديل"}
                </button>
                <button
                  type="button"
                  className="btn-secondary py-1"
                  onClick={() => {
                    const c = { ...structuredClone(l), key: newKey() };
                    setLines((ls) => [...ls.slice(0, idx + 1), c, ...ls.slice(idx + 1)]);
                    setOpenKey(c.key);
                  }}
                >
                  تكرار
                </button>
                <button type="button" className="btn-danger py-1" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
                  حذف
                </button>
              </div>
            </div>

            {!open && l.type === "LASER" && (
              <div className="mt-2 w-40">
                <LaserPartSvg part={l.laser} lengthMm={l.lengthMm} height={110} />
              </div>
            )}

            {!open && l.type === "BRAKE" && l.segments.length > 0 && (
              <div className="mt-2 max-w-xs">
                <ProfileSvg segments={l.segments} coloredSide={l.coloredSide} height={120} />
              </div>
            )}

            {open && (
              <div className="mt-4 space-y-4">
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <label className="field">
                    <span>الوصف (اختياري)</span>
                    <input className="input" value={l.title} onChange={(e) => update(l.key, { title: e.target.value })} />
                  </label>
                  <label className="field">
                    <span>المادة</span>
                    <select className="input" value={l.materialName} onChange={(e) => update(l.key, { materialName: e.target.value })}>
                      {props.materials.map((m) => (
                        <option key={m.name}>{m.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>السماكة مم</span>
                    <input
                      className="input"
                      type="number"
                      step="0.01"
                      min={0}
                      list="thicknesses"
                      value={l.thicknessMm}
                      onChange={(e) => update(l.key, { thicknessMm: Number(e.target.value) })}
                    />
                  </label>
                  <label className="field">
                    <span>اللون</span>
                    <input className="input" list="colors" value={l.color} onChange={(e) => update(l.key, { color: e.target.value })} />
                  </label>
                </div>

                {l.type === "BRAKE" && (
                  <>
                    <ProfileEditor
                      segments={l.segments}
                      coloredSide={l.coloredSide}
                      onChange={(segments, coloredSide) => update(l.key, { segments, coloredSide })}
                      templates={props.templates}
                      onSaveTemplate={saveTemplateAction}
                    />
                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                      <NumField label="طول القطعة مم" value={l.lengthMm} onChange={(v) => update(l.key, { lengthMm: v })} />
                      <NumField label="العدد" value={l.quantity} onChange={(v) => update(l.key, { quantity: v })} />
                      <Calc rs={rs} />
                    </div>
                  </>
                )}

                {l.type === "SLITTING" && (
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <NumField label="عرض الشريحة مم" value={l.stripWidthMm} onChange={(v) => update(l.key, { stripWidthMm: v })} />
                    <NumField label="الطول مم" value={l.lengthMm} onChange={(v) => update(l.key, { lengthMm: v })} />
                    <NumField label="العدد" value={l.quantity} onChange={(v) => update(l.key, { quantity: v })} />
                    <Calc rs={rs} />
                  </div>
                )}

                {l.type === "PURLIN" && (
                  <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_280px]">
                    <div className="space-y-3">
                      <div className="flex gap-2">
                        {(["C", "Z"] as const).map((s) => (
                          <button
                            key={s}
                            type="button"
                            className={l.purlin.shape === s ? "btn-primary" : "btn-secondary"}
                            onClick={() => update(l.key, { purlin: { ...l.purlin, shape: s } })}
                          >
                            {s === "C" ? "سي C" : "زد Z"}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-3 gap-3">
                        <NumField label="الارتفاع (الظهر) مم" value={l.purlin.web} onChange={(v) => update(l.key, { purlin: { ...l.purlin, web: v } })} />
                        <NumField label="الجناح مم" value={l.purlin.flange} onChange={(v) => update(l.key, { purlin: { ...l.purlin, flange: v } })} />
                        <NumField label="الشفة مم" value={l.purlin.lip} onChange={(v) => update(l.key, { purlin: { ...l.purlin, lip: v } })} />
                      </div>
                      <CutList cuts={l.cuts} onChange={(cuts) => update(l.key, { cuts })} />
                      <Calc rs={rs} />
                    </div>
                    <div className="rounded border border-slate-200 p-2">
                      <ProfileSvg segments={purlinSegments(l.purlin)} height={220} />
                    </div>
                  </div>
                )}

                {l.type === "LASER" && <LaserEditor l={l} rs={rs} onChange={(patch) => update(l.key, patch)} />}

                {l.type === "CORRUGATED" && (
                  <div className="space-y-3">
                    <label className="field max-w-sm">
                      <span>نوع التضليع</span>
                      <select className="input" value={l.profileCode} onChange={(e) => update(l.key, { profileCode: e.target.value })}>
                        {props.profiles.map((p) => (
                          <option key={p.code} value={p.code}>
                            {p.name} (لفة {p.coilWidthMm} / مغطى {p.coverWidthMm} مم)
                          </option>
                        ))}
                      </select>
                    </label>
                    <CutList cuts={l.cuts} onChange={(cuts) => update(l.key, { cuts })} />
                    <Calc rs={rs} />
                  </div>
                )}
              </div>
            )}
          </section>
        );
      })}

      <datalist id="colors">
        {props.colors.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <datalist id="thicknesses">
        {props.thicknesses.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>

      <section className="card flex flex-wrap items-center gap-2">
        <span className="font-semibold">إضافة بند:</span>
        <button type="button" className="btn-secondary" onClick={() => add("BRAKE")}>
          + قطعة طعاجة (رسم)
        </button>
        <button type="button" className="btn-secondary" onClick={() => add("PURLIN")}>
          + مسحوب سي / زد
        </button>
        <button type="button" className="btn-secondary" onClick={() => add("CORRUGATED")}>
          + زنك مضلع
        </button>
        <button type="button" className="btn-secondary" onClick={() => add("SLITTING")}>
          + شرائح تشريح
        </button>
        <button type="button" className="btn-secondary" onClick={() => add("LASER")}>
          + قطع ليزر
        </button>
      </section>

      {lines.length > 0 && (
      <section className="card sticky bottom-3 z-10 flex flex-wrap items-center gap-4 border-brand-100 shadow-xl shadow-slate-900/10">
        <div>
          إجمالي الوزن: <b>{fmt(totals.kg, 2)} كجم</b>
        </div>
        {[...totals.byMachine].map(([k, q]) => (
          <div key={k} className="text-sm text-slate-600">
            {MACHINE_LABELS[k as keyof typeof MACHINE_LABELS]}: {q} قطعة
          </div>
        ))}
        {error && <div className="text-sm text-red-600">{error}</div>}
        <button type="button" className="btn-primary ms-auto" disabled={pending || !lines.length} onClick={save}>
          {pending ? "جاري الحفظ…" : "حفظ الأوردر"}
        </button>
      </section>
      )}
    </div>
  );
}

function NumField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input className="input" type="number" min={0} step="any" value={Number.isFinite(value) ? value : ""} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function CutList({ cuts, onChange }: { cuts: CutRow[]; onChange: (c: CutRow[]) => void }) {
  return (
    <div>
      <div className="mb-1 text-sm font-semibold">قائمة الأطوال</div>
      <table className="text-sm">
        <thead>
          <tr className="text-xs text-slate-500">
            <th className="p-1">الطول مم</th>
            <th className="p-1">العدد</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {cuts.map((c, i) => (
            <tr key={i}>
              <td className="p-1">
                <input
                  className="input w-32"
                  type="number"
                  min={0}
                  value={c.lengthMm}
                  onChange={(e) => onChange(cuts.map((x, j) => (j === i ? { ...x, lengthMm: Number(e.target.value) } : x)))}
                />
              </td>
              <td className="p-1">
                <input
                  className="input w-24"
                  type="number"
                  min={0}
                  value={c.quantity}
                  onChange={(e) => onChange(cuts.map((x, j) => (j === i ? { ...x, quantity: Number(e.target.value) } : x)))}
                />
              </td>
              <td className="p-1">
                {cuts.length > 1 && (
                  <button type="button" className="text-red-600" onClick={() => onChange(cuts.filter((_, j) => j !== i))}>
                    ✕
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" className="btn-secondary mt-1 py-1 text-sm" onClick={() => onChange([...cuts, { ...cuts[cuts.length - 1] }])}>
        + طول آخر
      </button>
    </div>
  );
}

function Calc({ rs }: { rs: ReturnType<typeof computeLine>[] }) {
  const ok = rs.flatMap((r) => (r.ok ? [r.line] : []));
  const err = rs.find((r) => !r.ok);
  if (err && !err.ok) return <div className="self-end text-sm text-red-600">{err.error}</div>;
  if (!ok.length) return null;
  const kg = ok.reduce((a, b) => a + b.weightKg, 0);
  const qty = ok.reduce((a, b) => a + b.quantity, 0);
  const m2 = ok.reduce((a, b) => a + (b.coveredM2 ?? 0), 0);
  return (
    <div className="col-span-full flex flex-wrap gap-4 rounded bg-blue-50 p-2 text-sm text-blue-900">
      {ok[0].type !== "LASER" && <span>عرض الفرد: <b>{fmt(ok[0].stripWidthMm)} مم</b></span>}
      {ok[0].bends > 0 && <span>الثنيات: <b>{ok[0].bends}</b></span>}
      <span>القطع: <b>{qty}</b></span>
      <span>الوزن: <b>{fmt(kg, 2)} كجم</b></span>
      {m2 > 0 && <span>المساحة المغطاة: <b>{fmt(m2, 2)} م²</b></span>}
      <span>الماكينة: <b>{[...new Set(ok.map((l) => MACHINE_LABELS[l.machineKind]))].join("، ")}</b></span>
    </div>
  );
}

function LaserEditor({ l, rs, onChange }: { l: DraftLine; rs: ReturnType<typeof computeLine>[]; onChange: (p: Partial<DraftLine>) => void }) {
  const [plate, setPlate] = useState(1);
  const p = l.laser;
  const set = (patch: Partial<LaserPart>) => onChange({ laser: { ...p, ...patch } });
  const L = p.shape === "CIRCLE" ? p.widthMm : l.lengthMm;
  const check = laserPart({ ...p, lengthMm: L });
  const nest = check.ok ? nestOnPlate(check.calc, l.quantity, PLATES[plate][0], PLATES[plate][1], 10, p.shape) : null;
  const ok = rs[0]?.ok ? rs[0].line : null;
  const d = (ok?.data ?? {}) as { cutLengthMm?: number; pierces?: number; minutesPerPart?: number; grossKg?: number };
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {(Object.keys(LASER_SHAPE_LABELS) as LaserShape[]).map((s) => (
            <button key={s} type="button" className={p.shape === s ? "btn-primary" : "btn-secondary"} onClick={() => set({ shape: s })}>
              {LASER_SHAPE_LABELS[s]}
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <NumField label={p.shape === "CIRCLE" ? "القطر الخارجي مم" : p.shape === "GUSSET" ? "الضلع الأفقي مم" : "العرض مم"} value={p.widthMm} onChange={(v) => set({ widthMm: v })} />
          {p.shape !== "CIRCLE" && <NumField label={p.shape === "GUSSET" ? "الضلع الرأسي مم" : "الطول مم"} value={l.lengthMm} onChange={(v) => onChange({ lengthMm: v })} />}
          {p.shape === "CIRCLE" && <NumField label="فتحة الوسط مم (0 بدون)" value={p.innerDiaMm ?? 0} onChange={(v) => set({ innerDiaMm: v })} />}
          {p.shape === "GUSSET" && <NumField label="قص الزاوية للحام مم" value={p.snipMm ?? 0} onChange={(v) => set({ snipMm: v })} />}
          <NumField label="العدد" value={l.quantity} onChange={(v) => onChange({ quantity: v })} />
          <NumField label="عدد الثقوب" value={p.holes} onChange={(v) => set({ holes: v })} />
          <NumField label="قطر الثقب مم" value={p.holeDiaMm} onChange={(v) => set({ holeDiaMm: v })} />
        </div>
        <Calc rs={rs} />
        {ok && (
          <div className="grid gap-2 rounded-xl bg-slate-50 p-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
            <span>طول القص: <b>{fmt(((d.cutLengthMm ?? 0) * l.quantity) / 1000, 1)} م</b></span>
            <span>عدد الثقب: <b>{fmt((d.pierces ?? 0) * l.quantity, 0)}</b></span>
            <span>زمن الليزر: <b>{fmt((d.minutesPerPart ?? 0) * l.quantity, 0)} دقيقة</b></span>
            <span>المستهلك من اللوح: <b>{fmt(d.grossKg ?? 0, 1)} كجم</b></span>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-slate-300 p-3 text-sm">
          <span className="font-semibold">ترتيب على لوح</span>
          <select className="input w-auto" value={plate} onChange={(e) => setPlate(Number(e.target.value))}>
            {PLATES.map(([w, len], i) => (
              <option key={i} value={i}>
                {w} × {len}
              </option>
            ))}
          </select>
          {nest ? (
            <span>
              <b>{nest.perPlate}</b> قطعة في اللوح الواحد (استغلال <b>{nest.utilizationPct}%</b>) · يحتاج الأوردر <b>{nest.plates}</b> لوح
            </span>
          ) : (
            <span className="text-red-600">القطعة أكبر من اللوح</span>
          )}
        </div>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-2">
        <LaserPartSvg part={p} lengthMm={L} height={240} />
      </div>
    </div>
  );
}
