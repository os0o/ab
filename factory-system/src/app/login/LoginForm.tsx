"use client";
import { useActionState } from "react";
import { loginAction } from "@/app/actions";

export default function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, {});
  return (
    <form action={action} className="space-y-3">
      <label className="field">
        <span>اسم المستخدم</span>
        <input name="username" className="input" dir="ltr" autoFocus required />
      </label>
      <label className="field">
        <span>كلمة المرور</span>
        <input name="password" type="password" className="input" dir="ltr" required />
      </label>
      {state?.error && <div className="text-sm text-red-600">{state.error}</div>}
      <button className="btn-primary w-full" disabled={pending}>
        {pending ? "…" : "دخول"}
      </button>
    </form>
  );
}
