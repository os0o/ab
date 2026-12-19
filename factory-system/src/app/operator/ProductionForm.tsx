"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { issueCoilAction, logProductionAction } from "@/app/actions";

export type CoilOption = { id: number; code: string; remainingKg: number; widthMm: number; reservedHere: boolean; isRemnant: boolean };

export default function ProductionForm({
  woId,
  unit = "قطعة",
  remaining,
  reasons,
  coils,
  theoreticalKg,
  actualKg,
}: {
  woId: number;
  unit?: string;
  remaining: number;
  reasons: { id: number; name: string }[];
  coils?: CoilOption[];
  theoreticalKg?: number | null;
  actualKg?: number;
}) {
  const router = useRouter();
  const [good, setGood] = useState(remaining);
  const [scrap, setScrap] = useState(0);
  const [note, setNote] = useState("");
  const [reasonId, setReasonId] = useState<number | "">("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [coilId, setCoilId] = useState<number | "">(coils?.find((c) => c.reservedHere)?.id ?? coils?.[0]?.id ?? "");
  const [after, setAfter] = useState<string>("");
  const [issueMsg, setIssueMsg] = useState("");
  const coil = coils?.find((c) => c.id === coilId);
  const submit = (finish: boolean) =>
    start(async () => {
      setError("");
      const r = await logProductionAction(woId, good, scrap, finish, note, reasonId || null);
      if (!r.ok) setError(r.error);
      router.refresh();
    });
  return (
    <div className="space-y-2 rounded bg-amber-50 p-2">
      {coils && (
        <div className="space-y-2 rounded border border-amber-200 bg-white p-2">
          <div className="text-sm font-semibold">
            صرف من لفة (وزن الميزان) · النظري {theoreticalKg ? theoreticalKg.toFixed(1) : "—"} كجم · المصروف فعلياً {(actualKg ?? 0).toFixed(1)} كجم
          </div>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
            <select className="input" value={coilId} onChange={(e) => setCoilId(Number(e.target.value))}>
              {coils.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} · {c.remainingKg} كجم · عرض {c.widthMm}
                  {c.reservedHere ? " · محجوزة لهذا الأوردر" : ""}
                  {c.isRemnant ? " · بواقي" : ""}
                </option>
              ))}
            </select>
            <input className="input" type="number" step="0.1" min={0} placeholder="وزن اللفة بعد التشغيل كجم" value={after} onChange={(e) => setAfter(e.target.value)} />
            <button
              className="btn-secondary"
              disabled={pending || !coilId || after === ""}
              onClick={() =>
                start(async () => {
                  setIssueMsg("");
                  const r = await issueCoilAction(woId, Number(coilId), Number(after));
                  setIssueMsg(r.ok ? `تم صرف ${r.used} كجم من ${coil?.code}` : r.error);
                  if (r.ok) setAfter("");
                  router.refresh();
                })
              }
            >
              تسجيل الصرف
            </button>
          </div>
          {coil && after !== "" && Number(after) < coil.remainingKg && (
            <div className="text-xs text-slate-600">سيُصرف {(coil.remainingKg - Number(after)).toFixed(1)} كجم</div>
          )}
          {issueMsg && <div className="text-xs text-blue-800">{issueMsg}</div>}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <label className="field">
          <span>سليم ({unit})</span>
          <input className="input text-lg" type="number" min={0} value={good} onChange={(e) => setGood(Number(e.target.value))} />
        </label>
        <label className="field">
          <span>تالف ({unit})</span>
          <input className="input text-lg" type="number" min={0} value={scrap} onChange={(e) => setScrap(Number(e.target.value))} />
        </label>
        <label className="field">
          <span>سبب التالف</span>
          <select className="input" value={reasonId} disabled={!scrap} onChange={(e) => setReasonId(e.target.value ? Number(e.target.value) : "")}>
            <option value="">—</option>
            {reasons.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>ملاحظة</span>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      <div className="flex gap-2">
        <button className="btn-secondary" disabled={pending} onClick={() => submit(false)}>
          تسجيل كمية
        </button>
        <button className="btn-primary" disabled={pending} onClick={() => submit(true)}>
          تسجيل وإنهاء
        </button>
        {error && <span className="text-sm text-red-600">{error}</span>}
      </div>
    </div>
  );
}
