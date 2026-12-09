import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { withSeason } from "@/lib/wallet/seasons";

/** Loads everything the public card page needs, by the card's secret token. Service role: token is the credential. */
export const getPublicCard = cache(async (token: string) => {
  if (!/^[A-Za-z0-9_-]{24,64}$/.test(token)) return null;
  const db = createAdminClient();
  const { data: card } = await db
    .from("loyalty_cards")
    .select("id, serial, balance, lifetime_earned, status, created_at, program_id, merchant_id, customer_id, referral_code, customer:customers(first_name), program:loyalty_programs(name, type, status, stamps_required, reward_title, terms, referral_enabled, referral_reward), merchant:merchants(name, status, locale, logo_path, phone, city, maps_url, review_url)")
    .eq("public_token", token)
    .maybeSingle();
  if (!card) return null;
  const [{ data: design }, { data: rewards }, { data: history }] = await Promise.all([
    db.from("card_designs").select("*").eq("program_id", card.program_id).maybeSingle(),
    db.from("rewards").select("id, name, description, cost, stock, is_milestone").eq("program_id", card.program_id).eq("is_active", true).order("cost"),
    db.from("loyalty_transactions").select("id, kind, amount, created_at, note").eq("card_id", card.id).order("created_at", { ascending: false }).limit(15),
  ]);
  // milestone gifts already given since the last regular reward (newest first, stop at the first regular one)
  const { data: reds } = await db.from("reward_redemptions").select("reward_id, reward:rewards!inner(is_milestone)").eq("card_id", card.id).neq("status", "canceled").order("created_at", { ascending: false }).limit(50);
  const claimedMilestones: string[] = [];
  for (const r of reds ?? []) { if (!r.reward.is_milestone) break; claimedMilestones.push(r.reward_id); }
  return { card, design: withSeason(design), rewards: rewards ?? [], history: history ?? [], claimedMilestones };
});
