import Shell from "@/components/Shell";
import StateForm from "@/components/StateForm";
import ActionButton from "@/components/ActionButton";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { closeMaintenanceAction, createMaintenanceAction, createPlanAction, savePartAction, startMaintenanceAction, triggerPlanAction } from "@/app/actions2";
import { fmt } from "@/lib/labels";

const ST: Record<string, string> = { OPEN: "مفتوح", IN_PROGRESS: "جاري الإصلاح", DONE: "مغلق" };

export default async function MaintenancePage() {
  const user = await requireUser(["TECHNICIAN", "PRODUCTION_MANAGER", "OPERATOR"]);
  const canFix = user.role !== "OPERATOR";
  const [machines, open, done, plans, parts, users] = await Promise.all([
    prisma.machine.findMany({ orderBy: { id: "asc" } }),
    prisma.maintenanceRequest.findMany({ where: { status: { not: "DONE" } }, include: { machine: true }, orderBy: { createdAt: "asc" } }),
    prisma.maintenanceRequest.findMany({ where: { status: "DONE" }, include: { machine: true, parts: { include: { part: true } } }, orderBy: { closedAt: "desc" }, take: 20 }),
    prisma.maintenancePlan.findMany({ where: { active: true }, include: { machine: true, requests: { where: { status: { not: "DONE" } } } }, orderBy: { nextDue: "asc" } }),
    prisma.sparePart.findMany({ orderBy: { name: "asc" } }),
    prisma.user.findMany({ select: { id: true, name: true } }),
  ]);
  const uname = new Map(users.map((u) => [u.id, u.name]));
  const now = new Date();
  const soon = new Date(Date.now() + 3 * 86400000);
  const repairMins = done.filter((d) => d.kind === "BREAKDOWN" && d.closedAt).map((d) => (d.closedAt!.getTime() - d.createdAt.getTime()) / 60000);
  const mttr = repairMins.length ? repairMins.reduce((a, b) => a + b, 0) / repairMins.length : 0;

  return (
    <Shell user={user}>
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="h1">الصيانة</h1>
        <a href="/api/export/maintenance?days=365" className="btn-secondary">
          تصدير Excel
        </a>
        <span className="text-sm text-slate-600">
          طلبات مفتوحة: <b>{open.length}</b> · متوسط زمن الإصلاح (آخر 20): <b>{mttr ? `${fmt(mttr / 60, 1)} ساعة` : "—"}</b>
        </span>
      </div>

      <section className="card">
        <h2 className="mb-2 font-bold">طلبات الصيانة المفتوحة</h2>
        <div className="space-y-3">
          {open.map((r) => (
            <div key={r.id} className="rounded-lg border border-slate-200 p-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className={`badge ${r.kind === "BREAKDOWN" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>
                  {r.kind === "BREAKDOWN" ? "عطل" : "وقائية"}
                </span>
                <b>{r.machine.name}</b>
                <span>{r.description}</span>
                <span className="text-slate-500">· {r.createdAt.toLocaleString("en-GB")}</span>
                <span className="badge bg-slate-100">{ST[r.status]}</span>
                {r.technicianId && <span className="text-slate-500">الفني: {uname.get(r.technicianId)}</span>}
                {canFix && r.status === "OPEN" && (
                  <span className="ms-auto">
                    <ActionButton action={startMaintenanceAction.bind(null, r.id)} label="استلام وبدء الإصلاح" />
                  </span>
                )}
              </div>
              {canFix && r.status === "IN_PROGRESS" && (
                <div className="mt-3">
                  <StateForm action={closeMaintenanceAction} submitLabel="إغلاق الطلب">
                    <input type="hidden" name="id" value={r.id} />
                    <label className="field">
                      <span>سبب العطل</span>
                      <input name="cause" className="input" />
                    </label>
                    <label className="field">
                      <span>الإجراء الذي تم *</span>
                      <input name="actionTaken" className="input" required />
                    </label>
                    <label className="field">
                      <span>قطعة غيار مستخدمة</span>
                      <select name="partId" className="input">
                        <option value="">—</option>
                        {parts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} (متوفر {p.qty})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      <span>الكمية</span>
                      <input name="partQty" type="number" step="any" min={0} className="input" />
                    </label>
                  </StateForm>
                </div>
              )}
            </div>
          ))}
          {!open.length && <div className="text-center text-sm text-slate-400">لا توجد طلبات مفتوحة</div>}
        </div>
      </section>

      <section className="card">
        <h2 className="mb-2 font-bold">بلاغ جديد</h2>
        <StateForm action={createMaintenanceAction} submitLabel="إرسال البلاغ">
          <label className="field">
            <span>الماكينة</span>
            <select name="machineId" className="input">
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>النوع</span>
            <select name="kind" className="input">
              <option value="BREAKDOWN">عطل (توقف الماكينة)</option>
              <option value="PREVENTIVE">صيانة بدون توقف</option>
            </select>
          </label>
          <label className="field md:col-span-2">
            <span>الوصف</span>
            <input name="description" className="input" required />
          </label>
        </StateForm>
      </section>

      <section className="card">
        <h2 className="mb-2 font-bold">الصيانة الوقائية المجدولة</h2>
        <table className="table mb-3">
          <thead>
            <tr>
              <th>الماكينة</th>
              <th>المهمة</th>
              <th>كل</th>
              <th>آخر تنفيذ</th>
              <th>الموعد القادم</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {plans.map((p) => (
              <tr key={p.id}>
                <td>{p.machine.name}</td>
                <td>{p.title}</td>
                <td>{p.everyDays} يوم</td>
                <td>{p.lastDone?.toLocaleDateString("en-GB") ?? "—"}</td>
                <td className={p.nextDue < now ? "font-bold text-red-600" : p.nextDue < soon ? "font-bold text-amber-600" : ""}>
                  {p.nextDue.toLocaleDateString("en-GB")} {p.nextDue < now ? "(متأخرة)" : p.nextDue < soon ? "(قريباً)" : ""}
                </td>
                <td>
                  {canFix &&
                    (p.requests.length ? (
                      <span className="text-xs text-slate-500">طلب مفتوح</span>
                    ) : (
                      <ActionButton action={triggerPlanAction.bind(null, p.id)} label="فتح طلب الآن" className="btn-secondary py-0.5" />
                    ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {canFix && (
          <StateForm action={createPlanAction} submitLabel="إضافة خطة">
            <label className="field">
              <span>الماكينة</span>
              <select name="machineId" className="input">
                {machines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>المهمة</span>
              <input name="title" className="input" placeholder="تشحيم، تغيير زيت الهيدروليك…" required />
            </label>
            <label className="field">
              <span>التكرار بالأيام</span>
              <input name="everyDays" type="number" min={1} className="input" required />
            </label>
            <label className="field">
              <span>أول موعد</span>
              <input name="nextDue" type="date" className="input" />
            </label>
          </StateForm>
        )}
      </section>

      <section className="card">
        <h2 className="mb-2 font-bold">قطع الغيار</h2>
        <table className="table mb-3">
          <thead>
            <tr>
              <th>الكود</th>
              <th>الاسم</th>
              <th>الكمية</th>
              <th>الحد الأدنى</th>
            </tr>
          </thead>
          <tbody>
            {parts.map((p) => (
              <tr key={p.id}>
                <td className="font-mono">{p.code}</td>
                <td>{p.name}</td>
                <td className={p.qty <= p.minQty ? "font-bold text-red-600" : ""}>
                  {p.qty} {p.unit} {p.qty <= p.minQty && "⚠"}
                </td>
                <td>{p.minQty}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {canFix && (
          <StateForm action={savePartAction} submitLabel="إضافة / تحديث قطعة">
            <label className="field">
              <span>الكود</span>
              <input name="code" className="input" dir="ltr" required />
            </label>
            <label className="field">
              <span>الاسم</span>
              <input name="name" className="input" required />
            </label>
            <label className="field">
              <span>الكمية</span>
              <input name="qty" type="number" step="any" className="input" required />
            </label>
            <label className="field">
              <span>الحد الأدنى</span>
              <input name="minQty" type="number" step="any" className="input" />
            </label>
          </StateForm>
        )}
      </section>

      <section className="card overflow-x-auto">
        <h2 className="mb-2 font-bold">سجل الصيانة (آخر 20)</h2>
        <table className="table">
          <thead>
            <tr>
              <th>الماكينة</th>
              <th>النوع</th>
              <th>الوصف</th>
              <th>السبب</th>
              <th>الإجراء</th>
              <th>قطع الغيار</th>
              <th>المدة</th>
              <th>الفني</th>
            </tr>
          </thead>
          <tbody>
            {done.map((d) => (
              <tr key={d.id}>
                <td>{d.machine.name}</td>
                <td>{d.kind === "BREAKDOWN" ? "عطل" : "وقائية"}</td>
                <td>{d.description}</td>
                <td>{d.cause}</td>
                <td>{d.actionTaken}</td>
                <td>{d.parts.map((p) => `${p.part.name} × ${p.qty}`).join("، ")}</td>
                <td>{d.closedAt ? `${fmt((d.closedAt.getTime() - d.createdAt.getTime()) / 3600000, 1)} س` : ""}</td>
                <td>{d.technicianId ? uname.get(d.technicianId) : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </Shell>
  );
}
