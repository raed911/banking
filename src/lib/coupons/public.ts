import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveCouponDesign } from "@/lib/wallet/coupon-pass";

/** A personal coupon by its secret link token (the token is the credential; service role). */
export const getPublicCoupon = cache(async (token: string) => {
  if (!/^[A-Za-z0-9_-]{24,64}$/.test(token)) return null;
  const db = createAdminClient();
  const { data } = await db.from("issued_coupons")
    .select("id, merchant_id, card_id, serial, public_token, status, expires_at, used_at, created_at, customer:customers(first_name), coupon:coupons!inner(name, code, kind, value, description, terms, min_purchase_millimes, background_color, foreground_color, label_color, accent_color, logo_text, logo_path, strip_path), merchant:merchants!inner(name, status, locale, logo_path), card:loyalty_cards(public_token, program_id)")
    .eq("public_token", token).maybeSingle();
  if (!data) return null;
  const { data: card } = data.card?.program_id
    ? await db.from("card_designs").select("background_color, foreground_color, label_color, accent_color, logo_text, logo_path").eq("program_id", data.card.program_id).maybeSingle()
    : { data: null };
  return { ...data, design: resolveCouponDesign(data.coupon, card, data.merchant) };
});
