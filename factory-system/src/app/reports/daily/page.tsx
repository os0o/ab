import Link from "next/link";
import Shell from "@/components/Shell";
import PrintButton from "@/components/PrintButton";
import CopyButton from "@/components/CopyButton";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { dailyReport, whatsappSummary } from "@/lib/dailyReport";
import { SHIPMENT_STATUS_LABELS } from "@/lib/shipLabels";
import { fmt, ORDER_STATUS_LABELS } from "@/lib/labels";

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function shift(date: string, days: number) {
  const [y, m, d] = date.split("-").map(Number);
  const x = new Date(y, m - 1, d + days);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}

export default async function DailyReportPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const user = await requireUser(["PRODUCTION_MANAGER", "STOREKEEPER", "SALES"]);
  const sp = await searchParams;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : today();
  const [r, company] = await Promise.all([dailyReport(date), prisma.setting.findUnique({ where: { key: "companyName" } })]);
  const text = whatsappSummary(r, company?.value ?? "");
  const t = (kg: number) => fmt(kg / 1000, 2);
  const scrapPct = r.totals.goodKg + r.totals.scrapKg ? (r.totals.scrapKg / (r.totals.goodKg + r.totals.scrapKg)) * 100 : 0;
  const rec = r.stockRows.reduce((a, s) => a + s.receipts, 0);
  const iss = r.stockRows.reduce((a, s) => a + s.issues, 0);

  const Kpi = ({ k, v, sub, tone = "" }: { k: string; v: string; sub?: string; tone?: string }) => (
    <div className="card">
      <div className="text-xs text-slate-500">{k}</div>
      <div className={`text-2xl font-bold ${tone}`}>{v}</div>
      {sub && <div className="text-xs text-slate-500">{sub}</div>}
    </div>
  );

  return (
    <Shell user={user}>
      <div className="no-print flex flex-wrap items-center gap-2">
        <h1 className="h1">التقرير اليومي</h1>
        <Link className="btn-secondary" href={`/reports/daily?date=${shift(date, -1)}`}>
          → اليوم السابق
        </Link>
        <form className="flex gap-2">
          <input type="date" name="date" defaultValue={date} className="input w-44" />
          <button className="btn-secondary">عرض</button>
        </form>
        <Link className="btn-secondary" href={`/reports/daily?date=${shift(date, 1)}`}>
          اليوم التالي ←
        </Link>
        <div className="ms-auto flex gap-2">
          <CopyButton text={text} label="نسخ ملخص للواتساب" />
          <PrintButton />
        </div>
      </div>
      <div className="hidden text-xl font-bold print:block">
        التقرير اليومي {company?.value ? `- ${company.value}` : ""} · {date}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4 xl:grid-cols-7">
        <Kpi k="الإنتاج" v={`${t(r.totals.goodKg)} طن`} sub={`${r.totals.goodPcs} قطعة`} tone="text-green-700" />
        <Kpi k="متر طولي" v={fmt(r.totals.linearM)} sub="مدادات وفلاشنج وزنك" />
        <Kpi k="زنك م² مغطى" v={fmt(r.totals.m2)} />
        <Kpi k="التالف" v={`${fmt(r.totals.scrapKg)} كجم`} sub={`${scrapPct.toFixed(2)}%`} tone={scrapPct > 3 ? "text-red-600" : ""} />
        <Kpi k="حركة اللفات" v={`${t(iss)} طن`} sub={`صادر · وارد ${t(rec)} طن`} />
        <Kpi k="أوردرات جديدة" v={String(r.created.length)} sub={`${t(r.created.reduce((a, o) => a + o.kg, 0))} طن`} />
        <Kpi k="الشحن" v={`${t(r.shipments.reduce((a, s) => a + s.kg, 0))} طن`} sub={`${r.shipments.length} شاحنة · مستلمة ${r.deliveredCount}`} />
      </div>

      <section className="card overflow-x-auto">
        <h2 className="mb-2 font-bold">إنتاج المكائن</h2>
        <table className="table">
          <thead>
            <tr>
              <th>الماكينة</th>
              <th>قطع سليمة</th>
              <th>متر طولي</th>
              <th>م²</th>
              <th>م قص ليزر</th>
              <th>الوزن طن</th>
              <th>تالف</th>
              <th>تالف كجم</th>
              <th>توقف</th>
            </tr>
          </thead>
          <tbody>
            {r.machineRows.map((m) => (
              <tr key={m.id}>
                <td className="font-semibold">{m.name}</td>
                <td>{m.kind === "SLITTER" ? "—" : m.goodPcs}</td>
                <td>{m.kind === "LASER" ? "—" : fmt(m.linearM)}</td>
                <td>{m.m2 ? fmt(m.m2) : "—"}</td>
                <td>{m.kind === "LASER" ? fmt(m.cutM) : "—"}</td>
                <td>{t(m.goodKg)}</td>
                <td>{m.scrapPcs || "—"}</td>
                <td className={m.scrapKg ? "text-red-600" : ""}>{m.scrapKg ? fmt(m.scrapKg) : "—"}</td>
                <td className={m.downtimeMin ? "font-bold text-red-600" : ""}>{m.downtimeMin ? `${fmt(m.downtimeMin / 60, 1)} س` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-2 text-xs text-slate-500">إجمالي الإنتاج يحسب ماكينات التشكيل فقط، لأن التشريح مرحلة وسيطة. التشريح بالمتر الطولي للتشغيل.</div>
      </section>

      <div className="grid gap-3 md:grid-cols-2">
        <section className="card overflow-x-auto">
          <h2 className="mb-2 font-bold">الاستهلاك الفعلي مقابل النظري</h2>
          {r.variance.length ? (
            <table className="table">
              <thead>
                <tr>
                  <th>الأوردر</th>
                  <th>الماكينة</th>
                  <th>النظري</th>
                  <th>الفعلي</th>
                  <th>الفرق</th>
                </tr>
              </thead>
              <tbody>
                {r.variance.map((v, i) => (
                  <tr key={i}>
                    <td dir="ltr" className="font-mono">
                      {v.order}
                    </td>
                    <td>{v.machine}</td>
                    <td>{fmt(v.theoreticalKg)}</td>
                    <td>{fmt(v.actualKg)}</td>
                    <td className={v.diffPct > 3 ? "font-bold text-red-600" : v.diffPct < -3 ? "text-amber-600" : "text-green-700"}>
                      {v.diffKg > 0 ? "+" : ""}
                      {fmt(v.diffKg)} كجم ({v.diffPct}%){!v.finished && " · جاري"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="text-sm text-slate-400">لا يوجد صرف بالميزان في هذا اليوم</div>
          )}
          {r.theoreticalIssueKg > 0 && <div className="mt-2 text-xs text-amber-700">صُرف {fmt(r.theoreticalIssueKg)} كجم بالحساب النظري (بدون وزن ميزان).</div>}
        </section>
        <section className="card">
          <h2 className="mb-2 font-bold">أسباب التالف</h2>
          {r.scrapReasons.length ? (
            <ul className="space-y-1 text-sm">
              {r.scrapReasons.map(([k, q]) => (
                <li key={k} className="flex justify-between">
                  <span>{k}</span>
                  <b>{q}</b>
                </li>
              ))}
            </ul>
          ) : (
            <div className="text-sm text-slate-400">لا يوجد تالف</div>
          )}
        </section>
      </div>

      <section className="card overflow-x-auto">
        <h2 className="mb-2 font-bold">حركة المخزون: لفات وألواح (كجم)</h2>
        <table className="table">
          <thead>
            <tr>
              <th>الصنف</th>
              <th>رصيد أول اليوم</th>
              <th>وارد</th>
              <th>صادر</th>
              <th>تسوية</th>
              <th>رصيد آخر اليوم</th>
              <th>العدد</th>
            </tr>
          </thead>
          <tbody>
            {r.stockRows.map((s) => (
              <tr key={s.key}>
                <td>{s.key}</td>
                <td>{fmt(s.opening)}</td>
                <td className={s.receipts ? "text-green-700" : ""}>{s.receipts ? `+${fmt(s.receipts)}` : "—"}</td>
                <td className={s.issues ? "text-red-600" : ""}>{s.issues ? `−${fmt(s.issues)}` : "—"}</td>
                <td>{s.adjust ? fmt(s.adjust) : "—"}</td>
                <td className="font-bold">{fmt(s.closing)}</td>
                <td>{s.coils}</td>
              </tr>
            ))}
            <tr className="font-bold">
              <td>الإجمالي</td>
              <td>{fmt(r.stockRows.reduce((a, s) => a + s.opening, 0))}</td>
              <td>{fmt(rec)}</td>
              <td>{fmt(iss)}</td>
              <td>{fmt(r.stockRows.reduce((a, s) => a + s.adjust, 0))}</td>
              <td>{fmt(r.stockRows.reduce((a, s) => a + s.closing, 0))}</td>
              <td />
            </tr>
          </tbody>
        </table>
      </section>

      <div className="grid gap-3 md:grid-cols-2">
        <section className="card">
          <h2 className="mb-2 font-bold">أوردرات اليوم</h2>
          <div className="mb-2 text-sm">
            معتمدة: <b>{r.approvedCount}</b> · مكتملة: <b>{r.completedOrders.length}</b> · شحنات مستلمة: <b>{r.deliveredCount}</b>
          </div>
          <table className="table">
            <tbody>
              {r.created.map((o) => (
                <tr key={o.id}>
                  <td>
                    <Link href={`/orders/${o.id}`} className="font-mono underline" dir="ltr">
                      {o.number}
                    </Link>
                  </td>
                  <td>{o.customer}</td>
                  <td>{t(o.kg)} طن</td>
                  <td>{ORDER_STATUS_LABELS[o.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!r.created.length && <div className="text-sm text-slate-400">لا توجد أوردرات جديدة</div>}
        </section>
        <section className="card">
          <h2 className="mb-2 font-bold text-red-700">الأوردرات المتأخرة الآن</h2>
          {r.late.length ? (
            <table className="table">
              <tbody>
                {r.late.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <Link href={`/orders/${o.id}`} className="font-mono underline" dir="ltr">
                        {o.number}
                      </Link>
                    </td>
                    <td>{o.customer}</td>
                    <td>{o.due.toLocaleDateString("en-GB")}</td>
                    <td>{o.progress}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="text-sm text-green-700">لا توجد أوردرات متأخرة</div>
          )}
        </section>
      </div>

      {r.shipments.length > 0 && (
        <section className="card overflow-x-auto">
          <h2 className="mb-2 font-bold">الشاحنات التي خرجت اليوم</h2>
          <table className="table">
            <thead>
              <tr>
                <th>السند</th>
                <th>الأوردر</th>
                <th>العميل</th>
                <th>الشاحنة</th>
                <th>القطع</th>
                <th>الوزن</th>
                <th>الحالة</th>
              </tr>
            </thead>
            <tbody>
              {r.shipments.map((s) => (
                <tr key={s.id}>
                  <td>
                    <Link href={`/shipments/${s.id}`} className="font-mono underline" dir="ltr">
                      {s.number}
                    </Link>
                  </td>
                  <td dir="ltr" className="text-end">
                    {s.order}
                  </td>
                  <td>{s.customer}</td>
                  <td>{s.truck}</td>
                  <td>{s.pcs}</td>
                  <td>{t(s.kg)} طن</td>
                  <td>{SHIPMENT_STATUS_LABELS[s.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="card no-print">
        <h2 className="mb-2 font-bold">ملخص الواتساب</h2>
        <pre className="whitespace-pre-wrap rounded-xl bg-slate-50 p-4 font-sans text-sm leading-7" dir="rtl">
          {text}
        </pre>
      </section>
    </Shell>
  );
}
