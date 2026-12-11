import "server-only";
import { createHash } from "node:crypto";
import { fromHeader, isTestAddress, resendCreds, sendBatch, type OutgoingEmail } from "@/lib/email/resend";
import { renderCampaignEmail } from "@/lib/email/template";
import { unsubscribeToken } from "@/lib/email/unsubscribe";
import { baseUrlForMerchant } from "@/lib/brand";
import { createAdminClient } from "@/lib/supabase/admin";
import { addObjectMessage } from "@/lib/wallet/google";
import { googleCredsFor } from "@/lib/wallet/google-sync";
import { appleCredsFor, notifyApplePasses } from "@/lib/wallet/apple-sync";

import { CAMPAIGN_COUPON_DAYS, renderMessage, reviewPageUrl, withCouponLink } from "@/lib/campaign-message";
export { renderMessage };

type Result = { done: boolean; sent: number; failed: number; skipped: number; waiting?: string };

/**
 * Sends a batch of pending deliveries for a Wallet campaign:
 *  - Google Wallet: object message with notification;
 *  - Apple Wallet: the message becomes the pass's "news" field (changeMessage → lock-screen notification), then an APNs push.
 * A campaign with a coupon first gives each recipient their own copy: listed under "Mes coupons" on the Apple pass,
 * linked at the end of the Google message. No coupon (paused, exhausted…) → the message is not sent, since it announces it.
 */
export async function sendWalletCampaignBatch(campaignId: string, batch = 200): Promise<Result> {
  const db = createAdminClient();
  const { data: c } = await db.from("campaigns").select("id, merchant_id, name, channel, status, content, program_id, coupon_id, merchant:merchants(name, locale)").eq("id", campaignId).single();
  if (!c || !["scheduled", "sending"].includes(c.status)) return { done: true, sent: 0, failed: 0, skipped: 0 };
  const creds = await googleCredsFor(c.merchant_id);
  const apple = await appleCredsFor(c.merchant_id).catch(() => null);
  if (!creds && !apple) return { done: false, sent: 0, failed: 0, skipped: 0, waiting: "wallet_channel_not_connected" };
  if (c.status === "scheduled") await db.from("campaigns").update({ status: "sending" }).eq("id", c.id);

  const { data: deliveries } = await db.from("campaign_deliveries").select("id, customer_id, customer:customers(first_name)").eq("campaign_id", c.id).eq("status", "pending").limit(batch);
  let sent = 0, failed = 0, skipped = 0;
  const now = new Date(), end = new Date(Date.now() + 7 * 86400000);
  const applePassIds: string[] = [];
  const base = await baseUrlForMerchant(c.merchant_id);
  for (const d of deliveries ?? []) {
    const { data: passes } = await db.from("wallet_passes").select("id, platform, google_object_id, card:loyalty_cards!inner(id, customer_id, program_id, public_token)").is("removed_at", null).eq("card.customer_id", d.customer_id);
    const mine = (passes ?? []).filter((p) => !c.program_id || p.card.program_id === c.program_id);
    const targets = creds ? mine.filter((p) => p.platform === "google" && p.google_object_id) : [];
    const appleTargets = apple ? mine.filter((p) => p.platform === "apple") : [];
    if (!targets.length && !appleTargets.length) { await db.from("campaign_deliveries").update({ status: "skipped", error: "no_wallet_pass" }).eq("id", d.id); skipped++; continue; }
    try {
      let couponUrl: string | null = null;
      const giftCard = (targets[0] ?? appleTargets[0])?.card.id; // the card of a pass we are about to notify
      if (c.coupon_id && giftCard) {
        // the same copy comes back on a retry
        const { data: g, error: ge } = await db.rpc("issue_campaign_coupon", { p_campaign_id: c.id, p_card_id: giftCard, p_valid_days: CAMPAIGN_COUPON_DAYS });
        const r = g as { ok: boolean; error?: string; token?: string } | null;
        if (ge || !r?.ok || !r.token) throw new Error(`coupon_${r?.error ?? "error"}`);
        couponUrl = `${base}/k/${r.token}`;
      }
      const body = withCouponLink(renderMessage(String((c.content as { body?: string }).body ?? ""), { prenom: d.customer?.first_name ?? "", commerce: c.merchant?.name ?? "",
        avis: mine[0] ? reviewPageUrl(base, mine[0].card.public_token) : null }), couponUrl, c.merchant?.locale ?? "fr");
      for (const p of targets) await addObjectMessage(creds!, p.google_object_id!, { id: `campaign-${c.id}`, header: c.merchant?.name ?? c.name, body, notify: true, start: now, end });
      applePassIds.push(...appleTargets.map((p) => p.id));
      await db.from("campaign_deliveries").update({ status: "sent", sent_at: new Date().toISOString(), error: null }).eq("id", d.id); sent++;
    } catch (e) {
      await db.from("campaign_deliveries").update({ status: "failed", error: e instanceof Error ? e.message.slice(0, 200) : "error" }).eq("id", d.id); failed++;
    }
  }
  // Apple: deliveries are marked sent first, so the rebuilt passes carry the message; then wake the devices.
  if (apple && applePassIds.length) await notifyApplePasses(applePassIds, apple).catch(async (e) => {
    await db.from("system_logs").insert({ level: "error", source: "wallet.apple.campaign", message: e instanceof Error ? e.message.slice(0, 300) : "error", context: { campaign_id: c.id } });
  });
  const { count: remaining } = await db.from("campaign_deliveries").select("id", { count: "exact", head: true }).eq("campaign_id", c.id).eq("status", "pending");
  const tally = async (status: string) => (await db.from("campaign_deliveries").select("id", { count: "exact", head: true }).eq("campaign_id", c.id).eq("status", status)).count ?? 0;
  const [s, f, k] = await Promise.all([tally("sent"), tally("failed"), tally("skipped")]);
  const { data: cur } = await db.from("campaigns").select("stats").eq("id", c.id).single();
  const done = (remaining ?? 0) === 0;
  await db.from("campaigns").update({ stats: { ...(cur?.stats as object), sent: s, failed: f, skipped: k }, ...(done ? { status: "sent", sent_at: new Date().toISOString() } : {}) }).eq("id", c.id);
  if (done) await db.from("notifications").insert({ merchant_id: c.merchant_id, type: "campaign.sent", title: "Campagne envoyée", body: `${c.name} : ${s} envoyés`, link: "/dashboard/campaigns" });
  return { done, sent, failed, skipped };
}

