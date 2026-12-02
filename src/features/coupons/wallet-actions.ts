"use server";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { requireMerchant } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { runDueJobs } from "@/lib/jobs";
import { announceCouponOnGoogleCard } from "@/lib/wallet/google-sync";
import { couponHeadline, type CouponKind } from "@/lib/wallet/coupon-pass";
import { baseUrlForMerchant } from "@/lib/brand";

// Wallet updates are queued with a 2 s delay (coalescing); run them right after responding (the cron worker is the fallback).
const kick = () => after(() => new Promise((r) => setTimeout(r, 2500)).then(() => runDueJobs(10, 20_000)).then(() => undefined).catch(() => undefined));
const SERIAL = /^C[A-Z2-9]{9}$/;

export type GiftableCoupon = { id: string; name: string; headline: string; ends_at: string | null };
export type WalletCouponPreview = { serial: string; status: string; expires_at: string | null; name: string; headline: string; customer: string };

/** Active coupons staff can give at the scanner. */
export async function listGiftableCoupons(): Promise<GiftableCoupon[]> {
  const { merchantId, membership } = await requireMerchant("coupons.redeem");
  const supabase = await createClient();
  const { data } = await supabase.from("coupons").select("id, name, kind, value, ends_at, max_redemptions, redemptions_count").eq("merchant_id", merchantId).eq("status", "active").order("created_at", { ascending: false }).limit(50);
  const now = Date.now();
  return (data ?? []).filter((c) => (!c.ends_at || Date.parse(c.ends_at) > now) && (c.max_redemptions == null || c.redemptions_count < c.max_redemptions))
    .map((c) => ({ id: c.id, name: c.name, headline: couponHeadline(c.kind as CouponKind, c.value, membership.merchant.locale ?? "fr"), ends_at: c.ends_at }));
}

/** Gives a customer their own Wallet coupon (single use). Returns the link the customer opens to add it. */
export async function giveCoupon(cardId: string, couponId: string, validDays: number) {
  const { membership, merchantId } = await requireMerchant("coupons.redeem");
  const base = await baseUrlForMerchant(merchantId);
  const locale = membership.merchant.locale ?? "fr";
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("issue_coupon", { p_coupon_id: z.uuid().parse(couponId), p_card_id: z.uuid().parse(cardId), p_valid_days: z.number().int().min(1).max(365).parse(validDays) });
  const r = data as { ok: boolean; error?: string; id?: string; serial?: string; token?: string; expires_at?: string } | null;
  if (error || !r?.ok) return { ok: false as const, error: r?.error ?? "generic" };
  const { data: c } = await supabase.from("coupons").select("name, kind, value").eq("id", couponId).single();
  after(() => announceCouponOnGoogleCard(cardId, { serial: r.serial!, title: "🎟️ " + (c ? couponHeadline(c.kind as CouponKind, c.value, locale) : "Coupon"), body: `${c?.name ?? ""} — ${base}/k/${r.token}` }).catch(() => undefined));
  kick();
  revalidatePath("/dashboard/coupons");
  return { ok: true as const, url: `${base}/k/${r.token}`, serial: r.serial!, expiresAt: r.expires_at ?? null };
}

/** What the scanned Wallet coupon is, before using it. */
export async function previewWalletCoupon(serial: string): Promise<{ ok: true; coupon: WalletCouponPreview } | { ok: false; error: string }> {
  const { merchantId, membership } = await requireMerchant("coupons.redeem");
  const s = serial.trim().toUpperCase();
  if (!SERIAL.test(s)) return { ok: false, error: "coupon_not_found" };
  const supabase = await createClient();
  const { data } = await supabase.from("issued_coupons").select("serial, status, expires_at, customer:customers(first_name, last_name), coupon:coupons!inner(name, kind, value)").eq("merchant_id", merchantId).eq("serial", s).maybeSingle();
  if (!data) return { ok: false, error: "coupon_not_found" };
  return { ok: true, coupon: {
    serial: data.serial, status: data.status, expires_at: data.expires_at, name: data.coupon.name,
    headline: couponHeadline(data.coupon.kind as CouponKind, data.coupon.value, membership.merchant.locale ?? "fr"),
    customer: `${data.customer?.first_name ?? ""} ${data.customer?.last_name ?? ""}`.trim(),
  } };
}

/** Uses a Wallet coupon once; its pass turns "used" on the customer's phone. */
export async function redeemWalletCoupon(serial: string, idempotencyKey: string, locationId?: string | null) {
  const { merchantId } = await requireMerchant("coupons.redeem");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("redeem_issued_coupon", {
    p_merchant_id: merchantId, p_serial: serial.trim().toUpperCase(), p_idempotency_key: z.string().min(8).max(100).parse(idempotencyKey),
    p_location_id: locationId ? z.uuid().parse(locationId) : undefined,
  });
  const r = data as ({ ok: boolean; error?: string } & Record<string, unknown>) | null;
  if (error || !r?.ok) return { ok: false as const, error: r?.error ?? "generic", meta: r ?? undefined };
  kick();
  revalidatePath("/dashboard", "layout");
  return { ok: true as const, data: r };
}
