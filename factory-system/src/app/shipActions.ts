"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { confirmDelivery, createShipment, deleteShipment, dispatchShipment, type ShipmentInput } from "@/lib/shipping";
import type { ActionResult } from "./actions";
import { setSalePrice } from "@/lib/costing";
import { audit } from "@/lib/settings";

const SHIP_ROLES = ["PRODUCTION_MANAGER", "STOREKEEPER"] as const;

function fail(e: unknown): ActionResult {
  return { ok: false, error: e instanceof Error ? e.message : "حدث خطأ غير متوقع" };
}

export async function createShipmentAction(orderId: number, input: ShipmentInput): Promise<ActionResult> {
  try {
    const user = await requireUser([...SHIP_ROLES]);
    const r = await createShipment(orderId, user.id, input);
    revalidatePath(`/orders/${orderId}`);
    revalidatePath("/shipments");
    return r;
  } catch (e) {
    return fail(e);
  }
}

export async function dispatchShipmentAction(id: number): Promise<ActionResult> {
  const user = await requireUser([...SHIP_ROLES]);
  const r = await dispatchShipment(id, user.id);
  revalidatePath(`/shipments/${id}`);
  revalidatePath("/shipments");
  return r;
}

export async function confirmDeliveryAction(id: number, _: unknown, form: FormData): Promise<{ error?: string; ok?: boolean }> {
  const user = await requireUser([...SHIP_ROLES, "SALES"]);
  const r = await confirmDelivery(id, user.id, String(form.get("receivedBy") ?? ""));
  revalidatePath(`/shipments/${id}`);
  revalidatePath("/shipments");
  return r.ok ? { ok: true } : { error: r.error };
}

export async function deleteShipmentAction(id: number): Promise<ActionResult> {
  const user = await requireUser([...SHIP_ROLES]);
  const r = await deleteShipment(id, user.id);
  revalidatePath("/shipments");
  if (r.ok) revalidatePath(`/orders/${r.orderId}`);
  return r.ok ? { ok: true } : r;
}

export async function setSalePriceAction(orderId: number, _: unknown, form: FormData): Promise<{ error?: string; ok?: boolean }> {
  const user = await requireUser(["PRODUCTION_MANAGER", "SALES"]);
  const raw = String(form.get("salePrice") ?? "").trim();
  const price = raw === "" ? null : Number(raw);
  if (price !== null && !(price >= 0)) return { error: "اكتب سعراً صحيحاً" };
  await setSalePrice(orderId, price);
  await audit(user.id, "price", "order", orderId, raw || "quote");
  revalidatePath(`/orders/${orderId}`);
  return { ok: true };
}
