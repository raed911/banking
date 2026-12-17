import "server-only";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  REMEMBERED_CARDS_COOKIE, REMEMBERED_CARDS_MAX_AGE, addRememberedCard, parseRememberedCards, sameCustomer, serializeRememberedCards,
} from "./remembered-cards";
import { recoveryRecipients, type RecoveryCustomer } from "./recovery-recipients";

/** Card tokens this browser enrolled (unverified: always check them against the database before use). */
export async function rememberedCardTokens() {
  return parseRememberedCards((await cookies()).get(REMEMBERED_CARDS_COOKIE)?.value);
}

/** Remembers a freshly enrolled card in this browser (Server Function / Route Handler only). */
export async function rememberCard(token: string) {
  const store = await cookies();
  const list = addRememberedCard(parseRememberedCards(store.get(REMEMBERED_CARDS_COOKIE)?.value), token);
  store.set(REMEMBERED_CARDS_COOKIE, serializeRememberedCards(list), {
    httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: REMEMBERED_CARDS_MAX_AGE,
  });
}

/**
 * The active card of this program that this browser enrolled, if any.
 * With `who`, the card must also belong to the customer designated by the typed phone / email.
 */
export async function rememberedCardForProgram(programId: string, who?: { phone: string | null; email: string | null }) {
  const tokens = await rememberedCardTokens();
  if (!tokens.length) return null;
  const { data } = await createAdminClient().from("loyalty_cards")
    .select("public_token, customer:customers!inner(phone, email, deleted_at)")
    .in("public_token", tokens).eq("program_id", programId).eq("status", "active");
  const cards = (data ?? []).filter((c) => c.customer && !c.customer.deleted_at && (!who || sameCustomer(c.customer, who.phone, who.email)));
  // most recently enrolled first (cookie order)
  cards.sort((a, b) => tokens.indexOf(a.public_token) - tokens.indexOf(b.public_token));
  return cards[0]?.public_token ?? null;
}

/** Program of an active enrollment link. */
export async function linkProgram(code: string) {
  if (!/^[a-z0-9]{6,16}$/.test(code)) return null;
  const { data } = await createAdminClient().from("enrollment_links").select("merchant_id, program_id, is_active").eq("code", code).maybeSingle();
  return data?.is_active ? { merchantId: data.merchant_id, programId: data.program_id } : null;
}

/**
 * Cards of this program whose customer matches the typed phone / email (same rule as public.enroll_customer)
 * and has an email on file. The link is only ever sent to that stored address.
 */
export async function recoveryCards(merchantId: string, programId: string, phone: string | null, email: string | null) {
  const db = createAdminClient();
  const sel = "id, email, deleted_at, cards:loyalty_cards(id, program_id, status)";
  const [byPhone, byEmail] = await Promise.all([
    phone ? db.from("customers").select(sel).eq("merchant_id", merchantId).eq("phone", phone).is("deleted_at", null).limit(2) : Promise.resolve({ data: [] }),
    email ? db.from("customers").select(sel).eq("merchant_id", merchantId).eq("email", email).is("deleted_at", null).limit(2) : Promise.resolve({ data: [] }),
  ]);
  return recoveryRecipients([...(byPhone.data ?? []), ...(byEmail.data ?? [])] as RecoveryCustomer[], programId);
}
