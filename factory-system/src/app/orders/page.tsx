import Link from "next/link";
import Shell from "@/components/Shell";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fmt, ORDER_STATUS_COLORS, ORDER_STATUS_LABELS, PRIORITY_LABELS } from "@/lib/labels";

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const user = await requireUser(["SALES", "PRODUCTION_MANAGER", "STOREKEEPER"]);
  const sp = await searchParams;
  const status = sp.status && sp.status in ORDER_STATUS_LABELS ? sp.status : undefined;
  const q = sp.q?.trim();
  const orders = await prisma.order.findMany({
    where: {
      ...(status ? { status: status as never } : {}),
      ...(q ? { OR: [{ number: { contains: q } }, { customer: { name: { contains: q } } }, { project: { contains: q } }] } : {}),
    },
    include: { customer: true, lines: { select: { weightKg: true } }, workOrders: { select: { status: true } } },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  const now = new Date();
  return (
    <Shell user={user}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="h1">الأوردرات</h1>
        <form className="flex gap-2">
          <input name="q" defaultValue={q} placeholder="بحث برقم الأوردر أو العميل" className="input w-64" />
          <select name="status" defaultValue={status ?? ""} className="input w-40">
            <option value="">كل الحالات</option>
            {Object.entries(ORDER_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <button className="btn-secondary">بحث</button>
        </form>
        <a href="/api/export/orders?days=365" className="btn-secondary ms-auto">
          تصدير الأوردرات Excel
        </a>
        <a href="/api/export/lines?days=365" className="btn-secondary">
          تصدير البنود Excel
        </a>
        <Link href="/orders/new" className="btn-primary">
          + تنزيل أوردر
        </Link>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th>رقم</th>
              <th>العميل</th>
              <th>المشروع</th>
              <th>البنود</th>
              <th>الوزن كجم</th>
              <th>التسليم</th>
              <th>الأولوية</th>
              <th>الإنجاز</th>
              <th>الحالة</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => {
              const done = o.workOrders.filter((w) => w.status === "DONE").length;
              const late = o.dueDate && o.dueDate < now && !["COMPLETED", "DELIVERED", "CANCELLED"].includes(o.status);
              return (
                <tr key={o.id} className="hover:bg-slate-50">
                  <td>
                    <Link className="font-mono text-blue-700 underline" href={`/orders/${o.id}`}>
                      {o.number}
                    </Link>
                  </td>
                  <td>{o.customer.name}</td>
                  <td>{o.project}</td>
                  <td>{o.lines.length}</td>
                  <td>{fmt(o.lines.reduce((a, b) => a + b.weightKg, 0))}</td>
                  <td className={late ? "font-bold text-red-600" : ""}>{o.dueDate?.toLocaleDateString("en-GB") ?? "—"}</td>
                  <td>{PRIORITY_LABELS[o.priority]}</td>
                  <td>{o.workOrders.length ? `${done}/${o.workOrders.length}` : "—"}</td>
                  <td>
                    <span className={`badge ${ORDER_STATUS_COLORS[o.status]}`}>{ORDER_STATUS_LABELS[o.status]}</span>
                  </td>
                </tr>
              );
            })}
            {!orders.length && (
              <tr>
                <td colSpan={9} className="p-6 text-center text-slate-400">
                  لا توجد أوردرات
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}
