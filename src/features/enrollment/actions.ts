"use server";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { getLocale } from "next-intl/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { clientIp, rateLimit } from "@/lib/request";
import { normalizePhone } from "@/lib/phone";
import type { ActionState } from "@/lib/action";
import { OWNER_TOKEN } from "@/lib/account-setup/core";
import { markOwnerCard } from "@/lib/account-setup/owner";
import { linkProgram, recoveryCards, rememberCard, rememberedCardForProgram } from "@/lib/loyalty/card-recovery";
import { sendCardLinkEmail } from "@/lib/email/transactional";

const schema = z.object({
  first_name: z.string().trim().min(1).max(60),
  last_name: z.string().trim().max(60).optional().or(z.literal("")),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  email: z.string().trim().max(254).optional().or(z.literal("")),
  birthday: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  website: z.string().max(0).optional().or(z.literal("")), // honeypot: must stay empty
  ref: z.string().regex(/^[A-Za-z2-9]{8}$/).optional().or(z.literal("")).catch(""), // friend's referral code (ignored if malformed)
  owner: z.string().regex(OWNER_TOKEN).optional().or(z.literal("")).catch(""), // the merchant's own link from the VAYRO team (ignored if malformed)
});

export async function enroll(code: string, _: ActionState, form: FormData): Promise<ActionState> {
  if (form.get("intent") === "recover") return recoverByEmail(code, form);
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "required" };
  if (form.get("consent") !== "on") return { error: "consent_required" }; // accepting the merchant's offers is part of joining the program
  const v = parsed.data;
  const ip = await clientIp();
  if (!(await rateLimit(`enroll:${ip}`, 6, 600)) || !(await rateLimit(`enroll-link:${code}`, 300, 3600))) return { error: "rate_limited" };

  const phone = v.phone ? normalizePhone(v.phone) : null;
  if (v.phone && !phone) return { error: "invalid_phone", fieldErrors: { phone: "invalid" } };
  const email = v.email ? v.email.toLowerCase() : null;
  if (email && !z.email().safeParse(email).success) return { error: "invalid_email", fieldErrors: { email: "invalid" } };

  const { data, error } = await createAdminClient().rpc("enroll_customer", {
    // the SQL function treats NULL as "not provided"
    p_link_code: code, p_first_name: v.first_name, p_last_name: (v.last_name || null) as string, p_phone: phone as string, p_email: email as string,
    p_birthday: v.birthday || undefined, p_marketing_consent: true, p_locale: await getLocale(),
    p_referral_code: v.ref ? v.ref.toUpperCase() : undefined,
  });
  if (error) return { error: "generic" };
  const r = data as { ok: boolean; error?: string; card_token?: string; card_id?: string };
  if (!r.ok) {
    if (r.error !== "already_enrolled") return { error: r.error ?? "generic" };
    // Same phone that enrolled (it holds the card in its cookie) and the typed phone/email designate that card's customer: give the card back.
    const prog = await linkProgram(code);
    const mine = prog ? await rememberedCardForProgram(prog.programId, { phone, email }) : null;
    if (mine) redirect(`/c/${mine}`);
    return { error: "already_enrolled", data: { recover: true } };
  }
  if (r.card_token) await rememberCard(r.card_token);
  // enrolled through the merchant's own link: this card receives the set-up's test notification
  if (v.owner && r.card_id) await markOwnerCard(v.owner, r.card_id).catch(() => false);
  redirect(`/c/${r.card_token}?welcome=1`);
}

/** Uniform answer of the email recovery: identical whether or not a customer / email matches, so it reveals nothing. */
const RECOVER_SENT: ActionState = { ok: true, message: "recover_sent", data: { recover: true } };

/**
 * "Recevoir ma carte par email" (shown after already_enrolled): the card link goes ONLY to the email stored on the customer
 * record, never to a typed address that differs. Rate-limited per IP and per customer; sent after the response.
 */
async function recoverByEmail(code: string, form: FormData): Promise<ActionState> {
  const ip = await clientIp();
  if (!(await rateLimit(`card-recover:${ip}`, 5, 3600))) return { error: "rate_limited", data: { recover: true } };
  const rawPhone = String(form.get("phone") ?? "").trim().slice(0, 30);
  const rawEmail = String(form.get("email") ?? "").trim().toLowerCase().slice(0, 254);
  if (!rawPhone && !rawEmail) return { error: "required", data: { recover: true } };
  const phone = rawPhone ? normalizePhone(rawPhone) : null;
  const email = rawEmail && z.email().safeParse(rawEmail).success ? rawEmail : null;
  const prog = await linkProgram(code);
  if (!prog || (!phone && !email)) return RECOVER_SENT;
  const targets = await recoveryCards(prog.merchantId, prog.programId, phone, email);
  after(async () => {
    for (const t of targets) {
      if (!(await rateLimit(`card-recover-customer:${t.customerId}`, 3, 86400))) continue;
      await sendCardLinkEmail(t.cardId).catch(() => null);
    }
  });
  return RECOVER_SENT;
}
