import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { addObjectMessage } from "@/lib/wallet/google";
import { googleCredsFor } from "@/lib/wallet/google-sync";
import { notifyApplePasses } from "@/lib/wallet/apple-sync";
import { installmentLine } from "./text";

function todayIn(tz: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** Line for the customer's card: the next unpaid instalment (reminder wording once a reminder went out). */
export async function passInstallment(customerId: string, merchantId: string, tz: string, locale: string | null | undefined) {
  const db = createAdminClient();
  const { data } = await db.from("installments").select("seq, due_date, amount_millimes, last_reminder_days, plan:installment_plans!inner(id, title, status)")
    .eq("customer_id", customerId).eq("merchant_id", merchantId).is("paid_at", null).eq("plan.status", "active").order("due_date").limit(1);
  const next = data?.[0];
  if (!next?.plan) return null;
  const { count } = await db.from("installments").select("id", { count: "exact", head: true }).eq("plan_id", next.plan.id);
  const overdue = next.due_date < todayIn(tz);
  const days = overdue ? -1 : next.last_reminder_days;
  return installmentLine({ seq: next.seq, count: count ?? next.seq, title: next.plan.title, amount_millimes: next.amount_millimes, due_date: next.due_date }, days, locale);
}

/** Sends one reminder to every Wallet card the customer holds at this merchant (transactional: no marketing consent needed). */
export async function notifyInstallment(installmentId: string, days: number) {
  const db = createAdminClient();
  const { data: i } = await db.from("installments").select("id, plan_id, merchant_id, customer_id, seq, due_date, amount_millimes, paid_at, plan:installment_plans(title, status), merchant:merchants(name, locale), customer:customers(locale)").eq("id", installmentId).maybeSingle();
  if (!i || !i.plan || !i.merchant) return { skipped: "not_found" };
  if (i.paid_at || i.plan.status !== "active") return { skipped: "paid" };
  const { count } = await db.from("installments").select("id", { count: "exact", head: true }).eq("plan_id", i.plan_id);
  const locale = i.customer?.locale ?? i.merchant.locale;
  const body = installmentLine({ seq: i.seq, count: count ?? i.seq, title: i.plan.title, amount_millimes: i.amount_millimes, due_date: i.due_date }, days, locale);
  const { data: passes } = await db.from("wallet_passes").select("id, platform, google_object_id, card:loyalty_cards!inner(customer_id)").eq("card.customer_id", i.customer_id).eq("merchant_id", i.merchant_id).is("removed_at", null);
  const google = (passes ?? []).filter((p) => p.platform === "google" && p.google_object_id);
  const apple = (passes ?? []).filter((p) => p.platform === "apple");
  if (google.length) {
    const creds = await googleCredsFor(i.merchant_id);
    if (creds) for (const p of google) {
      await addObjectMessage(creds, p.google_object_id!, { id: `inst-${i.id}-${days}`, header: i.merchant.name, body, notify: true, start: new Date(), end: new Date(Date.parse(`${i.due_date}T23:59:00Z`) + 86400_000) });
    }
  }
  if (apple.length) await notifyApplePasses(apple.map((p) => p.id)); // the rebuilt pass carries the new line → lock-screen notification
  return { google: google.length, apple: apple.length };
}
