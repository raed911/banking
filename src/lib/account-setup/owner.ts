import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { OWNER_TOKEN, ownerCardMatches } from "./core";

/**
 * The card just enrolled through an owner link (/join/<code>?owner=<token>, sent to the merchant by the concierge) is
 * the merchant's own card for that set-up: its one test notification goes there. Called after a successful
 * enrolment; a wrong, foreign or already used token changes nothing. Never "the first card": only this link.
 */
export async function markOwnerCard(token: string, cardId: string): Promise<boolean> {
  if (!OWNER_TOKEN.test(token)) return false;
  const db = createAdminClient();
  const { data: run } = await db.from("account_setup_runs").select("id, merchant_id, applied, applied_at, owner_card_id").eq("owner_token", token).maybeSingle();
  if (!run) return false;
  const { data: card } = await db.from("loyalty_cards").select("id, merchant_id, program_id").eq("id", cardId).maybeSingle();
  const applied = run.applied && typeof run.applied === "object" && !Array.isArray(run.applied) ? (run.applied as { program_id?: string }) : {};
  if (!card || !ownerCardMatches({ applied_at: run.applied_at, merchant_id: run.merchant_id, owner_card_id: run.owner_card_id, program_id: applied.program_id ?? null }, card)) return false;
  const { data: marked } = await db.from("account_setup_runs").update({ owner_card_id: card.id, owner_enrolled_at: new Date().toISOString() }).eq("id", run.id).is("owner_card_id", null).select("id").maybeSingle();
  if (marked) await db.from("audit_logs").insert({ merchant_id: run.merchant_id, actor_id: null, actor_type: "system", action: "account_setup.owner_card", entity_type: "account_setup_run", entity_id: run.id, details: { card_id: card.id } });
  return !!marked;
}
