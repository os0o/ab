"use client";
// محرر رسم القطاع: رسم بالماوس أو اللمس مع التصاق الزوايا، أو إدخال "طول<زاوية" مثل الأوتوكاد
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ColoredSide, deflection, normAngle, points, Segment, snapAngle } from "@/lib/calc";
import { offsetPoint, profileView } from "./ProfileSvg";
import { exportDxf, importDxf } from "@/lib/dxf";

export type Template = { id: number; name: string; data: { segments: Segment[]; coloredSide?: ColoredSide } };

type Props = {
  segments: Segment[];
  coloredSide: ColoredSide;
  onChange: (segments: Segment[], coloredSide: ColoredSide) => void;
  templates?: Template[];
  onSaveTemplate?: (name: string, segments: Segment[], coloredSide: ColoredSide) => Promise<string | null>;
};

const QUICK_ANGLES = [
  { a: 0, label: "→" },
  { a: 45, label: "↗" },
  { a: 90, label: "↑" },
  { a: 135, label: "↖" },
  { a: 180, label: "←" },
  { a: 225, label: "↙" },
  { a: 270, label: "↓" },
  { a: 315, label: "↘" },
];

export default function ProfileEditor({ segments, coloredSide, onChange, templates = [], onSaveTemplate }: Props) {
  const [history, setHistory] = useState<Segment[][]>([]);
  const [future, setFuture] = useState<Segment[][]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [preview, setPreview] = useState<{ x: number; y: number } | null>(null);
  const [snapStep, setSnapStep] = useState(45);
  const [command, setCommand] = useState("");
  const [cmdError, setCmdError] = useState("");
  const [templateName, setTemplateName] = useState("");
  const [templateMsg, setTemplateMsg] = useState("");
  const [dxfMsg, setDxfMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const lengthRefs = useRef<(HTMLInputElement | null)[]>([]);

  const commit = useCallback(
    (next: Segment[], side: ColoredSide = coloredSide) => {
      setHistory((h) => [...h.slice(-50), segments]);
      setFuture([]);
      onChange(next, side);
    },
    [segments, coloredSide, onChange],
  );

  const undo = () => {
    if (!history.length) return;
    setFuture((f) => [segments, ...f]);
    onChange(history[history.length - 1], coloredSide);
    setHistory((h) => h.slice(0, -1));
  };
  const redo = () => {
    if (!future.length) return;
    setHistory((h) => [...h, segments]);
    onChange(future[0], coloredSide);
    setFuture((f) => f.slice(1));
  };

  // عرض ثابت مبني على الأضلاع المحفوظة فقط حتى لا تهتز اللوحة أثناء الرسم
  const view = useMemo(() => {
    const v = profileView(segments.length ? segments : [{ length: 200, angle: 0 }]);
    const minSize = 300;
    if (v.vb.w < minSize) {
      v.vb.x -= (minSize - v.vb.w) / 2;
      v.vb.w = minSize;
    }
    if (v.vb.h < minSize) {
      v.vb.y -= (minSize - v.vb.h) / 2;
      v.vb.h = minSize;
    }
    return { ...v, pts: points(segments), unit: Math.max(v.vb.w, v.vb.h) / 140 };
  }, [segments]);

  const last = view.pts[view.pts.length - 1];

  const toWorld = (e: React.PointerEvent) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const p = pt.matrixTransform(ctm.inverse());
    return { x: p.x, y: -p.y };
  };

  const snapped = (w: { x: number; y: number }) => {
    const dx = w.x - last.x;
    const dy = w.y - last.y;
    const raw = (Math.atan2(dy, dx) * 180) / Math.PI;
    const angle = snapAngle(raw, snapStep);
    const proj = dx * Math.cos((angle * Math.PI) / 180) + dy * Math.sin((angle * Math.PI) / 180);
    const length = Math.max(0, Math.round(proj / 5) * 5);
    return { angle, length };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const w = toWorld(e);
    if (w) setPreview(w);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const w = toWorld(e);
    if (!w) return;
    const s = snapped(w);
    if (s.length <= 0) return;
    commit([...segments, s]);
    setSelected(segments.length);
  };

  const addSegment = (length: number, angle: number) => {
    if (!(length > 0)) return;
    commit([...segments, { length, angle: normAngle(angle) }]);
  };

  // صيغة الأمر: "100<90" أو "100" (بنفس اتجاه آخر ضلع) أو "@100<-90" (زاوية نسبية لآخر ضلع)
  const runCommand = () => {
    const txt = command.trim().replace(/\s+/g, "").replace("،", ",");
    if (!txt) return;
    const m = txt.match(/^(@)?(\d+(?:\.\d+)?)(?:<(-?\d+(?:\.\d+)?))?$/);
    if (!m) {
      setCmdError("اكتب الطول ثم < ثم الزاوية، مثل 100<90");
      return;
    }
    const len = Number(m[2]);
    const lastAngle = segments.length ? segments[segments.length - 1].angle : 0;
    let angle = m[3] !== undefined ? Number(m[3]) : lastAngle;
    if (m[1] && m[3] !== undefined) angle = lastAngle + Number(m[3]);
    addSegment(len, angle);
    setCommand("");
    setCmdError("");
  };

  const updateSeg = (i: number, patch: Partial<Segment>) => {
    const next = segments.map((s, j) => (j === i ? { ...s, ...patch } : s));
    onChange(next, coloredSide);
  };

  useEffect(() => {
    if (selected !== null) lengthRefs.current[selected]?.focus();
  }, [selected]);

  const preSeg = preview && segments.length >= 0 ? snapped(preview) : null;
  const prePoint =
    preSeg && preSeg.length > 0
      ? {
          x: last.x + preSeg.length * Math.cos((preSeg.angle * Math.PI) / 180),
          y: last.y + preSeg.length * Math.sin((preSeg.angle * Math.PI) / 180),
        }
      : null;

  const { vb, unit, pts } = view;
  const grid = useMemo(() => {
    const step = Math.pow(10, Math.floor(Math.log10(Math.max(vb.w, vb.h) / 5)));
    const lines: { x1: number; y1: number; x2: number; y2: number }[] = [];
    for (let x = Math.floor(vb.x / step) * step; x < vb.x + vb.w; x += step) lines.push({ x1: x, y1: vb.y, x2: x, y2: vb.y + vb.h });
    for (let y = Math.floor(vb.y / step) * step; y < vb.y + vb.h; y += step) lines.push({ x1: vb.x, y1: y, x2: vb.x + vb.w, y2: y });
    return { lines, step };
  }, [vb]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" className="btn-secondary" onClick={undo} disabled={!history.length}>
          تراجع
        </button>
        <button type="button" className="btn-secondary" onClick={redo} disabled={!future.length}>
          إعادة
        </button>
        <button type="button" className="btn-secondary" onClick={() => commit([])} disabled={!segments.length}>
          مسح الرسم
        </button>
        <span className="mx-2 text-slate-400">|</span>
        <label className="flex items-center gap-1">
          التصاق الزاوية
          <select className="input w-auto py-1" value={snapStep} onChange={(e) => setSnapStep(Number(e.target.value))}>
            <option value={90}>90°</option>
            <option value={45}>45°</option>
            <option value={15}>15°</option>
            <option value={5}>5°</option>
            <option value={1}>1°</option>
          </select>
        </label>
        <span className="mx-2 text-slate-400">|</span>
        الوجه الملون:
        <button
          type="button"
          className={coloredSide === "left" ? "btn-primary py-1" : "btn-secondary py-1"}
          onClick={() => commit(segments, "left")}
        >
          يسار خط الرسم
        </button>
        <button
          type="button"
          className={coloredSide === "right" ? "btn-primary py-1" : "btn-secondary py-1"}
          onClick={() => commit(segments, "right")}
        >
          يمين خط الرسم
        </button>
        <span className="mx-2 text-slate-400">|</span>
        <button type="button" className="btn-secondary py-1" onClick={() => fileRef.current?.click()}>
          استيراد DXF
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".dxf"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            const r = importDxf(await f.text());
            if (!r.ok) return setDxfMsg(r.error);
            commit(r.segments);
            setDxfMsg(`تم استيراد ${r.segments.length} ضلع من ${f.name}`);
          }}
        />
        <button
          type="button"
          className="btn-secondary py-1"
          disabled={!segments.length}
          onClick={() => {
            const blob = new Blob([exportDxf(segments)], { type: "application/dxf" });
            const a = document.createElement("a");
            a.href = URL.createObjectURL(blob);
            a.download = "profile.dxf";
            a.click();
            URL.revokeObjectURL(a.href);
          }}
        >
          تصدير DXF
        </button>
        {dxfMsg && <span className="text-xs text-slate-600">{dxfMsg}</span>}
        {templates.length > 0 && (
          <>
            <span className="mx-2 text-slate-400">|</span>
            <select
              className="input w-auto py-1"
              value=""
              onChange={(e) => {
                const t = templates.find((x) => x.id === Number(e.target.value));
                if (t) commit(t.data.segments, t.data.coloredSide ?? coloredSide);
              }}
            >
              <option value="">من مكتبة الأشكال…</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </>
        )}
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_320px]">
        <div className="rounded-lg border border-slate-300 bg-white">
          <svg
            ref={svgRef}
            viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
            className="h-[360px] w-full touch-none select-none cursor-crosshair"
            direction="ltr"
            onPointerMove={onPointerMove}
            onPointerLeave={() => setPreview(null)}
            onPointerUp={onPointerUp}
          >
            {grid.lines.map((l, i) => (
              <line key={i} {...l} stroke="#e2e8f0" strokeWidth={unit * 0.3} />
            ))}
            {segments.map((s, i) => {
              const a = pts[i];
              const b = pts[i + 1];
              const o = offsetPoint(a, b, unit * 2.2, coloredSide);
              return (
                <line
                  key={`c${i}`}
                  x1={a.x + o.sx * unit * 2.2}
                  y1={-(a.y + o.sy * unit * 2.2)}
                  x2={b.x + o.sx * unit * 2.2}
                  y2={-(b.y + o.sy * unit * 2.2)}
                  stroke="#2563eb"
                  strokeWidth={unit * 1}
                  strokeDasharray={`${unit * 3} ${unit * 2}`}
                />
              );
            })}
            {segments.map((s, i) => (
              <line
                key={`s${i}`}
                x1={pts[i].x}
                y1={-pts[i].y}
                x2={pts[i + 1].x}
                y2={-pts[i + 1].y}
                stroke={selected === i ? "#ea580c" : "#0f172a"}
                strokeWidth={unit * (selected === i ? 2.4 : 1.8)}
                strokeLinecap="round"
              />
            ))}
            {prePoint && (
              <>
                <line
                  x1={last.x}
                  y1={-last.y}
                  x2={prePoint.x}
                  y2={-prePoint.y}
                  stroke="#ea580c"
                  strokeWidth={unit}
                  strokeDasharray={`${unit * 2} ${unit * 2}`}
                />
                <text x={prePoint.x + unit * 3} y={-prePoint.y - unit * 3} fontSize={unit * 5} fill="#ea580c">
                  {preSeg!.length} &lt; {preSeg!.angle}°
                </text>
              </>
            )}
            {segments.map((s, i) => {
              const o = offsetPoint(pts[i], pts[i + 1], unit * 7, coloredSide === "left" ? "right" : "left");
              return (
                <text
                  key={`t${i}`}
                  x={o.x}
                  y={-o.y}
                  fontSize={unit * 5.5}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="#b91c1c"
                  fontWeight={700}
                  className="cursor-pointer"
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    setSelected(i);
                  }}
                >
                  {s.length}
                </text>
              );
            })}
            {segments.slice(1).map((s, i) => {
              const d = deflection(segments[i].angle, s.angle);
              if (Math.abs(d) < 0.01) return null;
              const p = pts[i + 1];
              return (
                <text key={`a${i}`} x={p.x + unit * 3} y={-p.y + unit * 6} fontSize={unit * 4.2} fill="#15803d">
                  {Math.round((180 - Math.abs(d)) * 10) / 10}°
                </text>
              );
            })}
            <circle cx={pts[0].x} cy={-pts[0].y} r={unit * 1.8} fill="#16a34a" />
            <circle cx={last.x} cy={-last.y} r={unit * 1.4} fill="#ea580c" />
          </svg>
          <div className="border-t border-slate-200 px-3 py-2 text-xs text-slate-500">
            اضغط على اللوحة لإضافة ضلع من النقطة البرتقالية (الطول يُقرَّب لأقرب 5 مم). اضغط على أي رقم لتعديله.
          </div>
        </div>

        <div className="space-y-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="mb-1 text-sm font-semibold">إضافة ضلع بالكتابة</div>
            <div className="flex gap-2" dir="ltr">
              <input
                className="input font-mono"
                placeholder="100<90"
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    runCommand();
                  }
                }}
              />
              <button type="button" className="btn-primary" onClick={runCommand}>
                أضف
              </button>
            </div>
            {cmdError && <div className="mt-1 text-xs text-red-600">{cmdError}</div>}
            <div className="mt-2 text-xs text-slate-500">
              <span dir="ltr">100&lt;90</span> طول واتجاه، <span dir="ltr">100</span> بنفس الاتجاه،{" "}
              <span dir="ltr">@100&lt;-90</span> ثنية نسبية.
            </div>
            <div className="mt-2 grid grid-cols-8 gap-1" dir="ltr">
              {QUICK_ANGLES.map((q) => (
                <button
                  key={q.a}
                  type="button"
                  className="btn-secondary px-0 py-1 text-lg"
                  title={`${q.a}°`}
                  onClick={() => {
                    const len = Number(command.trim()) || 0;
                    if (len > 0) {
                      addSegment(len, q.a);
                      setCommand("");
                      setCmdError("");
                    } else setCmdError("اكتب الطول أولاً ثم اختر الاتجاه");
                  }}
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[220px] overflow-auto rounded-lg border border-slate-200">
            <table className="w-full text-sm">
              <thead className="bg-slate-100 text-xs">
                <tr>
                  <th className="p-1">#</th>
                  <th className="p-1">الطول مم</th>
                  <th className="p-1">الاتجاه°</th>
                  <th className="p-1">الثنية</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {segments.map((s, i) => {
                  const d = i > 0 ? deflection(segments[i - 1].angle, s.angle) : 0;
                  return (
                    <tr key={i} className={selected === i ? "bg-orange-50" : ""} onClick={() => setSelected(i)}>
                      <td className="p-1 text-center">{i + 1}</td>
                      <td className="p-1">
                        <input
                          ref={(el) => {
                            lengthRefs.current[i] = el;
                          }}
                          type="number"
                          min={0}
                          step="any"
                          className="input py-0.5"
                          value={s.length}
                          onFocus={() => setHistory((h) => [...h.slice(-50), segments])}
                          onChange={(e) => updateSeg(i, { length: Number(e.target.value) })}
                        />
                      </td>
                      <td className="p-1">
                        <input
                          type="number"
                          step="any"
                          className="input py-0.5"
                          value={s.angle}
                          onFocus={() => setHistory((h) => [...h.slice(-50), segments])}
                          onChange={(e) => updateSeg(i, { angle: normAngle(Number(e.target.value)) })}
                        />
                      </td>
                      <td className="p-1 text-center text-xs text-green-700">
                        {i > 0 && Math.abs(d) > 0.01 ? `${Math.round((180 - Math.abs(d)) * 10) / 10}°` : "—"}
                      </td>
                      <td className="p-1">
                        <button
                          type="button"
                          className="text-red-600"
                          title="حذف"
                          onClick={(e) => {
                            e.stopPropagation();
                            commit(segments.filter((_, j) => j !== i));
                            setSelected(null);
                          }}
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {!segments.length && (
                  <tr>
                    <td colSpan={5} className="p-3 text-center text-xs text-slate-400">
                      ابدأ الرسم من اللوحة أو بالكتابة
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {onSaveTemplate && segments.length > 0 && (
            <div className="flex gap-2">
              <input className="input" placeholder="اسم الشكل للحفظ في المكتبة" value={templateName} onChange={(e) => setTemplateName(e.target.value)} />
              <button
                type="button"
                className="btn-secondary whitespace-nowrap"
                onClick={async () => {
                  if (!templateName.trim()) return setTemplateMsg("اكتب اسم الشكل");
                  const err = await onSaveTemplate(templateName.trim(), segments, coloredSide);
                  setTemplateMsg(err ?? "تم الحفظ في المكتبة");
                  if (!err) setTemplateName("");
                }}
              >
                حفظ بالمكتبة
              </button>
            </div>
          )}
          {templateMsg && <div className="text-xs text-slate-600">{templateMsg}</div>}
        </div>
      </div>
    </div>
  );
}
