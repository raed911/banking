"use server";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMerchant } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { ActionState } from "@/lib/action";
import { refreshWalletMerchant } from "@/lib/wallet/sync";

/** The business's Google review link (Google Business Profile → "Ask for reviews"). */
export async function saveReviewLink(_: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId } = await requireMerchant("settings.manage");
  const p = z.object({ review_url: z.url({ protocol: /^https$/ }).max(500).optional().or(z.literal("")) }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "invalid_link" };
  const { error } = await (await createClient()).from("merchants").update({ review_url: p.data.review_url || null }).eq("id", merchantId);
  if (error) return { error: "generic" };
  revalidatePath("/dashboard/reviews");
  after(() => refreshWalletMerchant(merchantId).catch(() => undefined)); // the link is also on the back of the passes
  return { ok: true };
}

const AutoSchema = z.object({
  delay_value: z.coerce.number().int().min(0).max(4320),
  delay_unit: z.enum(["minutes", "hours"]),
  cooldown_days: z.coerce.number().int().min(7).max(365),
  message: z.string().trim().min(3).max(300),
});

/** Automatic review request on the Wallet card, a few hours after a visit. */
export async function saveReviewAutomation(_: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId } = await requireMerchant("campaigns.manage");
  const p = AutoSchema.safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "validation" };
  const enabled = form.get("enabled") === "on";
  if (enabled && !p.data.message.includes("{avis}")) return { error: "avis_missing" };
  const supabase = await createClient();
  if (enabled) {
    const { data: m } = await supabase.from("merchants").select("review_url").eq("id", merchantId).single();
    if (!m?.review_url) return { error: "link_missing" };
  }
  const delay_minutes = p.data.delay_unit === "hours" ? p.data.delay_value * 60 : p.data.delay_value;
  if (delay_minutes > 4320) return { error: "validation" };
  const row = { cooldown_days: p.data.cooldown_days, message: p.data.message, delay_minutes, enabled, channel: "wallet" as const };
  const { data: existing } = await supabase.from("automations").select("id").eq("merchant_id", merchantId).eq("kind", "review").maybeSingle();
  const { error } = existing ? await supabase.from("automations").update(row).eq("id", existing.id) : await supabase.from("automations").insert({ ...row, merchant_id: merchantId, kind: "review" });
  if (error) return { error: "generic" };
  revalidatePath("/dashboard/reviews");
  return { ok: true };
}

/** Marks a private message as handled (or back to new). */
export async function setFeedbackStatus(id: string, status: "new" | "handled") {
  const { merchantId } = await requireMerchant("customers.manage");
  const { error } = await (await createClient()).from("customer_feedback").update({ status: z.enum(["new", "handled"]).parse(status) }).eq("id", z.uuid().parse(id)).eq("merchant_id", merchantId);
  if (error) throw new Error("update_failed");
  revalidatePath("/dashboard/reviews");
}
