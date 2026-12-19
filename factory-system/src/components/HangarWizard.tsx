"use client";
// مولّد أوردر الهنجر: يدخل الموظف مقاسات الهنجر فيخرج النظام كل بنود المصنع
import { useMemo, useState } from "react";
import { CorrugatedProfileDef, DEFAULT_HANGAR, generateHangar, GeneratedLine, HangarInput, PurlinShape, Section } from "@/lib/calc";
import { fmt } from "@/lib/labels";

type Props = {
  materials: { name: string }[];
  colors: string[];
  profiles: CorrugatedProfileDef[];
  onAdd: (lines: GeneratedLine[], label: string) => void;
  onClose: () => void;
};

export default function HangarWizard({ materials, colors, profiles, onAdd, onClose }: Props) {
  const mat = materials[0]?.name ?? "";
  const painted = materials.find((m) => m.name.includes("ملون"))?.name ?? mat;
  const prof = profiles[0];
  const black = materials.find((m) => m.name.includes("أسود"))?.name ?? mat;
  const [h, setH] = useState<HangarInput>(() => ({
    ...DEFAULT_HANGAR,
    roofPurlin: { ...DEFAULT_HANGAR.roofPurlin, materialName: mat, color: colors[0] ?? "" },
    girt: { ...DEFAULT_HANGAR.girt, materialName: mat, color: colors[0] ?? "" },
    roofSheet: { ...DEFAULT_HANGAR.roofSheet, materialName: painted, color: colors[1] ?? colors[0] ?? "", profileCode: prof?.code ?? "", coverWidthMm: prof?.coverWidthMm ?? 1000 },
    wallSheet: { ...DEFAULT_HANGAR.wallSheet, materialName: painted, color: colors[1] ?? colors[0] ?? "", profileCode: prof?.code ?? "", coverWidthMm: prof?.coverWidthMm ?? 1000 },
    flashing: { ...DEFAULT_HANGAR.flashing, materialName: painted, color: colors[1] ?? colors[0] ?? "" },
    plates: { ...DEFAULT_HANGAR.plates!, materialName: black, color: black === mat ? (colors[0] ?? "") : "أسود" },
  }));
  const set = (p: Partial<HangarInput>) => setH((x) => ({ ...x, ...p }));
  const pl = h.plates!;
  const setPl = (p: Partial<NonNullable<HangarInput["plates"]>>) => set({ plates: { ...pl, ...p } });
  const r = useMemo(() => {
    if (!(h.spanMm > 0 && h.lengthMm > 0 && h.eaveHeightMm > 0 && h.baySpacingMm > 0 && h.purlinSpacingMm > 0 && h.girtSpacingMm > 0 && h.endBaySpacingMm > 0))
      return null;
    return generateHangar(h);
  }, [h]);

  const label = `هنجر ${h.spanMm / 1000}×${h.lengthMm / 1000} م`;

  return (
    <section className="card space-y-5 border-brand-100 ring-4 ring-brand-50">
      <div className="flex items-center gap-3">
        <h2 className="text-lg font-bold">🏗️ مولّد أوردر الهنجر</h2>
        <span className="text-sm text-slate-500">اكتب مقاسات الهنجر، والنظام يحسب كل المدادات والزنك والفلاشنج</span>
        <button type="button" className="btn-secondary ms-auto" onClick={onClose}>
          إغلاق
        </button>
      </div>

      <div className="@container"><div className="grid gap-4 @5xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="@container min-w-0 space-y-4">
          <fieldset className="grid min-w-0 grid-cols-1 gap-3 @sm:grid-cols-2 @2xl:grid-cols-4">
            <legend className="mb-2 font-semibold text-brand-700">المبنى</legend>
            <M label="العرض (البحر)" v={h.spanMm} on={(v) => set({ spanMm: v })} />
            <M label="الطول" v={h.lengthMm} on={(v) => set({ lengthMm: v })} />
            <M label="ارتفاع الجدار" v={h.eaveHeightMm} on={(v) => set({ eaveHeightMm: v })} />
            <label className="field">
              <span>نوع السقف</span>
              <select className="input" value={h.roofType} onChange={(e) => set({ roofType: e.target.value as HangarInput["roofType"] })}>
                <option value="GABLE">جملون (ميلين)</option>
                <option value="MONO">ميل واحد</option>
              </select>
            </label>
            <N label="ميل السقف %" v={h.slopePct} on={(v) => set({ slopePct: v })} />
            <M label="المسافة بين الإطارات" v={h.baySpacingMm} on={(v) => set({ baySpacingMm: v })} />
            <M label="أعمدة الواجهة كل" v={h.endBaySpacingMm} on={(v) => set({ endBaySpacingMm: v })} />
            <div className="flex items-end gap-3 text-sm">
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={h.cladSides} onChange={(e) => set({ cladSides: e.target.checked })} /> تكسية الجوانب
              </label>
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={h.cladEnds} onChange={(e) => set({ cladEnds: e.target.checked })} /> تكسية الواجهات
              </label>
            </div>
          </fieldset>

          <fieldset className="grid min-w-0 grid-cols-1 gap-3 @sm:grid-cols-2 @2xl:grid-cols-3">
            <legend className="mb-2 font-semibold text-brand-700">المدادات</legend>
            <SectionPick label="مداد السقف" s={h.roofPurlin} on={(s) => set({ roofPurlin: s })} materials={materials} />
            <SectionPick label="مداد الجدار" s={h.girt} on={(s) => set({ girt: s })} materials={materials} />
            <M label="أقصى مسافة مدادات السقف" v={h.purlinSpacingMm} on={(v) => set({ purlinSpacingMm: v })} />
            <M label="أقصى مسافة مدادات الجدار" v={h.girtSpacingMm} on={(v) => set({ girtSpacingMm: v })} />
            <N label="تراكب المدادات مم" v={h.purlinLapMm} on={(v) => set({ purlinLapMm: v })} />
          </fieldset>

          <fieldset className="grid min-w-0 grid-cols-1 gap-3 @sm:grid-cols-2 @2xl:grid-cols-4">
            <legend className="mb-2 font-semibold text-brand-700">الزنك والفلاشنج</legend>
            {(["roofSheet", "wallSheet"] as const).map((k) => (
              <div key={k} className="col-span-full grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3 @sm:grid-cols-2 @2xl:grid-cols-4">
                <div className="col-span-full text-sm font-semibold">{k === "roofSheet" ? "زنك السقف" : "زنك الجدران"}</div>
                <label className="field">
                  <span className="text-xs">نوع التضليع</span>
                  <select
                    className="input"
                    value={h[k].profileCode}
                    onChange={(e) => {
                      const p = profiles.find((x) => x.code === e.target.value);
                      set({ [k]: { ...h[k], profileCode: e.target.value, coverWidthMm: p?.coverWidthMm ?? 1000 } } as Partial<HangarInput>);
                    }}
                  >
                    {profiles.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.name} (مغطى {p.coverWidthMm})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span className="text-xs">المادة</span>
                  <select className="input" value={h[k].materialName} onChange={(e) => set({ [k]: { ...h[k], materialName: e.target.value } } as Partial<HangarInput>)}>
                    {materials.map((m) => (
                      <option key={m.name}>{m.name}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span className="text-xs">السماكة مم</span>
                  <input className="input" type="number" step="0.01" min={0} value={h[k].thicknessMm} onChange={(e) => set({ [k]: { ...h[k], thicknessMm: Number(e.target.value) } } as Partial<HangarInput>)} />
                </label>
                <label className="field">
                  <span className="text-xs">اللون</span>
                  <input className="input" list="colors" value={h[k].color} onChange={(e) => set({ [k]: { ...h[k], color: e.target.value } } as Partial<HangarInput>)} />
                </label>
              </div>
            ))}
            <N label="بروز الزنك عند الحافة مم" v={h.eaveOverhangMm} on={(v) => set({ eaveOverhangMm: v })} />
            <M label="أقصى طول لوح (النقل)" v={h.maxSheetMm} on={(v) => set({ maxSheetMm: v })} />
            <N label="سماكة الفلاشنج" v={h.flashing.thicknessMm} on={(v) => set({ flashing: { ...h.flashing, thicknessMm: v } })} step="0.01" />
            <label className="field">
              <span>لون الفلاشنج</span>
              <input className="input" list="colors" value={h.flashing.color} onChange={(e) => set({ flashing: { ...h.flashing, color: e.target.value } })} />
            </label>
          </fieldset>

          <fieldset className="grid min-w-0 grid-cols-1 gap-3 @sm:grid-cols-2 @2xl:grid-cols-4">
            <legend className="mb-2 flex items-center gap-3 font-semibold text-brand-700">
              ألواح الليزر
              <label className="flex items-center gap-1.5 text-sm font-normal text-slate-600">
                <input type="checkbox" checked={pl.enabled} onChange={(e) => setPl({ enabled: e.target.checked })} />
                قواعد الأعمدة وكليتات المدادات
              </label>
            </legend>
            {pl.enabled && (
              <>
                <label className="field">
                  <span>المادة</span>
                  <select className="input" value={pl.materialName} onChange={(e) => setPl({ materialName: e.target.value })}>
                    {materials.map((m) => (
                      <option key={m.name}>{m.name}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>اللون</span>
                  <input className="input" list="colors" value={pl.color} onChange={(e) => setPl({ color: e.target.value })} />
                </label>
                <N label="عرض القاعدة مم" v={pl.baseWMm} on={(v) => setPl({ baseWMm: v })} />
                <N label="طول القاعدة مم" v={pl.baseLMm} on={(v) => setPl({ baseLMm: v })} />
                <N label="سماكة القاعدة مم" v={pl.baseTMm} on={(v) => setPl({ baseTMm: v })} />
                <N label="ثقوب القاعدة (عدد)" v={pl.baseHoles} on={(v) => setPl({ baseHoles: v })} />
                <N label="قطر ثقب القاعدة مم" v={pl.baseHoleDiaMm} on={(v) => setPl({ baseHoleDiaMm: v })} />
                <N label="عرض الكليت مم" v={pl.cleatWMm} on={(v) => setPl({ cleatWMm: v })} />
                <N label="سماكة الكليت مم" v={pl.cleatTMm} on={(v) => setPl({ cleatTMm: v })} />
                <N label="قطر ثقب الكليت مم" v={pl.cleatHoleDiaMm} on={(v) => setPl({ cleatHoleDiaMm: v })} />
              </>
            )}
          </fieldset>
        </div>

        <div className="min-w-0 space-y-3">
          {r && <HangarSketch h={h} rise={r.rise} rows={r.roofPurlinRows} girtRows={r.sideGirtRows} bays={r.bays} />}
          {r && (
            <div className="grid grid-cols-2 gap-2 text-sm">
              <Stat k="ارتفاع القمة" v={`${fmt((h.eaveHeightMm + r.rise) / 1000, 2)} م`} />
              <Stat k="طول الميل" v={`${fmt(r.rafter / 1000, 2)} م`} />
              <Stat k="عدد الفتحات" v={`${r.bays.length}`} />
              <Stat k="صفوف مدادات السقف" v={`${r.roofPurlinRows} لكل ميل`} />
              <Stat k="مساحة السقف" v={`${fmt(r.roofAreaM2)} م²`} />
              <Stat k="مساحة الجدران" v={`${fmt(r.wallAreaM2)} م²`} />
            </div>
          )}
          {r?.warnings.map((w) => (
            <div key={w} className="rounded bg-amber-50 p-2 text-xs text-amber-800">
              ⚠ {w}
            </div>
          ))}
        </div>
      </div></div>

      {r && (
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>الجزء</th>
                <th>البند</th>
                <th>المواصفات</th>
                <th>الأطوال × العدد</th>
              </tr>
            </thead>
            <tbody>
              {r.lines.map((l, i) => (
                <tr key={i}>
                  <td className="text-slate-500">{l.group}</td>
                  <td className="font-semibold">{l.title}</td>
                  <td className="text-xs">
                    {l.type === "PURLIN" && `${l.section.shape} ${l.section.web}×${l.section.flange}×${l.section.lip} · ${l.section.thicknessMm} مم`}
                    {l.type === "CORRUGATED" && `${l.sheet.thicknessMm} مم · ${l.sheet.color}`}
                    {l.type === "BRAKE" && `${l.flashing.thicknessMm} مم · ${l.flashing.color} · مسار ${fmt(l.runMm / 1000, 1)} م`}
                    {l.type === "LASER" && `${l.thicknessMm} مم · ${l.part.holes} ثقب Ø${l.part.holeDiaMm}`}
                  </td>
                  <td className="text-xs" dir="ltr">
                    {l.type === "BRAKE" ? `${l.lengthMm} × ${l.quantity}` : l.type === "LASER" ? `${l.part.widthMm}×${l.part.lengthMm} × ${l.quantity}` : l.cuts.map((c) => `${c.lengthMm} × ${c.quantity}`).join("   |   ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3 flex items-center gap-3">
            <button type="button" className="btn-primary" onClick={() => onAdd(r.lines, label)}>
              أضف {r.lines.length} بنود إلى الأوردر
            </button>
            <span className="text-xs text-slate-500">بعد الإضافة تقدر تعدّل أي بند أو ترسم فلاشنج خاص.</span>
          </div>
        </div>
      )}
    </section>
  );
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded bg-slate-50 p-2">
      <div className="text-xs text-slate-500">{k}</div>
      <div className="font-bold">{v}</div>
    </div>
  );
}

/** حقل بالمتر يُخزَّن بالمليمتر */
function M({ label, v, on }: { label: string; v: number; on: (mm: number) => void }) {
  return (
    <label className="field">
      <span>{label} (م)</span>
      <input className="input" type="number" step="0.05" min={0} value={v / 1000} onChange={(e) => on(Math.round(Number(e.target.value) * 1000))} />
    </label>
  );
}

function N({ label, v, on, step = "1" }: { label: string; v: number; on: (n: number) => void; step?: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input className="input" type="number" step={step} min={0} value={v} onChange={(e) => on(Number(e.target.value))} />
    </label>
  );
}

function SectionPick({ label, s, on, materials }: { label: string; s: Section; on: (s: Section) => void; materials: { name: string }[] }) {
  const num = (k: "web" | "flange" | "lip" | "thicknessMm", t: string, step = "1") => (
    <label className="field">
      <span className="text-xs">{t}</span>
      <input className="input" type="number" step={step} min={0} value={s[k]} onChange={(e) => on({ ...s, [k]: Number(e.target.value) })} />
    </label>
  );
  return (
    <div className="col-span-full grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3 @lg:grid-cols-3 @3xl:grid-cols-6">
      <div className="col-span-full text-sm font-semibold">{label}</div>
      <label className="field">
        <span className="text-xs">الشكل</span>
        <select className="input" value={s.shape} onChange={(e) => on({ ...s, shape: e.target.value as PurlinShape })}>
          <option value="Z">زد Z</option>
          <option value="C">سي C</option>
        </select>
      </label>
      {num("web", "الارتفاع مم")}
      {num("flange", "الجناح مم")}
      {num("lip", "الشفة مم")}
      {num("thicknessMm", "السماكة مم", "0.1")}
      <label className="field">
        <span className="text-xs">المادة</span>
        <select className="input" value={s.materialName} onChange={(e) => on({ ...s, materialName: e.target.value })}>
          {materials.map((m) => (
            <option key={m.name}>{m.name}</option>
          ))}
        </select>
      </label>
    </div>
  );
}

/** رسم الواجهة الأمامية والمسقط الأفقي للهنجر */
function HangarSketch({ h, rise, rows, girtRows, bays }: { h: HangarInput; rise: number; rows: number; girtRows: number; bays: number[] }) {
  const W = h.spanMm;
  const H = h.eaveHeightMm;
  const gable = h.roofType === "GABLE";
  const top = H + rise;
  const pad = W * 0.12;
  const u = Math.max(W, top) / 100;
  const roof = gable ? `0,${-H} ${W / 2},${-top} ${W},${-H}` : `0,${-H} ${W},${-top}`;
  const purl: { x: number; y: number }[] = [];
  const slopes = gable ? [[0, W / 2] as const, [W, W / 2] as const] : [[0, W] as const];
  for (const [x0, x1] of slopes)
    for (let i = 0; i < rows; i++) {
      const t = i / (rows - 1);
      const x = x0 + (x1 - x0) * t;
      purl.push({ x, y: H + (gable ? (h.slopePct / 100) * Math.abs(x - x0) : (h.slopePct / 100) * x) });
    }
  const girts = Array.from({ length: girtRows }, (_, i) => (H * (i + 1)) / (girtRows + 0.5));
  const L = h.lengthMm;
  const pu = Math.max(L, W) / 100;
  let acc = 0;
  return (
    <div className="space-y-2 rounded border border-slate-200 bg-white p-2">
      <div className="text-xs font-semibold text-slate-500">الواجهة</div>
      <svg viewBox={`${-pad} ${-top - pad} ${W + 2 * pad} ${top + 2 * pad}`} className="h-44 w-full" direction="ltr">
        <polyline points={`0,0 ${roof} ${W},0`} fill="#eff6ff" stroke="#1e3a8a" strokeWidth={u * 0.8} />
        {h.cladSides &&
          girts.map((y, i) => (
            <g key={i}>
              <rect x={-u * 1.2} y={-y - u * 0.6} width={u * 1.2} height={u * 1.2} fill="#f59e0b" />
              <rect x={W} y={-y - u * 0.6} width={u * 1.2} height={u * 1.2} fill="#f59e0b" />
            </g>
          ))}
        {purl.map((p, i) => (
          <rect key={i} x={p.x - u * 0.7} y={-p.y - u * 1.6} width={u * 1.4} height={u * 1.4} fill="#16a34a" />
        ))}
        <text x={W / 2} y={u * 6} fontSize={u * 4.5} textAnchor="middle" fill="#b91c1c">
          {W / 1000} م
        </text>
        <text x={-u * 3} y={-H / 2} fontSize={u * 4.5} textAnchor="end" fill="#b91c1c">
          {H / 1000}
        </text>
        <text x={gable ? W / 2 : W} y={-top - u * 3} fontSize={u * 4.5} textAnchor="middle" fill="#b91c1c">
          {((H + rise) / 1000).toFixed(2)}
        </text>
      </svg>
      <div className="text-xs font-semibold text-slate-500">المسقط (الإطارات)</div>
      <svg viewBox={`${-pu * 3} ${-pu * 3} ${L + pu * 6} ${W + pu * 6}`} className="h-28 w-full" direction="ltr">
        <rect x={0} y={0} width={L} height={W} fill="#f8fafc" stroke="#1e3a8a" strokeWidth={pu * 0.5} />
        {[0, ...bays].map((b, i) => {
          acc += b;
          return <line key={i} x1={acc} y1={0} x2={acc} y2={W} stroke="#64748b" strokeWidth={pu * 0.4} />;
        })}
        {gable && <line x1={0} y1={W / 2} x2={L} y2={W / 2} stroke="#16a34a" strokeDasharray={`${pu * 2} ${pu}`} strokeWidth={pu * 0.4} />}
      </svg>
      <div className="text-center text-xs text-slate-500">
        الطول {L / 1000} م · {bays.length} فتحات · العرض {W / 1000} م
      </div>
    </div>
  );
}
