"use server";
import { getBrand } from "@/lib/brand";
import { createAdminClient } from "@/lib/supabase/admin";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { SALES_REF_COOKIE } from "@/lib/auth/sales";
import { IG_REF_COOKIE, signupCodeOf } from "@/lib/ig-sales/core";
import { linkThreadToMerchant } from "@/lib/ig-sales/link";
import { z } from "zod";
import { getLocale } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/session";
import { fieldErrorsFrom, type ActionState } from "@/lib/action";
import { normalizePhone } from "@/lib/phone";
import { slugify } from "@/lib/utils";

import { INDUSTRIES } from "./constants";

const schema = z.object({
  name: z.string().trim().min(2).max(80),
  industry: z.enum(INDUSTRIES),
  city: z.string().trim().max(60).optional().or(z.literal("")),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
});

export async function createMerchant(_: ActionState, form: FormData): Promise<ActionState> {
  await requireUser("/onboarding");
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "generic", fieldErrors: fieldErrorsFrom(parsed.error) };
  const phone = parsed.data.phone ? normalizePhone(parsed.data.phone) : null;
  if (parsed.data.phone && !phone) return { error: "invalid_phone", fieldErrors: { phone: "invalid" } };

  const supabase = await createClient();
  const base = slugify(parsed.data.name) || "commerce";
  let lastError = "generic";
  for (let attempt = 0; attempt < 4; attempt++) {
    const slug = attempt === 0 ? base : `${base.slice(0, 40)}-${Math.random().toString(36).slice(2, 6)}`;
    const { data: merchantId, error } = await supabase.rpc("create_merchant", {
      p_name: parsed.data.name, p_slug: slug, p_industry: parsed.data.industry,
      p_phone: phone ?? undefined, p_city: parsed.data.city || undefined, p_locale: await getLocale(),
    });
    if (!error) {
      // signed up on a partner's domain → the business belongs to that partner (with the partner's trial length)
      const brand = await getBrand();
      if (brand.partnerId && merchantId) await attachToPartner(merchantId as string, brand.partnerId);
      // signed up through a sales rep's link → the business is that rep's
      else if (merchantId) await attachToSalesRep(merchantId as string);
      if (merchantId) await attachToIgThread(merchantId as string).catch(() => undefined);
      redirect("/onboarding/templates"); // step 2: pick a ready-made card
    }
    lastError = error.message.includes("slug_taken") ? "slug_taken" : error.message.includes("merchant_limit_reached") ? "merchant_limit_reached" : "generic";
    if (lastError !== "slug_taken") break;
  }
  return { error: lastError };
}

async function attachToSalesRep(merchantId: string) {
  const jar = await cookies();
  const code = jar.get(SALES_REF_COOKIE)?.value;
  if (!code) return;
  await (await createClient()).rpc("attach_sales_rep", { p_merchant_id: merchantId, p_code: code });
  jar.delete(SALES_REF_COOKIE);
}

/**
 * Signed up through the personal link of an Instagram conversation → that conversation now knows its merchant.
 * The code comes from the link's cookie, or from the account (saved at sign-up: the e-mail confirmation may open in
 * another browser than Instagram's). Never matched by name or e-mail.
 */
async function attachToIgThread(merchantId: string) {
  const jar = await cookies();
  const cookie = jar.get(IG_REF_COOKIE)?.value;
  if (cookie) jar.delete(IG_REF_COOKIE);
  const { data } = await (await createClient()).auth.getClaims();
  const meta = data?.claims?.user_metadata as { ig_ref?: unknown } | undefined;
  await linkThreadToMerchant(signupCodeOf(cookie, meta?.ig_ref), merchantId);
}

async function attachToPartner(merchantId: string, partnerId: string) {
  const db = createAdminClient();
  const { data: p } = await db.from("partners").select("trial_days").eq("id", partnerId).single();
  await db.from("merchants").update({ partner_id: partnerId }).eq("id", merchantId);
  await db.from("subscriptions").update({ trial_ends_at: new Date(Date.now() + (p?.trial_days ?? 7) * 86400000).toISOString() }).eq("merchant_id", merchantId);
}
