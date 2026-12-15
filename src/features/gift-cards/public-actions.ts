"use server";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { clientIp, rateLimit } from "@/lib/request";
import { normalizePhone } from "@/lib/phone";
import { getPublicGift, grantGiftAccess } from "@/lib/gift-cards/public";
import { runDueJobs } from "@/lib/jobs";
import type { ActionState } from "@/lib/action";

const claimSchema = z.object({
  first_name: z.string().trim().min(1).max(60),
  last_name: z.string().trim().max(60).optional().or(z.literal("")),
  phone: z.string().trim().min(6).max(30),
  birthday: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  website: z.string().max(0).optional().or(z.literal("")), // honeypot: must stay empty
});

/** The person who received the gift activates it: name, phone, birthday. The first phone wins. */
export async function claimGift(token: string, _: ActionState, form: FormData): Promise<ActionState> {
  const parsed = claimSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "required" };
  const v = parsed.data;
  const phone = normalizePhone(v.phone);
  if (!phone) return { error: "invalid_phone", fieldErrors: { phone: "invalid" } };
  const born = new Date(`${v.birthday}T12:00:00Z`);
  if (Number.isNaN(+born) || born > new Date() || born.getUTCFullYear() < 1900) return { error: "invalid_birthday", fieldErrors: { birthday: "invalid" } };
  if (!(await rateLimit(`gift-claim:${await clientIp()}`, 10, 600)) || !(await rateLimit(`gift-claim-token:${token}`, 20, 3600))) return { error: "rate_limited" };
  const g = await getPublicGift(token);
  if (!g) return { error: "not_found" };

  const { data, error } = await createAdminClient().rpc("claim_gift_card", {
    p_token: token, p_first_name: v.first_name, p_last_name: (v.last_name || null) as string, p_phone: phone, p_birthday: v.birthday,
    p_marketing_consent: form.get("consent") === "on", p_locale: await getLocale(),
  });
  if (error) return { error: "generic" };
  const r = data as { ok: boolean; error?: string };
  if (!r.ok) return { error: r.error ?? "generic" };
  await grantGiftAccess(g, phone);
  after(() => runDueJobs(5, 10_000).then(() => undefined).catch(() => undefined));
  redirect(`/g/${token}?ok=1`);
}

/** Shows an activated card again on this device: only with the phone it was activated with. */
export async function unlockGift(token: string, _: ActionState, form: FormData): Promise<ActionState> {
  const phone = normalizePhone(String(form.get("phone") ?? "").trim());
  if (!phone) return { error: "invalid_phone", fieldErrors: { phone: "invalid" } };
  if (!(await rateLimit(`gift-unlock:${await clientIp()}`, 10, 600)) || !(await rateLimit(`gift-unlock-token:${token}`, 10, 3600))) return { error: "rate_limited" };
  const g = await getPublicGift(token);
  if (!g || !g.holder_phone) return { error: "not_found" };
  if (g.holder_phone !== phone) return { error: "wrong_phone", fieldErrors: { phone: "invalid" } };
  await grantGiftAccess(g, phone);
  redirect(`/g/${token}`);
}
