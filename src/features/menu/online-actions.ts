"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMerchant } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { normalizePhone } from "@/lib/phone";
import { parseTnd } from "@/lib/menu/core";
import { FAIL_REASONS, feesComplete } from "@/lib/menu/delivery";
import type { ActionState } from "@/lib/action";

type Result = { ok: true } | { ok: false; error: string };
const rpcResult = (data: unknown, error: unknown): Result => {
  const r = data as { ok: boolean; error?: string } | null;
  return error || !r?.ok ? { ok: false, error: r?.error ?? "generic" } : { ok: true };
};

// ───────── settings (managers) ─────────

const km = (min: number, max: number) => z.string().trim().transform((s) => Number(s.replace(",", "."))).pipe(z.number().min(min).max(max));
/** An optional distance: empty → null (the restaurant has not set its prices yet). */
const optKm = (min: number, max: number) => z.string().trim().transform((s) => (s ? Number(s.replace(",", ".")) : null)).pipe(z.number().min(min).max(max).nullable());
const coord = (max: number) => z.string().trim().optional().transform((s) => (s ? Number(s) : null)).pipe(z.number().min(-max).max(max).nullable());

export async function saveOnlineSettings(_: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId } = await requireMerchant("settings.manage");
  const parsed = z.object({ base_km: optKm(0, 50), max_km: km(0.5, 50), store_lat: coord(90), store_lng: coord(180) }).safeParse({
    base_km: form.get("base_km") ?? "", max_km: form.get("max_km") ?? "", store_lat: form.get("store_lat") ?? "", store_lng: form.get("store_lng") ?? "",
  });
  if (!parsed.success) return { error: "validation" };
  const baseFee = parseTnd(String(form.get("base_fee") ?? "")), perKm = parseTnd(String(form.get("per_km") ?? ""));
  const minOrder = parseTnd(String(form.get("min_order") ?? ""));
  if ([baseFee ?? 0, perKm ?? 0, minOrder ?? 0].some((n) => Number.isNaN(n) || n < 0)) return { error: "invalid_price" };
  const rawPhone = String(form.get("contact_phone") ?? "").trim();
  const phone = rawPhone ? normalizePhone(rawPhone) : null;
  if (rawPhone && !phone) return { error: "invalid_phone", fieldErrors: { contact_phone: "invalid" } };
  const v = parsed.data;
  // no default prices: delivery needs the restaurant's own base price, included km and price per extra km
  if (form.get("delivery_enabled") === "on" && !feesComplete({ baseFee, baseKm: v.base_km, perKm })) return { error: "delivery_fees_required" };
  if ((v.store_lat === null) !== (v.store_lng === null)) return { error: "validation" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("menu_save_online_settings", {
    p_merchant_id: merchantId,
    p: {
      online_enabled: form.get("online_enabled") === "on", pickup_enabled: form.get("pickup_enabled") === "on", delivery_enabled: form.get("delivery_enabled") === "on",
      store_lat: v.store_lat, store_lng: v.store_lng, contact_phone: phone, base_fee: baseFee, per_km: perKm, base_km: v.base_km, max_km: v.max_km, min_order: minOrder,
    },
  });
  const r = rpcResult(data, error);
  if (!r.ok) return { error: r.error };
  revalidatePath("/dashboard/menu", "layout");
  return { ok: true };
}

/** The "Livreur" role (created on first use) so the merchant can invite a driver from the team page. */
export async function driverRoleId(): Promise<string | null> {
  const { merchantId } = await requireMerchant("employees.manage");
  const supabase = await createClient();
  const { data } = await supabase.rpc("menu_driver_role", { p_merchant_id: merchantId });
  return (data as string | null) ?? null;
}

// ───────── the board (counter staff) ─────────

const ONLINE_TARGETS = ["accepted", "rejected", "preparing", "ready", "picked_up", "out_for_delivery", "delivered", "failed", "cancelled"] as const;

export async function setOnlineStatus(id: string, status: (typeof ONLINE_TARGETS)[number], reason?: string | null, note?: string | null): Promise<Result> {
  await requireMerchant("cards.earn");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("menu_online_set_status", {
    p_order_id: z.uuid().parse(id), p_status: z.enum(ONLINE_TARGETS).parse(status),
    p_reason: reason ? z.enum(FAIL_REASONS).parse(reason) : undefined, p_note: note ? note.trim().slice(0, 200) : undefined,
  });
  return rpcResult(data, error);
}

export async function assignDriver(id: string, driver: string | null): Promise<Result> {
  await requireMerchant("cards.earn");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("menu_assign_driver", { p_order_id: z.uuid().parse(id), p_driver: (driver ? z.uuid().parse(driver) : null) as string }); // null takes the delivery back
  return rpcResult(data, error);
}

export async function markDriverRefunded(id: string): Promise<Result> {
  await requireMerchant("cards.earn");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("menu_mark_driver_refunded", { p_order_id: z.uuid().parse(id) });
  revalidatePath("/dashboard/menu/commission");
  return rpcResult(data, error);
}

// ───────── the driver's phone ─────────

export async function driverClaim(id: string): Promise<Result> {
  await requireMerchant("deliveries.drive");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("menu_driver_claim", { p_order_id: z.uuid().parse(id) });
  return rpcResult(data, error);
}

export async function driverSetStatus(id: string, status: "out_for_delivery" | "delivered" | "failed", reason?: string | null, note?: string | null): Promise<Result> {
  await requireMerchant("deliveries.drive");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("menu_driver_set_status", {
    p_order_id: z.uuid().parse(id), p_status: z.enum(["out_for_delivery", "delivered", "failed"]).parse(status),
    p_reason: reason ? z.enum(FAIL_REASONS).parse(reason) : undefined, p_note: note ? note.trim().slice(0, 200) : undefined,
  });
  return rpcResult(data, error);
}
