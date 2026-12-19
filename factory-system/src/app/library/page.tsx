import Shell from "@/components/Shell";
import ProfileSvg from "@/components/ProfileSvg";
import ActionButton from "@/components/ActionButton";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { deleteTemplateAction } from "@/app/actions";
import type { ColoredSide, Segment } from "@/lib/calc";

export default async function LibraryPage() {
  const user = await requireUser(["SALES", "PRODUCTION_MANAGER"]);
  const templates = await prisma.profileTemplate.findMany({ orderBy: { name: "asc" } });
  const isMgr = user.role === "ADMIN" || user.role === "PRODUCTION_MANAGER";
  return (
    <Shell user={user}>
      <h1 className="h1">مكتبة الأشكال</h1>
      <p className="text-sm text-slate-600">تظهر هذه الأشكال في محرر الرسم عند تنزيل الأوردر. لإضافة شكل جديد ارسمه في الأوردر واضغط &quot;حفظ بالمكتبة&quot;.</p>
      <div className="grid gap-3 md:grid-cols-4">
        {templates.map((t) => {
          const d = t.data as unknown as { segments: Segment[]; coloredSide?: ColoredSide };
          return (
            <div key={t.id} className="card">
              <ProfileSvg segments={d.segments} coloredSide={d.coloredSide} height={150} />
              <div className="mt-2 flex items-center">
                <span className="font-semibold">{t.name}</span>
                {isMgr && (
                  <span className="ms-auto">
                    <ActionButton action={deleteTemplateAction.bind(null, t.id)} label="حذف" confirmLabel="تأكيد" className="btn-danger py-0.5" />
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </Shell>
  );
}
