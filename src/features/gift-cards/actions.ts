"use server";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { requireMerchant } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { runDueJobs } from "@/lib/jobs";
import { can } from "@/lib/permissions";
import { normalizePhone } from "@/lib/phone";
import { baseUrlForMerchant } from "@/lib/brand";
import type { ActionState } from "@/lib/action";
import { GIFT_VALIDITY_MONTHS, firstName, formatGiftAmount, giftEffectiveStatus, giftExpiry, maskPhone, parseAmountToMillimes, parseGiftCode, type GiftStatus } from "@/lib/gift-cards/format";

// The e-mail and Wallet updates are queued; run them right after responding (the cron worker is the fallback).
const kick = () => after(() => new Promise((r) => setTimeout(r, 1500)).then(() => runDueJobs(10, 25_000)).then(() => undefined).catch(() => undefined));

const schema = z.object({
  title: z.string().trim().min(1).max(80),
  amount: z.string().trim().max(12).optional().or(z.literal("")),
  sender_name: z.string().trim().max(60).optional().or(z.literal("")),
  recipient_name: z.string().trim().max(60).optional().or(z.literal("")),
  recipient_email: z.string().trim().max(254),
  message: z.string().trim().max(500).optional().or(z.literal("")),
  validity: z.coerce.number().int().refine((m) => (GIFT_VALIDITY_MONTHS as readonly number[]).includes(m)),
});

/** Dashboard: creates a gift card and sends it by e-mail at once. */
export async function createGiftCard(_: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId } = await requireMerchant("coupons.manage");
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "validation" };
  const v = parsed.data;
  const email = v.recipient_email.toLowerCase();
  if (!z.email().safeParse(email).success) return { error: "invalid_email", fieldErrors: { recipient_email: "invalid" } };
  const amount = parseAmountToMillimes(v.amount);
  if (Number.isNaN(amount)) return { error: "invalid_amount", fieldErrors: { amount: "invalid" } };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_gift_card", {
    p_merchant_id: merchantId, p_title: v.title, p_amount_millimes: amount as number, p_message: (v.message || null) as string,
    p_sender_name: (v.sender_name || null) as string, p_recipient_name: (v.recipient_name || null) as string, p_recipient_email: email,
    p_expires_at: giftExpiry(v.validity).toISOString(),
  });
  const r = data as { ok: boolean; error?: string; token?: string } | null;
  if (error || !r?.ok) return { error: r?.error ?? "generic" };
  kick();
  revalidatePath("/dashboard/gift-cards");
  return { ok: true, data: { url: `${await baseUrlForMerchant(merchantId)}/g/${r.token}`, email } };
}

/** Dashboard: sends the e-mail again (optionally to a corrected address, before activation). */
export async function resendGiftCard(id: string, email?: string | null) {
  await requireMerchant("coupons.manage");
  const e = email?.trim().toLowerCase() || null;
  if (e && !z.email().safeParse(e).success) return { ok: false as const, error: "invalid_email" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("resend_gift_card", { p_id: z.uuid().parse(id), p_email: e as string });
  const r = data as { ok: boolean; error?: string } | null;
  if (error || !r?.ok) return { ok: false as const, error: r?.error ?? "generic" };
  kick();
  revalidatePath("/dashboard/gift-cards");
  return { ok: true as const };
}

/** Dashboard: withdraws a gift card (its pass turns void). */
export async function cancelGiftCard(id: string) {
  await requireMerchant("coupons.manage");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cancel_gift_card", { p_id: z.uuid().parse(id) });
  const r = data as { ok: boolean; error?: string } | null;
  if (error || !r?.ok) return { ok: false as const, error: r?.error ?? "generic" };
  kick();
  revalidatePath("/dashboard/gift-cards");
  return { ok: true as const };
}

// ───────────── Scanner ─────────────

export type GiftPreview = {
  serial: string; status: GiftStatus; title: string; amount: string | null; holder: string; sender: string | null;
  phoneHint: string; expires_at: string | null; used_at: string | null; verifiedPhone: string | null;
};
const PREVIEW = "serial, status, title, amount_millimes, holder_name, holder_phone, sender_name, expires_at, used_at";
type Row = { serial: string; status: string; title: string; amount_millimes: number | null; holder_name: string | null; holder_phone: string | null; sender_name: string | null; expires_at: string | null; used_at: string | null };
const toPreview = (r: Row, locale: string, verifiedPhone: string | null): GiftPreview => ({
  serial: r.serial, status: giftEffectiveStatus(r), title: r.title, amount: formatGiftAmount(r.amount_millimes, locale),
  holder: r.holder_name ? `${firstName(r.holder_name)}${r.holder_name.includes(" ") ? ` ${r.holder_name.trim().split(/\s+/).at(-1)![0]}.` : ""}` : "",
  sender: r.sender_name, phoneHint: maskPhone(r.holder_phone), expires_at: r.expires_at, used_at: r.used_at, verifiedPhone,
});

/** A scanned (VYG.…) or typed gift code. Staff without the right to use coupons get "forbidden" (never a redirect). */
export async function previewGiftCard(code: string): Promise<{ ok: true; gift: GiftPreview } | { ok: false; error: string }> {
  const { merchantId, permissions, membership } = await requireMerchant();
  if (!can(permissions, "coupons.redeem")) return { ok: false, error: "forbidden" };
  const serial = parseGiftCode(code);
  if (!serial) return { ok: false, error: "gift_not_found" };
  const supabase = await createClient();
  const { data } = await supabase.from("gift_cards").select(PREVIEW).eq("merchant_id", merchantId).eq("serial", serial).maybeSingle();
  if (!data) return { ok: false, error: "gift_not_found" };
  return { ok: true, gift: toPreview(data, membership.merchant.locale ?? "fr", null) };
}

/** Gift cards activated with this phone (typed by staff, so the phone is already checked). Empty when none or not allowed. */
export async function lookupGiftsByPhone(input: string): Promise<GiftPreview[]> {
  const { merchantId, permissions, membership } = await requireMerchant();
  if (!can(permissions, "coupons.redeem")) return [];
  const phone = normalizePhone(input.trim());
  if (!phone) return [];
  const supabase = await createClient();
  const { data } = await supabase.from("gift_cards").select(PREVIEW).eq("merchant_id", merchantId).eq("holder_phone", phone).in("status", ["claimed", "used"]).order("claimed_at", { ascending: false }).limit(5);
  return (data ?? []).map((r) => toPreview(r, membership.merchant.locale ?? "fr", phone));
}

/** Uses the gift card once — only with the phone it was activated with. */
export async function redeemGiftCard(serial: string, phoneInput: string, idempotencyKey: string, locationId?: string | null) {
  const { merchantId } = await requireMerchant("coupons.redeem");
  const s = parseGiftCode(serial);
  if (!s) return { ok: false as const, error: "gift_not_found" };
  const phone = normalizePhone(phoneInput.trim());
  if (!phone) return { ok: false as const, error: "invalid_phone" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("redeem_gift_card", {
    p_merchant_id: merchantId, p_serial: s, p_phone: phone, p_idempotency_key: z.string().min(8).max(100).parse(idempotencyKey),
    p_location_id: locationId ? z.uuid().parse(locationId) : undefined,
  });
  const r = data as ({ ok: boolean; error?: string } & Record<string, unknown>) | null;
  if (error || !r?.ok) return { ok: false as const, error: r?.error ?? "generic" };
  kick();
  revalidatePath("/dashboard/gift-cards");
  return { ok: true as const };
}
