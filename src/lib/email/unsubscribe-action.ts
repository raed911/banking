import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { readUnsubscribeToken } from "./unsubscribe";

/** Stops a merchant's emails to this customer. Returns the merchant name, or null for a bad link. */
export async function unsubscribeByToken(token: string) {
  const customerId = readUnsubscribeToken(token);
  if (!customerId) return null;
  const db = createAdminClient();
  const { data } = await db.from("customers").select("id, email_unsubscribed_at, merchant:merchants(name)").eq("id", customerId).maybeSingle();
  if (!data) return null;
  if (!data.email_unsubscribed_at) await db.from("customers").update({ email_unsubscribed_at: new Date().toISOString() }).eq("id", customerId);
  return { merchantName: data.merchant?.name ?? "" };
}

export async function peekUnsubscribe(token: string) {
  const customerId = readUnsubscribeToken(token);
  if (!customerId) return null;
  const { data } = await createAdminClient().from("customers").select("email_unsubscribed_at, merchant:merchants(name)").eq("id", customerId).maybeSingle();
  return data ? { merchantName: data.merchant?.name ?? "", done: !!data.email_unsubscribed_at } : null;
}
