import "server-only";
import { cache } from "react";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { serverEnv } from "@/lib/env.server";
import { resolveGiftDesign } from "@/lib/wallet/gift-pass";
import { giftEffectiveStatus } from "./format";

/** A gift card by its secret link token (the token is the credential; service role). */
export const getPublicGift = cache(async (token: string) => {
  if (!/^[A-Za-z0-9_-]{24,64}$/.test(token)) return null;
  const db = createAdminClient();
  const { data } = await db.from("gift_cards")
    .select("id, merchant_id, serial, public_token, status, expires_at, title, amount_millimes, message, sender_name, recipient_name, holder_name, holder_phone, claimed_at, used_at, merchant:merchants!inner(id, name, status, locale, timezone, logo_path, brand_color)")
    .eq("public_token", token).maybeSingle();
  if (!data) return null;
  const { data: prog } = await db.from("loyalty_programs").select("id").eq("merchant_id", data.merchant_id).eq("status", "active").order("created_at").limit(1).maybeSingle();
  const { data: d } = prog ? await db.from("card_designs").select("background_color, foreground_color, label_color, accent_color, logo_text, logo_path, strip_path").eq("program_id", prog.id).maybeSingle() : { data: null };
  return { ...data, status: giftEffectiveStatus(data), design: resolveGiftDesign(d, data.merchant) };
});
export type PublicGift = NonNullable<Awaited<ReturnType<typeof getPublicGift>>>;

/**
 * After activation (or re-entering the same phone) this browser may show the card and its QR:
 * an httpOnly cookie holding an HMAC of the card and its phone. Without it, the page asks for the phone again.
 */
const cookieName = (serial: string) => `vg_${serial}`;
const accessValue = (id: string, phone: string) => createHmac("sha256", serverEnv().QR_SIGNING_SECRET).update(`gift-access:${id}:${phone}`).digest("base64url");

export async function hasGiftAccess(g: { id: string; serial: string; holder_phone: string | null }) {
  if (!g.holder_phone) return false;
  const given = (await cookies()).get(cookieName(g.serial))?.value;
  if (!given) return false;
  const a = Buffer.from(given), b = Buffer.from(accessValue(g.id, g.holder_phone));
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Only in a Server Function or Route Handler (sets a cookie). */
export async function grantGiftAccess(g: { id: string; serial: string }, phone: string) {
  (await cookies()).set(cookieName(g.serial), accessValue(g.id, phone), { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 400 * 86400 });
}
