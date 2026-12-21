// بيانات أولية: المكائن الخمس، المواد، أنواع الزنك، أشكال جاهزة، لفات تجريبية، ومستخدمون
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const machines = [
    { code: "SLT-1", name: "ماكينة التشريح", kind: "SLITTER" as const, maxThickMm: 3, minutesPerUnit: 0.1 },
    { code: "BRK-3", name: "الطعاجة 3 متر", kind: "BRAKE_3M" as const, maxLengthMm: 3000, maxThickMm: 3, minutesPerUnit: 1.5 },
    { code: "BRK-6", name: "الطعاجة 6 متر", kind: "BRAKE_6M" as const, maxLengthMm: 6000, maxThickMm: 3, minutesPerUnit: 2.5 },
    { code: "CZ-1", name: "ماكينة المسحوب سي وزد", kind: "PURLIN_CZ" as const, maxThickMm: 3, minutesPerUnit: 1 },
    { code: "CRG-1", name: "ماكينة الزنك المضلع", kind: "CORRUGATED" as const, maxThickMm: 0.8, minutesPerUnit: 0.8 },
    { code: "LSR-1", name: "ماكينة الليزر", kind: "LASER" as const, maxLengthMm: 6000, maxThickMm: 25, minutesPerUnit: 1 },
  ];
  for (const m of machines) await prisma.machine.upsert({ where: { code: m.code }, create: m, update: {} });
  // تكلفة تشغيل الساعة التقديرية (ريال): تُعدّل من الإعدادات، ولا تغيّر قيمة أدخلها المستخدم
  const hourly: Record<string, number> = { "SLT-1": 120, "BRK-3": 70, "BRK-6": 90, "CZ-1": 110, "CRG-1": 100, "LSR-1": 180 };
  for (const [code, hourlyCost] of Object.entries(hourly)) await prisma.machine.updateMany({ where: { code, hourlyCost: 0 }, data: { hourlyCost } });

  for (const m of [
    { name: "مجلفن", densityKgM3: 7850, pricePerKg: 4.5 },
    { name: "ملون (مدهون)", densityKgM3: 7850, pricePerKg: 5.5 },
    { name: "ألمنيوم", densityKgM3: 2700, pricePerKg: 14 },
    { name: "حديد أسود (ألواح)", densityKgM3: 7850, pricePerKg: 3.2 },
  ])
    await prisma.material.upsert({ where: { name: m.name }, create: m, update: {} });
  // تكلفة شراء الكيلو التقديرية
  const cost: Record<string, number> = { "مجلفن": 3.8, "ملون (مدهون)": 4.7, "ألمنيوم": 12, "حديد أسود (ألواح)": 2.7 };
  for (const [name, costPerKg] of Object.entries(cost)) await prisma.material.updateMany({ where: { name, costPerKg: 0 }, data: { costPerKg } });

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
    colors: "مجلفن سادة,أبيض,رمادي,أزرق,أحمر,أخضر,بيج,أسود",
    thicknesses: "0.4,0.5,0.6,0.7,0.8,1,1.2,1.5,2,2.5,3,6,8,10,12,16,20",
    bendPerMeter: "1",
    purlinPerMeter: "2",
    corrugatedPerM2: "3",
    laserPerMeter: "1.5",
    laserPerPierce: "0.25",
    slittingPerKg: "0.1",
    vatPct: "15",
    shiftStart: "7",
    shiftEnd: "17",
    overheadPct: "10",
    leadTimeDays: "14",
    coilOrderKg: "5000",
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
  const black = await prisma.material.findUniqueOrThrow({ where: { name: "حديد أسود (ألواح)" } });
  const plate = (t: number, n: number) => Math.round(((1500 * 3000 * t * 7850) / 1e9) * n * 10) / 10;
  const plates = [
    { code: "P-2001", materialId: black.id, thicknessMm: 16, color: "أسود", widthMm: 1500, weightKg: plate(16, 10), form: "PLATE" as const, plateLengthMm: 3000 },
    { code: "P-2002", materialId: black.id, thicknessMm: 6, color: "أسود", widthMm: 1500, weightKg: plate(6, 20), form: "PLATE" as const, plateLengthMm: 3000 },
    { code: "P-2003", materialId: black.id, thicknessMm: 12, color: "أسود", widthMm: 1500, weightKg: plate(12, 10), form: "PLATE" as const, plateLengthMm: 3000 },
  ];
  for (const c of [...coils, ...plates]) {
    const exists = await prisma.coil.findUnique({ where: { code: c.code } });
    if (!exists)
      await prisma.coil.create({ data: { ...c, remainingKg: c.weightKg, movements: { create: { type: "RECEIPT", kg: c.weightKg, reference: "رصيد افتتاحي" } } } });
  }

  const pass = process.env.SEED_PASSWORD || "123456";
  const hash = await bcrypt.hash(pass, 10);
  const slitter = await prisma.machine.findUniqueOrThrow({ where: { code: "SLT-1" } });
  const brk3 = await prisma.machine.findUniqueOrThrow({ where: { code: "BRK-3" } });
  const laser = await prisma.machine.findUniqueOrThrow({ where: { code: "LSR-1" } });
  const users = [
    { username: "admin", name: "مدير النظام", role: "ADMIN" as const },
    { username: "manager", name: "مدير الإنتاج", role: "PRODUCTION_MANAGER" as const },
    { username: "sales", name: "موظف المبيعات", role: "SALES" as const },
    { username: "store", name: "أمين المخزن", role: "STOREKEEPER" as const },
    { username: "slitter", name: "مشغل التشريح", role: "OPERATOR" as const, machineId: slitter.id },
    { username: "brake3", name: "مشغل الطعاجة 3م", role: "OPERATOR" as const, machineId: brk3.id },
    { username: "laser", name: "مشغل الليزر", role: "OPERATOR" as const, machineId: laser.id },
    { username: "tech", name: "فني الصيانة", role: "TECHNICIAN" as const },
    { username: "buyer", name: "موظف المشتريات", role: "PURCHASING" as const },
    { username: "qc", name: "مراقب الجودة", role: "QUALITY" as const },
  ];
  for (const u of users) await prisma.user.upsert({ where: { username: u.username }, create: { ...u, passwordHash: hash }, update: {} });
  for (const name of ["خطأ في المقاس", "خدش في الدهان", "ثنية بزاوية خاطئة", "تموج أو التواء", "عيب في الخامة", "خطأ تشغيل"])
    await prisma.scrapReason.upsert({ where: { name }, create: { name }, update: {} });

  await prisma.supplier.upsert({ where: { name: "مورد الحديد الرئيسي" }, create: { name: "مورد الحديد الرئيسي" }, update: {} });

  for (const p of [
    { code: "SP-HYD-OIL", name: "زيت هيدروليك (لتر)", qty: 60, minQty: 20, unit: "لتر" },
    { code: "SP-BLADE", name: "سكينة تشريح", qty: 8, minQty: 4, unit: "قطعة" },
    { code: "SP-BELT", name: "سير نقل حركة", qty: 3, minQty: 2, unit: "قطعة" },
  ])
    await prisma.sparePart.upsert({ where: { code: p.code }, create: p, update: {} });

  if (!(await prisma.maintenancePlan.count())) {
    const all = await prisma.machine.findMany();
    for (const m of all) {
      await prisma.maintenancePlan.create({ data: { machineId: m.id, title: "تشحيم وتنظيف عام", everyDays: 7, nextDue: new Date(Date.now() + 2 * 86400000) } });
      if (m.kind.startsWith("BRAKE"))
        await prisma.maintenancePlan.create({ data: { machineId: m.id, title: "فحص وتغيير زيت الهيدروليك", everyDays: 90, nextDue: new Date(Date.now() + 30 * 86400000) } });
    }
  }

  console.log(`Seed done. Users: ${users.map((u) => u.username).join(", ")} / password: ${pass}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
