import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { jwtVerify, SignJWT } from "jose";
import type { Role } from "@prisma/client";
import { prisma } from "./db";

const COOKIE = "fs_session";

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) throw new Error("AUTH_SECRET is missing or too short");
  return new TextEncoder().encode(s);
}

export async function createSession(userId: number) {
  const token = await new SignJWT({ uid: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(secret());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

export async function currentUser() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const user = await prisma.user.findUnique({ where: { id: Number(payload.uid) } });
    return user && user.active ? user : null;
  } catch {
    return null;
  }
}

export async function requireUser(roles?: Role[]) {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (roles && user.role !== "ADMIN" && !roles.includes(user.role)) redirect("/?denied=1");
  return user;
}

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "مدير النظام",
  PRODUCTION_MANAGER: "مدير الإنتاج",
  SALES: "المبيعات",
  OPERATOR: "مشغل ماكينة",
  STOREKEEPER: "أمين المخزن",
  TECHNICIAN: "فني صيانة",
  PURCHASING: "المشتريات",
  QUALITY: "مراقب الجودة",
};
