import Shell from "@/components/Shell";
import StateForm from "@/components/StateForm";
import ActionButton from "@/components/ActionButton";
import { DEFAULT_TRUCKS, formatTrucks } from "@/lib/calc";
import { requireUser, ROLE_LABELS } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getBendSettings, getEdgeTrim, getStandardCoilWidths } from "@/lib/settings";
import { createUserAction, saveCorrugatedProfileAction, saveSettingsAction, toggleUserAction } from "@/app/actions";
import { saveCostSettingsAction, saveMachineRatesAction, saveMaterialPricesAction } from "@/app/actions2";
import { getCalendar, getPriceList } from "@/lib/pricing";

export default async function SettingsPage() {
  const user = await requireUser([]);
  const [prices, cal, materials, misc] = await Promise.all([
    getPriceList(),
    getCalendar(),
    prisma.material.findMany({ orderBy: { id: "asc" } }),
    prisma.setting.findMany({ where: { key: { in: ["minStockKg", "companyName", "extraModules", "remnantKg", "trucks", "maxBundleKg", "overheadPct", "leadTimeDays", "coilOrderKg"] } } }),
  ]);
  const ms = Object.fromEntries(misc.map((m) => [m.key, m.value]));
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
        <h2 className="mb-2 font-bold">الواجهة</h2>
        <StateForm action={saveSettingsAction} submitLabel="حفظ" resetOnSuccess={false}>
          <label className="field md:col-span-2">
            <span>الوحدات الإضافية في القائمة (المكائن، الجدولة، الصيانة، الجودة، المشتريات)</span>
            <select name="extraModules" className="input" defaultValue={ms.extraModules ?? "0"}>
              <option value="0">مخفية: القائمة مركزة على الأوردرات والمخزون والتقارير</option>
              <option value="1">ظاهرة</option>
            </select>
          </label>
          <label className="field">
            <span>اللفة تعتبر بواقي إذا قل وزنها عن (كجم)</span>
            <input name="remnantKg" type="number" className="input" defaultValue={ms.remnantKg ?? 150} />
          </label>
        </StateForm>
      </section>

      <section className="card">
        <h2 className="mb-1 font-bold">التحميل والتسليم</h2>
        <p className="mb-2 text-sm text-slate-500">لكل شاحنة: الاسم:طول الصندوق بالمليمتر:الحمولة بالكيلو:أجرة المشوار، وبين الشاحنات فاصلة منقوطة.</p>
        <StateForm action={saveSettingsAction} submitLabel="حفظ" resetOnSuccess={false}>
          <label className="field md:col-span-3">
            <span>أنواع الشاحنات</span>
            <input name="trucks" className="input" defaultValue={ms.trucks ?? formatTrucks(DEFAULT_TRUCKS)} />
          </label>
          <label className="field">
            <span>أقصى وزن للربطة (كجم)</span>
            <input name="maxBundleKg" type="number" className="input" defaultValue={ms.maxBundleKg ?? 2000} />
          </label>
        </StateForm>
      </section>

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
        <h2 className="mb-2 font-bold">الأسعار وعرض السعر</h2>
        <StateForm action={saveMaterialPricesAction} submitLabel="حفظ أسعار المواد" resetOnSuccess={false}>
          {materials.map((m) => (
            <label key={m.id} className="field">
              <span>سعر الكيلو: {m.name}</span>
              <input name={`price_${m.id}`} type="number" step="0.01" min={0} className="input" defaultValue={m.pricePerKg} />
            </label>
          ))}
        </StateForm>
        <div className="my-4 border-t border-slate-200" />
        <StateForm action={saveSettingsAction} submitLabel="حفظ أجور التشغيل" resetOnSuccess={false}>
          <label className="field">
            <span>الثنية لكل متر طولي</span>
            <input name="bendPerMeter" type="number" step="0.01" className="input" defaultValue={prices.bendPerMeter} />
          </label>
          <label className="field">
            <span>تشكيل المسحوب لكل متر</span>
            <input name="purlinPerMeter" type="number" step="0.01" className="input" defaultValue={prices.purlinPerMeter} />
          </label>
          <label className="field">
            <span>تشكيل الزنك لكل م² مغطى</span>
            <input name="corrugatedPerM2" type="number" step="0.01" className="input" defaultValue={prices.corrugatedPerM2} />
          </label>
          <label className="field">
            <span>التشريح لكل كيلو</span>
            <input name="slittingPerKg" type="number" step="0.01" className="input" defaultValue={prices.slittingPerKg} />
          </label>
          <label className="field">
            <span>الليزر لكل متر قص</span>
            <input name="laserPerMeter" type="number" step="0.01" className="input" defaultValue={prices.laserPerMeter} />
          </label>
          <label className="field">
            <span>الليزر لكل ثقب</span>
            <input name="laserPerPierce" type="number" step="0.01" className="input" defaultValue={prices.laserPerPierce} />
          </label>
          <label className="field">
            <span>الضريبة %</span>
            <input name="vatPct" type="number" step="0.1" className="input" defaultValue={prices.vatPct} />
          </label>
          <label className="field md:col-span-3">
            <span>اسم المصنع (يظهر في عرض السعر)</span>
            <input name="companyName" className="input" defaultValue={ms.companyName ?? ""} />
          </label>
        </StateForm>
      </section>

      <section className="card">
        <h2 className="mb-1 font-bold">التكلفة وتخطيط الشراء</h2>
        <p className="mb-3 text-xs text-slate-500">
          تكلفة الكيلو تُستخدم إذا لم تُسجّل تكلفة اللفة عند استلامها. تكلفة الساعة تشمل العمالة والكهرباء والإهلاك. فترة التوريد ووزن اللفة يحددان متى وكم نشتري.
        </p>
        <StateForm action={saveCostSettingsAction} submitLabel="حفظ" resetOnSuccess={false}>
          {materials.map((m) => (
            <label key={m.id} className="field">
              <span>تكلفة شراء الكيلو: {m.name}</span>
              <input name={`cost_${m.id}`} type="number" step="0.01" min={0} className="input" defaultValue={m.costPerKg} />
            </label>
          ))}
          {machines.map((m) => (
            <label key={m.id} className="field">
              <span>تكلفة الساعة: {m.name}</span>
              <input name={`hour_${m.id}`} type="number" step="1" min={0} className="input" defaultValue={m.hourlyCost} />
            </label>
          ))}
          <label className="field">
            <span>المصاريف العامة % من التكلفة المباشرة</span>
            <input name="overheadPct" type="number" step="0.5" min={0} className="input" defaultValue={ms.overheadPct ?? 10} />
          </label>
          <label className="field">
            <span>فترة توريد الصاج (يوم)</span>
            <input name="leadTimeDays" type="number" min={0} className="input" defaultValue={ms.leadTimeDays ?? 14} />
          </label>
          <label className="field">
            <span>وزن اللفة عند الطلب (كجم)</span>
            <input name="coilOrderKg" type="number" min={0} className="input" defaultValue={ms.coilOrderKg ?? 5000} />
          </label>
        </StateForm>
      </section>

      <section className="card">
        <h2 className="mb-1 font-bold">الدوام والجدولة والمخزون</h2>
        <p className="mb-3 text-xs text-slate-500">زمن الوحدة يُستخدم في الجدولة ومؤشر OEE: دقائق لكل قطعة، وللتشريح دقائق لكل متر تشغيل.</p>
        <StateForm action={saveSettingsAction} submitLabel="حفظ" resetOnSuccess={false}>
          <label className="field">
            <span>بداية الدوام (ساعة)</span>
            <input name="shiftStart" type="number" min={0} max={23} className="input" defaultValue={cal.startHour} />
          </label>
          <label className="field">
            <span>نهاية الدوام (ساعة)</span>
            <input name="shiftEnd" type="number" min={1} max={24} className="input" defaultValue={cal.endHour} />
          </label>
          <label className="field">
            <span>حد إعادة الطلب للصنف كجم</span>
            <input name="minStockKg" type="number" className="input" defaultValue={ms.minStockKg ?? 500} />
          </label>
        </StateForm>
        <div className="my-4 border-t border-slate-200" />
        <StateForm action={saveMachineRatesAction} submitLabel="حفظ أزمنة المكائن" resetOnSuccess={false}>
          {machines.map((m) => (
            <label key={m.id} className="field">
              <span>{m.name}: دقيقة/{m.kind === "SLITTER" ? "متر" : "قطعة"}</span>
              <input name={`rate_${m.id}`} type="number" step="0.01" min={0.01} className="input" defaultValue={m.minutesPerUnit} />
            </label>
          ))}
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
