import Shell from "@/components/Shell";
import StateForm from "@/components/StateForm";
import ActionButton from "@/components/ActionButton";
import { requireUser, ROLE_LABELS } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getBendSettings, getEdgeTrim, getStandardCoilWidths } from "@/lib/settings";
import { createUserAction, saveCorrugatedProfileAction, saveSettingsAction, toggleUserAction } from "@/app/actions";

export default async function SettingsPage() {
  const user = await requireUser([]);
  const [bend, widths, trim, users, machines, profiles] = await Promise.all([
    getBendSettings(),
    getStandardCoilWidths(),
    getEdgeTrim(),
    prisma.user.findMany({ include: { machine: true }, orderBy: { id: "asc" } }),
    prisma.machine.findMany({ orderBy: { id: "asc" } }),
    prisma.corrugatedProfile.findMany({ orderBy: { id: "asc" } }),
  ]);
  return (
    <Shell user={user}>
      <h1 className="h1">الإعدادات</h1>

      <section className="card">
        <h2 className="mb-1 font-bold">حساب الثني والتشريح</h2>
        <p className="mb-3 text-xs text-slate-500">
          عرض الفرد = مجموع الأبعاد الخارجية − خصم كل ثنية. خصم الثنية = 2(R+T)·tan(θ/2) − (πθ/180)(R + K·T)، حيث R = معامل نصف القطر × السماكة.
        </p>
        <StateForm action={saveSettingsAction} submitLabel="حفظ" resetOnSuccess={false}>
          <label className="field">
            <span>معامل K</span>
            <input name="kFactor" className="input" type="number" step="0.01" defaultValue={bend.kFactor} />
          </label>
          <label className="field">
            <span>معامل نصف القطر الداخلي (× السماكة)</span>
            <input name="radiusFactor" className="input" type="number" step="0.1" defaultValue={bend.radiusFactor} />
          </label>
          <label className="field">
            <span>خصم الثنية المقفولة 180° (× السماكة)</span>
            <input name="hemFactor" className="input" type="number" step="0.1" defaultValue={bend.hemFactor} />
          </label>
          <label className="field">
            <span>هامش حواف التشريح مم</span>
            <input name="edgeTrimMm" className="input" type="number" defaultValue={trim} />
          </label>
          <label className="field md:col-span-2">
            <span>عروض اللفات القياسية (مفصولة بفاصلة)</span>
            <input name="coilWidths" className="input" dir="ltr" defaultValue={widths.join(",")} />
          </label>
        </StateForm>
      </section>

      <section className="card">
        <h2 className="mb-2 font-bold">أنواع الزنك المضلع</h2>
        <table className="table mb-3">
          <thead>
            <tr>
              <th>الكود</th>
              <th>الاسم</th>
              <th>عرض اللفة مم</th>
              <th>العرض المغطى مم</th>
            </tr>
          </thead>
          <tbody>
            {profiles.map((p) => (
              <tr key={p.id}>
                <td>{p.code}</td>
                <td>{p.name}</td>
                <td>{p.coilWidthMm}</td>
                <td>{p.coverWidthMm}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <StateForm action={saveCorrugatedProfileAction} submitLabel="إضافة / تحديث">
          <label className="field">
            <span>الكود</span>
            <input name="code" className="input" dir="ltr" required />
          </label>
          <label className="field">
            <span>الاسم</span>
            <input name="name" className="input" required />
          </label>
          <label className="field">
            <span>عرض اللفة مم</span>
            <input name="coilWidthMm" type="number" className="input" required />
          </label>
          <label className="field">
            <span>العرض المغطى مم</span>
            <input name="coverWidthMm" type="number" className="input" required />
          </label>
        </StateForm>
      </section>

      <section className="card">
        <h2 className="mb-2 font-bold">المستخدمون</h2>
        <table className="table mb-3">
          <thead>
            <tr>
              <th>الاسم</th>
              <th>المستخدم</th>
              <th>الدور</th>
              <th>الماكينة</th>
              <th>الحالة</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td>
                <td dir="ltr" className="text-start">
                  {u.username}
                </td>
                <td>{ROLE_LABELS[u.role]}</td>
                <td>{u.machine?.name ?? "—"}</td>
                <td>{u.active ? "فعال" : "موقوف"}</td>
                <td>
                  {u.id !== user.id && (
                    <ActionButton action={toggleUserAction.bind(null, u.id)} label={u.active ? "إيقاف" : "تفعيل"} className="btn-secondary py-0.5" />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <StateForm action={createUserAction} submitLabel="إضافة مستخدم">
          <label className="field">
            <span>الاسم</span>
            <input name="name" className="input" required />
          </label>
          <label className="field">
            <span>اسم الدخول</span>
            <input name="username" className="input" dir="ltr" required />
          </label>
          <label className="field">
            <span>كلمة المرور</span>
            <input name="password" type="password" className="input" dir="ltr" required minLength={6} />
          </label>
          <label className="field">
            <span>الدور</span>
            <select name="role" className="input">
              {Object.entries(ROLE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>الماكينة (للمشغل)</span>
            <select name="machineId" className="input">
              <option value="">—</option>
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        </StateForm>
      </section>
    </Shell>
  );
}