/**
 * Sends a batch (≤ 100) of pending deliveries for an email campaign through Resend.
 * From "<Merchant> <no-reply@…>", reply-to the merchant's email, one-click unsubscribe (RFC 8058).
 */
export async function sendEmailCampaignBatch(campaignId: string, batch = 100): Promise<Result> {
  const db = createAdminClient();
  const { data: c } = await db.from("campaigns").select("id, merchant_id, name, channel, status, subject, content, coupon_id, program_id, merchant:merchants(name, email, locale, logo_path, brand_color)").eq("id", campaignId).single();
  if (!c || !["scheduled", "sending"].includes(c.status)) return { done: true, sent: 0, failed: 0, skipped: 0 };
  const creds = await resendCreds();
  if (!creds) return { done: false, sent: 0, failed: 0, skipped: 0, waiting: "email_channel_not_connected" };
  if (c.status === "scheduled") await db.from("campaigns").update({ status: "sending" }).eq("id", c.id);

  const app = await baseUrlForMerchant(c.merchant_id);
  const m = c.merchant!;
  const { data: coupon } = c.coupon_id ? await db.from("coupons").select("code").eq("id", c.coupon_id).maybeSingle() : { data: null };
  const { data: deliveries } = await db.from("campaign_deliveries").select("id, customer_id, customer:customers(first_name, email, email_unsubscribed_at, marketing_consent)").eq("campaign_id", c.id).eq("status", "pending").order("id").limit(batch);
  let skipped = 0;
  const ready: { id: string; email: OutgoingEmail }[] = [];
  for (const d of deliveries ?? []) {
    const cust = d.customer;
    if (!cust?.email || cust.email_unsubscribed_at || !cust.marketing_consent || isTestAddress(cust.email)) {
      await db.from("campaign_deliveries").update({ status: "skipped", error: !cust?.email ? "no_email" : cust.email && isTestAddress(cust.email) ? "test_address" : "no_consent" }).eq("id", d.id); skipped++; continue;
    }
    const { data: card } = await db.from("loyalty_cards").select("public_token").eq("customer_id", d.customer_id).eq("status", "active").match(c.program_id ? { program_id: c.program_id } : {}).limit(1).maybeSingle();
    const vars = { prenom: cust.first_name ?? "", commerce: m.name, avis: card ? reviewPageUrl(app, card.public_token) : null };
    const subject = renderMessage(c.subject ?? c.name, vars).slice(0, 150);
    const unsubscribeUrl = `${app}/u/${unsubscribeToken(d.customer_id)}`;
    const { html, text } = renderCampaignEmail({
      locale: m.locale, merchantName: m.name, logoUrl: m.logo_path ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/brand-assets/${m.logo_path}` : null,
      color: m.brand_color, subject, body: renderMessage(String((c.content as { body?: string }).body ?? ""), vars), couponCode: coupon?.code ?? null,
      cardUrl: card ? `${app}/c/${card.public_token}` : null, unsubscribeUrl,
    });
    ready.push({ id: d.id, email: {
      from: fromHeader(m.name, creds.fromEmail), to: [cust.email], subject, html, text, ...(m.email ? { reply_to: m.email } : {}),
      headers: { "List-Unsubscribe": `<${app}/api/email/unsubscribe/${unsubscribeToken(d.customer_id)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    } });
  }
  let sent = 0, failed = 0;
  if (ready.length) {
    try {
      // same deliveries → same key: a retried batch is not sent twice
      await sendBatch(creds, ready.map((r) => r.email), `campaign-${c.id}-${createHash("sha256").update(ready.map((r) => r.id).join(",")).digest("hex").slice(0, 32)}`);
      await db.from("campaign_deliveries").update({ status: "sent", sent_at: new Date().toISOString(), error: null }).in("id", ready.map((r) => r.id));
      sent = ready.length;
    } catch (e) {
      const msg = e instanceof Error ? e.message.slice(0, 200) : "error";
      // rate limit / server error: leave pending and retry later; anything else is a real failure
      if (/resend_(429|5\d\d)/.test(msg)) return { done: false, sent: 0, failed: 0, skipped, waiting: msg };
      await db.from("campaign_deliveries").update({ status: "failed", error: msg }).in("id", ready.map((r) => r.id));
      failed = ready.length;
    }
  }
  const { count: remaining } = await db.from("campaign_deliveries").select("id", { count: "exact", head: true }).eq("campaign_id", c.id).eq("status", "pending");
  const tally = async (status: string) => (await db.from("campaign_deliveries").select("id", { count: "exact", head: true }).eq("campaign_id", c.id).eq("status", status)).count ?? 0;
  const [s, f, k] = await Promise.all([tally("sent"), tally("failed"), tally("skipped")]);
  const { data: cur } = await db.from("campaigns").select("stats").eq("id", c.id).single();
  const done = (remaining ?? 0) === 0;
  await db.from("campaigns").update({ stats: { ...(cur?.stats as object), sent: s, failed: f, skipped: k }, ...(done ? { status: "sent", sent_at: new Date().toISOString() } : {}) }).eq("id", c.id);
  if (done) await db.from("notifications").insert({ merchant_id: c.merchant_id, type: "campaign.sent", title: "Campagne envoyée", body: `${c.name} : ${s} e-mails envoyés`, link: "/dashboard/campaigns" });
  return { done, sent, failed, skipped };
}
