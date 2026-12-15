import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { refreshWalletCard, refreshWalletCoupon, refreshWalletGift, refreshWalletMerchant } from "@/lib/wallet/sync";
import { sendEmailCampaignBatch, sendWalletCampaignBatch } from "@/lib/campaign-sender";
import { sendGiftCardEmail, sendInvoiceEmail, sendPartnerNotice, sendReferralRewardEmail, sendWelcomeEmail } from "@/lib/email/transactional";
import { notifyAppointment, type AppointmentEvent } from "@/lib/appointments/notify";
import { notifyInstallment } from "@/lib/installments/notify";

type Job = { id: number; kind: string; payload: Record<string, string> };
type Outcome = { ok: true } | { ok: false; error: string; deferSeconds?: number };

/** Sends (or defers) one scheduled campaign. Safe to call repeatedly. */
export async function processCampaign(campaignId: string): Promise<Outcome> {
      const db = createAdminClient();
      const { data: c } = await db.from("campaigns").select("id, merchant_id, channel, status").eq("id", campaignId).maybeSingle();
      if (!c || !["scheduled", "sending"].includes(c.status)) return { ok: true };
      if (c.channel === "card") {
        // In-card announcement: visible on every recipient's card page right away.
        const db2 = createAdminClient();
        await db2.from("campaign_deliveries").update({ status: "sent", sent_at: new Date().toISOString() }).eq("campaign_id", c.id).eq("status", "pending");
        const { count } = await db2.from("campaign_deliveries").select("id", { count: "exact", head: true }).eq("campaign_id", c.id).eq("status", "sent");
        const { data: cur } = await db2.from("campaigns").select("stats").eq("id", c.id).single();
        await db2.from("campaigns").update({ status: "sent", sent_at: new Date().toISOString(), stats: { ...(cur?.stats as object), sent: count ?? 0 } }).eq("id", c.id);
        return { ok: true };
      }
      if (c.channel === "wallet") {
        const r = await sendWalletCampaignBatch(c.id);
        if (r.waiting) return { ok: false, error: r.waiting, deferSeconds: 3600 };
        if (!r.done) return { ok: false, error: "more_batches", deferSeconds: 5 };
        return { ok: true };
      }
      if (c.channel === "email") {
        const r = await sendEmailCampaignBatch(c.id);
        // not connected yet → check again in an hour; rate limited → a minute
        if (r.waiting) return { ok: false, error: r.waiting, deferSeconds: r.waiting === "email_channel_not_connected" ? 3600 : 60 };
        if (!r.done) return { ok: false, error: "more_batches", deferSeconds: 2 };
        return { ok: true };
      }
      return { ok: false, error: `${c.channel}_channel_not_connected`, deferSeconds: 3600 };
    }

async function handle(job: Job): Promise<Outcome> {
  switch (job.kind) {
    case "wallet.update":
      await refreshWalletCard(job.payload.card_id!);
      return { ok: true };
    case "coupon.wallet":
      await refreshWalletCoupon(job.payload.issued_coupon_id!, job.payload.remind === "true");
      return { ok: true };
    case "gift.wallet":
      await refreshWalletGift(job.payload.gift_card_id!);
      return { ok: true };
    case "email.gift":
      await sendGiftCardEmail(job.payload.gift_card_id!);
      return { ok: true };
    case "email.welcome":
      await sendWelcomeEmail(job.payload.card_id!);
      return { ok: true };
    case "email.referral":
      await sendReferralRewardEmail(job.payload.referral_id!);
      return { ok: true };
    case "email.partner_notice":
      await sendPartnerNotice(job.payload.partner_id!, job.payload.kind ?? "admin_access");
      return { ok: true };
    case "email.invoice":
      await sendInvoiceEmail(job.payload.payment_id!);
      return { ok: true };
    case "wallet.refresh_merchant":
      await refreshWalletMerchant(job.payload.merchant_id!);
      return { ok: true };
    case "appointment.notify":
      await notifyAppointment(job.payload.appointment_id!, job.payload.event as AppointmentEvent);
      return { ok: true };
    case "installment.notify":
      await notifyInstallment(job.payload.installment_id!, Number(job.payload.days));
      return { ok: true };
    case "campaign.send":
      return processCampaign(job.payload.campaign_id!);
    default:
      return { ok: false, error: `unknown_job_kind:${job.kind}` };
  }
}

/** Claims due jobs and runs them; failures retry with exponential backoff (see worker_finish_job). */
export async function runDueJobs(limit = 20, budgetMs = 50_000) {
  const db = createAdminClient();
  const started = Date.now();
  const { data: jobs, error } = await db.rpc("worker_claim_jobs", { p_limit: limit });
  if (error) throw error;
  const results: { id: number; kind: string; ok: boolean; error?: string }[] = [];
  for (const job of (jobs ?? []) as Job[]) {
    if (Date.now() - started > budgetMs) { await db.rpc("worker_finish_job", { p_id: job.id, p_ok: false, p_error: "time_budget", p_defer_seconds: 5 }); continue; }
    let out: Outcome;
    try { out = await handle(job); } catch (e) { out = { ok: false, error: e instanceof Error ? e.message.slice(0, 300) : "error" }; }
    await db.rpc("worker_finish_job", { p_id: job.id, p_ok: out.ok, p_error: out.ok ? undefined : out.error, p_defer_seconds: out.ok ? undefined : out.deferSeconds });
    results.push({ id: job.id, kind: job.kind, ok: out.ok, error: out.ok ? undefined : out.error });
  }
  return results;
}
