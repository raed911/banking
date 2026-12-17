import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { signupCodeOf } from "./core";

/**
 * Links a business just created to the Instagram conversation whose personal sign-up link its owner came through
 * (/s/<code>). Only by that code, never by a name, a phone number or an e-mail, and only a conversation that has no
 * merchant yet: the first business created through a link keeps it.
 */
export async function linkThreadToMerchant(code: unknown, merchantId: string): Promise<boolean> {
  const c = signupCodeOf(code);
  if (!c) return false;
  const db = createAdminClient();
  const { data } = await db.from("ig_sales_threads").update({ merchant_id: merchantId, merchant_linked_at: new Date().toISOString() })
    .eq("signup_code", c).is("merchant_id", null).select("id").maybeSingle();
  if (data) await db.from("audit_logs").insert({ merchant_id: merchantId, actor_id: null, actor_type: "system", action: "ig_sales.merchant_linked", entity_type: "ig_sales_thread", entity_id: data.id, details: {} });
  return !!data;
}
