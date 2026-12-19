"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

type Result = { ok: true } | { ok: false; error: string };

/** زر ينفذ إجراء خادم ويعرض الخطأ بجانبه. التأكيد يتم بضغطتين بدل نافذة منبثقة */
export default function ActionButton({
  action,
  label,
  className = "btn-primary",
  confirmLabel,
}: {
  action: () => Promise<Result>;
  label: string;
  className?: string;
  confirmLabel?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [armed, setArmed] = useState(false);
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        className={className}
        disabled={pending}
        onClick={() => {
          if (confirmLabel && !armed) {
            setArmed(true);
            return;
          }
          setArmed(false);
          setError("");
          start(async () => {
            const r = await action();
            if (!r.ok) setError(r.error);
            router.refresh();
          });
        }}
      >
        {pending ? "…" : armed ? confirmLabel : label}
      </button>
      {error && <span className="text-sm text-red-600">{error}</span>}
    </span>
  );
}
