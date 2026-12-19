import Shell from "@/components/Shell";
import StateForm from "@/components/StateForm";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { addScrapReasonAction } from "@/app/actions2";
import { fmt } from "@/lib/labels";

export default async function QualityPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const user = await requireUser(["QUALITY", "PRODUCTION_MANAGER"]);
  const days = Math.min(365, Math.max(1, Number((await searchParams).days) || 30));
  const since = new Date(Date.now() - days * 86400000);
  const [reasons, logs] = await Promise.all([
    prisma.scrapReason.findMany({ orderBy: { name: "asc" } }),
    prisma.productionLog.findMany({
      where: { createdAt: { gte: since } },
      include: { scrapReason: true, workOrder: { include: { machine: true, line: true, order: true } }, user: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  const byReason = new Map<string, number>();
  const byMachine = new Map<string, { good: number; scrap: number }>();
  let good = 0;
  let scrap = 0;
  for (const l of logs) {
    good += l.goodQty;
    scrap += l.scrapQty;
    if (l.scrapQty) byReason.set(l.scrapReason?.name ?? "غير محدد", (byReason.get(l.scrapReason?.name ?? "غير محدد") ?? 0) + l.scrapQty);
    const m = byMachine.get(l.workOrder.machine.name) ?? { good: 0, scrap: 0 };
    m.good += l.goodQty;
    m.scrap += l.scrapQty;
    byMachine.set(l.workOrder.machine.name, m);
  }
  const reasonRows = [...byReason].sort((a, b) => b[1] - a[1]);
  const maxR = reasonRows[0]?.[1] ?? 1;
  return (
    <Shell user={user}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="h1">الجودة والتالف</h1>
        <form className="flex items-center gap-2 text-sm">
          آخر
          <select name="days" defaultValue={days} className="input w-24">
            {[7, 30, 90, 365].map((d) => (
              <option key={d} value={d}>
                {d} يوم
              </option>
            ))}
          </select>
          <button className="btn-secondary">عرض</button>
        </form>
        <a className="btn-secondary ms-auto" href={`/api/export/production?days=${days}`}>
          تصدير Excel
        </a>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <div className="card">
          <div className="text-sm text-slate-500">إنتاج سليم</div>
          <div className="text-2xl font-bold text-green-700">{good}</div>
        </div>
        <div className="card">
          <div className="text-sm text-slate-500">تالف</div>
          <div className="text-2xl font-bold text-red-600">{scrap}</div>
        </div>
        <div className="card">
          <div className="text-sm text-slate-500">نسبة التالف</div>
          <div className="text-2xl font-bold">{good + scrap ? `${fmt((scrap / (good + scrap)) * 100)}%` : "—"}</div>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <section className="card">
          <h2 className="mb-2 font-bold">التالف حسب السبب</h2>
          {reasonRows.map(([r, q]) => (
            <div key={r} className="mb-2 text-sm">
              <div className="flex justify-between">
                <span>{r}</span>
                <b>{q}</b>
              </div>
              <div className="h-2 rounded bg-slate-100">
                <div className="h-2 rounded bg-red-400" style={{ width: `${(q / maxR) * 100}%` }} />
              </div>
            </div>
          ))}
          {!reasonRows.length && <div className="text-sm text-slate-400">لا يوجد تالف في هذه الفترة</div>}
        </section>
        <section className="card">
          <h2 className="mb-2 font-bold">حسب الماكينة</h2>
          <table className="table">
            <thead>
              <tr>
                <th>الماكينة</th>
                <th>سليم</th>
                <th>تالف</th>
                <th>النسبة</th>
              </tr>
            </thead>
            <tbody>
              {[...byMachine].map(([m, v]) => (
                <tr key={m}>
                  <td>{m}</td>
                  <td>{v.good}</td>
                  <td>{v.scrap}</td>
                  <td>{v.good + v.scrap ? `${fmt((v.scrap / (v.good + v.scrap)) * 100)}%` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
      <section className="card overflow-x-auto">
        <h2 className="mb-2 font-bold">سجلات التالف</h2>
        <table className="table">
          <thead>
            <tr>
              <th>التاريخ</th>
              <th>الأوردر</th>
              <th>الماكينة</th>
              <th>البند</th>
              <th>التالف</th>
              <th>السبب</th>
              <th>المشغل</th>
              <th>ملاحظة</th>
            </tr>
          </thead>
          <tbody>
            {logs
              .filter((l) => l.scrapQty > 0)
              .slice(0, 50)
              .map((l) => (
                <tr key={l.id}>
                  <td>{l.createdAt.toLocaleString("en-GB")}</td>
                  <td className="font-mono" dir="ltr">
                    {l.workOrder.order.number}
                  </td>
                  <td>{l.workOrder.machine.name}</td>
                  <td>{l.workOrder.line?.title ?? "تشريح"}</td>
                  <td>{l.scrapQty}</td>
                  <td>{l.scrapReason?.name ?? "—"}</td>
                  <td>{l.user.name}</td>
                  <td>{l.note}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </section>
      <section className="card">
        <h2 className="mb-2 font-bold">أسباب التالف</h2>
        <div className="mb-3 flex flex-wrap gap-2">
          {reasons.map((r) => (
            <span key={r.id} className="badge bg-slate-100 text-sm">
              {r.name}
            </span>
          ))}
        </div>
        <StateForm action={addScrapReasonAction} submitLabel="إضافة سبب">
          <label className="field md:col-span-2">
            <span>سبب جديد</span>
            <input name="name" className="input" required />
          </label>
        </StateForm>
      </section>
    </Shell>
  );
}
