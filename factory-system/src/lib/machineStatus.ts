import "server-only";
import type { MachineStatus, Prisma, PrismaClient } from "@prisma/client";

type Tx = Prisma.TransactionClient | PrismaClient;

/** تغيير حالة الماكينة مع تسجيل فترة الحالة (لحساب التوقفات و OEE) */
export async function setMachineStatus(tx: Tx, machineId: number, status: MachineStatus, reason?: string) {
  const m = await tx.machine.findUnique({ where: { id: machineId } });
  if (!m || m.status === status) return;
  const now = new Date();
  await tx.machineStatusLog.updateMany({ where: { machineId, endedAt: null }, data: { endedAt: now } });
  await tx.machineStatusLog.create({ data: { machineId, status, reason: reason ?? null, startedAt: now } });
  await tx.machine.update({ where: { id: machineId }, data: { status } });
}
