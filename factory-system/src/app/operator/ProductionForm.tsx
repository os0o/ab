"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { logProductionAction } from "@/app/actions";

export default function ProductionForm({ woId, remaining }: { woId: number; remaining: number }) {
  const router = useRouter();
  const [good, setGood] = useState(remaining);
  const [scrap, setScrap] = useState(0);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const submit = (finish: boolean) =>
    start(async () => {
      setError("");
      const r = await logProductionAction(woId, good, scrap, finish, note);
      if (!r.ok) setError(r.error);
      router.refresh();
    });
  return (
    <div className="space-y-2 rounded bg-amber-50 p-2">
      <div className="grid grid-cols-3 gap-2">
        <label className="field">
          <span>سليم</span>
          <input className="input text-lg" type="number" min={0} value={good} onChange={(e) => setGood(Number(e.target.value))} />
        </label>
        <label className="field">
          <span>تالف</span>
          <input className="input text-lg" type="number" min={0} value={scrap} onChange={(e) => setScrap(Number(e.target.value))} />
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
