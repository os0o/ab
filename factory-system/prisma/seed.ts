// بيانات أولية: المكائن الخمس، المواد، أنواع الزنك، أشكال جاهزة، لفات تجريبية، ومستخدمون
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const machines = [
    { code: "SLT-1", name: "ماكينة التشريح", kind: "SLITTER" as const, maxThickMm: 3 },
    { code: "BRK-3", name: "الطعاجة 3 متر", kind: "BRAKE_3M" as const, maxLengthMm: 3000, maxThickMm: 3 },
    { code: "BRK-6", name: "الطعاجة 6 متر", kind: "BRAKE_6M" as const, maxLengthMm: 6000, maxThickMm: 3 },
    { code: "CZ-1", name: "ماكينة المسحوب سي وزد", kind: "PURLIN_CZ" as const, maxThickMm: 3 },
    { code: "CRG-1", name: "ماكينة الزنك المضلع", kind: "CORRUGATED" as const, maxThickMm: 0.8 },
  ];
  for (const m of machines) await prisma.machine.upsert({ where: { code: m.code }, create: m, update: {} });

  for (const m of [
    { name: "مجلفن", densityKgM3: 7850 },
    { name: "ملون (مدهون)", densityKgM3: 7850 },
    { name: "ألمنيوم", densityKgM3: 2700 },
  ])
    await prisma.material.upsert({ where: { name: m.name }, create: m, update: {} });

  for (const p of [
    { code: "TR-1000", name: "شبه منحرف", coilWidthMm: 1220, coverWidthMm: 1000 },
    { code: "CR-1000", name: "مموج", coilWidthMm: 1220, coverWidthMm: 1050 },
  ])
    await prisma.corrugatedProfile.upsert({ where: { code: p.code }, create: p, update: {} });

  const settings: Record<string, string> = {
    kFactor: "0.33",
    radiusFactor: "1",
    hemFactor: "0.5",
    coilWidths: "1000,1220,1250",
    edgeTrimMm: "10",
    minStockKg: "500",
    colors: "مجلفن سادة,أبيض,رمادي,أزرق,أحمر,أخضر,بيج",
    thicknesses: "0.4,0.5,0.6,0.7,0.8,1,1.2,1.5,2,2.5,3",
  };
  for (const [key, value] of Object.entries(settings)) await prisma.setting.upsert({ where: { key }, create: { key, value }, update: {} });

  const templates = [
    { name: "زاوية 90°", segments: [{ length: 50, angle: 90 }, { length: 50, angle: 0 }] },
    { name: "كابينة (قناة U)", segments: [{ length: 50, angle: 270 }, { length: 100, angle: 0 }, { length: 50, angle: 90 }] },
    { name: "قبعة سقف (ريدج)", segments: [{ length: 20, angle: 90 }, { length: 150, angle: 15 }, { length: 150, angle: 345 }, { length: 20, angle: 270 }] },
    { name: "مزراب", segments: [{ length: 15, angle: 180 }, { length: 120, angle: 270 }, { length: 150, angle: 0 }, { length: 100, angle: 90 }, { length: 15, angle: 0 }] },
    { name: "فلاشنج Z", segments: [{ length: 40, angle: 0 }, { length: 60, angle: 90 }, { length: 40, angle: 0 }] },
  ];
  for (const t of templates)
    await prisma.profileTemplate.upsert({ where: { name: t.name }, create: { name: t.name, data: { segments: t.segments, coloredSide: "left" } }, update: {} });

  const galv = await prisma.material.findUniqueOrThrow({ where: { name: "مجلفن" } });
  const painted = await prisma.material.findUniqueOrThrow({ where: { name: "ملون (مدهون)" } });
  const coils = [
    { code: "C-1001", materialId: galv.id, thicknessMm: 0.5, color: "مجلفن سادة", widthMm: 1220, weightKg: 5000 },
    { code: "C-1002", materialId: galv.id, thicknessMm: 2, color: "مجلفن سادة", widthMm: 1250, weightKg: 8000 },
    { code: "C-1003", materialId: painted.id, thicknessMm: 0.5, color: "أبيض", widthMm: 1220, weightKg: 4000 },
    { code: "C-1004", materialId: painted.id, thicknessMm: 0.4, color: "أبيض", widthMm: 1220, weightKg: 3500 },
    { code: "C-1005", materialId: galv.id, thicknessMm: 1.5, color: "مجلفن سادة", widthMm: 1000, weightKg: 6000 },
  ];
  for (const c of coils) {
    const exists = await prisma.coil.findUnique({ where: { code: c.code } });
    if (!exists)
      await prisma.coil.create({ data: { ...c, remainingKg: c.weightKg, movements: { create: { type: "RECEIPT", kg: c.weightKg, reference: "رصيد افتتاحي" } } } });
  }

  const pass = process.env.SEED_PASSWORD || "123456";
  const hash = await bcrypt.hash(pass, 10);
  const slitter = await prisma.machine.findUniqueOrThrow({ where: { code: "SLT-1" } });
  const brk3 = await prisma.machine.findUniqueOrThrow({ where: { code: "BRK-3" } });
  const users = [
    { username: "admin", name: "مدير النظام", role: "ADMIN" as const },
    { username: "manager", name: "مدير الإنتاج", role: "PRODUCTION_MANAGER" as const },
    { username: "sales", name: "موظف المبيعات", role: "SALES" as const },
    { username: "store", name: "أمين المخزن", role: "STOREKEEPER" as const },
    { username: "slitter", name: "مشغل التشريح", role: "OPERATOR" as const, machineId: slitter.id },
    { username: "brake3", name: "مشغل الطعاجة 3م", role: "OPERATOR" as const, machineId: brk3.id },
  ];
  for (const u of users) await prisma.user.upsert({ where: { username: u.username }, create: { ...u, passwordHash: hash }, update: {} });
  console.log(`Seed done. Users: ${users.map((u) => u.username).join(", ")} / password: ${pass}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
