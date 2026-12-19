"use client";
import { useActionState, useEffect, useRef } from "react";

type S = { error?: string; ok?: boolean };

/** نموذج يرسل لإجراء خادم ويعرض الخطأ أو النجاح */
export default function StateForm({
  action,
  children,
  submitLabel,
  className = "grid gap-3 md:grid-cols-4",
  resetOnSuccess = true,
}: {
  action: (s: S, f: FormData) => Promise<S>;
  children: React.ReactNode;
  submitLabel: string;
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <form ref={ref} action={formAction} className={className}>
      {children}
      <div className="col-span-full flex items-center gap-3">
        <button className="btn-primary" disabled={pending}>
          {pending ? "…" : submitLabel}
        </button>
        {state.error && <span className="text-sm text-red-600">{state.error}</span>}
        {state.ok && <span className="text-sm text-green-700">تم الحفظ</span>}
      </div>
    </form>
  );
}
