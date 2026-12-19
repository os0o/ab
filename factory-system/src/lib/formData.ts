import "server-only";
import { prisma } from "./db";
import { getBendSettings } from "./settings";
import type { Template } from "@/components/ProfileEditor";

export async function loadOrderFormProps() {
  const [materials, profiles, templates, bend, customers, colorRow, thickRow, coilColors] = await Promise.all([
    prisma.material.findMany({ orderBy: { id: "asc" } }),
    prisma.corrugatedProfile.findMany({ orderBy: { id: "asc" } }),
    prisma.profileTemplate.findMany({ orderBy: { name: "asc" } }),
    getBendSettings(),
    prisma.customer.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
    prisma.setting.findUnique({ where: { key: "colors" } }),
    prisma.setting.findUnique({ where: { key: "thicknesses" } }),
    prisma.coil.findMany({ distinct: ["color"], select: { color: true } }),
  ]);
  const colors = [...new Set([...(colorRow?.value ?? "").split(",").map((s) => s.trim()), ...coilColors.map((c) => c.color)])].filter(Boolean);
  const thicknesses = (thickRow?.value ?? "0.4,0.5,0.6,0.8,1,1.2,1.5,2,2.5,3").split(",").map(Number).filter((n) => n > 0);
  return {
    materials: materials.map((m) => ({ name: m.name, densityKgM3: m.densityKgM3 })),
    profiles: profiles.map((p) => ({ code: p.code, name: p.name, coilWidthMm: p.coilWidthMm, coverWidthMm: p.coverWidthMm })),
    templates: templates.map((t) => ({ id: t.id, name: t.name, data: t.data as unknown as Template["data"] })),
    bend,
    customers: customers.map((c) => c.name),
    colors,
    thicknesses,
  };
}
