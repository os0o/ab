"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { adjustCoilAction } from "@/app/actions";

export default function AdjustCoil({ coilId, current }: { coilId: number; current: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [kg, setKg] = useState(current);
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  if (!open)
    return (
      <button className="text-xs text-blue-700 underline" onClick={() => setOpen(true)}>
        جرد
      </button>
    );
  return (
    <span className="inline-flex items-center gap-1">
      <input className="input w-24 py-0.5" type="number" value={kg} onChange={(e) => setKg(Number(e.target.value))} />
      <button
        className="btn-primary py-0.5"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await adjustCoilAction(coilId, kg);
            if (!r.ok) setErr(r.error);
            else setOpen(false);
            router.refresh();
          })
        }
      >
        حفظ
      </button>
      <button className="text-xs" onClick={() => setOpen(false)}>
        إلغاء
      </button>
      {err && <span className="text-xs text-red-600">{err}</span>}
    </span>
  );
}
