"use server";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { requireMerchant } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { refreshWalletMerchant } from "@/lib/wallet/sync";
import { templateById } from "@/lib/card-templates/catalog";
import type { ActionState } from "@/lib/action";

const uuid = z.uuid();
const PROGRAM_NAME = { fr: "Carte fidélité", ar: "بطاقة الوفاء", en: "Loyalty card" } as const;

/**
 * A ready-made template becomes the merchant's card.
 * Without a programme: creates the programme (steps + reward of the template), its design, its reward and the counter link.
 * With a programme: only restyles its card (colours + progress drawing); the rules and the reward stay as the merchant set them.
 */
export async function applyTemplate(programId: string | null, _: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId, membership } = await requireMerchant("programs.manage");
  const tpl = templateById(String(form.get("template") ?? ""));
  if (!tpl) return { error: "validation" };
  const supabase = await createClient();
  const look = {
    background_color: tpl.colors.bg, foreground_color: tpl.colors.fg, label_color: tpl.colors.label, accent_color: tpl.colors.accent,
    background_glow: !!tpl.extra.glow, progress_style: tpl.style, progress_colors: tpl.extra, template_id: tpl.id,
  };

  if (programId) {
    const pid = uuid.parse(programId);
    const { data: program } = await supabase.from("loyalty_programs").select("id, type").eq("id", pid).eq("merchant_id", merchantId).maybeSingle();
    if (!program) return { error: "forbidden" };
    if (program.type === "points") return { error: "points" };
    const { error } = await supabase.from("card_designs").upsert({ program_id: pid, merchant_id: merchantId, ...look });
    if (error) return { error: "generic" };
    after(() => refreshWalletMerchant(merchantId).catch(() => undefined)); // the cards already in wallets take the new look
    revalidatePath("/dashboard", "layout");
    redirect(`/dashboard/programs/${pid}?tab=design`);
  }

  const locale = await getLocale();
  const { data: program, error } = await supabase.from("loyalty_programs").insert({
    merchant_id: merchantId, name: PROGRAM_NAME[locale === "ar" || locale === "en" ? locale : "fr"], type: "stamps", status: "active",
    stamps_required: tpl.steps, reward_title: tpl.reward, welcome_bonus: 0, cooldown_minutes: 5, max_earn_per_day: 3, max_earn_per_transaction: 1,
    referral_enabled: false, referral_reward: 1,
  }).select("id").single();
  if (error || !program) return { error: error?.code === "42501" ? "forbidden" : "generic" };
  await Promise.all([
    supabase.from("card_designs").insert({ program_id: program.id, merchant_id: merchantId, ...look, logo_text: membership.merchant.name.slice(0, 40) }),
    supabase.from("rewards").insert({ merchant_id: merchantId, program_id: program.id, name: tpl.reward, cost: tpl.steps }),
    supabase.from("enrollment_links").insert({ merchant_id: merchantId, program_id: program.id, name: "Comptoir", require_phone: true }),
  ]);
  revalidatePath("/dashboard", "layout");
  redirect(form.get("next") === "welcome" ? "/dashboard?welcome=1" : `/dashboard/programs/${program.id}?created=1`);
}

/** Back to the classic stamp grid (the colours stay). */
export async function backToClassicStamps(programId: string): Promise<void> {
  const { merchantId } = await requireMerchant("programs.manage");
  const pid = uuid.parse(programId);
  const supabase = await createClient();
  await supabase.from("card_designs").update({ progress_style: null, progress_colors: null, template_id: null }).eq("program_id", pid).eq("merchant_id", merchantId);
  after(() => refreshWalletMerchant(merchantId).catch(() => undefined));
  revalidatePath("/dashboard", "layout");
  redirect(`/dashboard/programs/${pid}?tab=design`);
}
