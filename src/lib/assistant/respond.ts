import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptSecret } from "@/lib/crypto/vault";
import { loadCredentials } from "@/lib/integrations";
import { baseUrlForMerchant, brandForMerchant } from "@/lib/brand";
import { normalizePhone } from "@/lib/phone";
import { DAY, HHMM } from "@/lib/appointments/time";
import { contactName, metaCreds, sendText, type MetaCreds } from "@/lib/meta/graph";
import type { InboundEvent } from "@/lib/meta/webhook";
import { ASSISTANT_DEFAULT_MODEL, runAssistantLoop, systemPrompt, toClaudeMessages, type ToolExec } from "./loop";
import { subscriptionEntitled, usageMonth } from "./entitlement";

export const channelTokenAad = (channelId: string) => `social_channel:${channelId}`;
const WINDOW_MS = 24 * 3600 * 1000;

async function anthropicCreds() {
  const c = await loadCredentials("anthropic", null);
  return c?.secrets.apiKey ? { apiKey: c.secrets.apiKey, model: c.config.model || ASSISTANT_DEFAULT_MODEL } : null;
}

async function channelToken(channelId: string) {
  const { data } = await createAdminClient().from("social_channels").select("token_ciphertext").eq("id", channelId).single();
  return data?.token_ciphertext ? decryptSecret(data.token_ciphertext, channelTokenAad(channelId)) : null;
}

/** Stores one webhook message. Returns the conversation to answer, if the assistant should answer it. */
export async function storeInbound(ev: InboundEvent, creds: MetaCreds): Promise<string | null> {
  const db = createAdminClient();
  const { data: ch } = await db.from("social_channels").select("id, merchant_id, status").eq("platform", ev.platform).eq("external_id", ev.accountId).maybeSingle();
  if (!ch || ch.status === "disconnected") return null;
  // our own replies come back as echoes: already stored with their message id
  if (ev.echo && ev.appId === creds.appId) return null;

  let { data: conv } = await db.from("conversations").select("id, status").eq("channel_id", ch.id).eq("external_user_id", ev.userId).maybeSingle();
  if (!conv) {
    const token = await channelToken(ch.id).catch(() => null);
    const name = token ? await contactName(creds, ev.platform, ev.userId, token) : null;
    const { data: created } = await db.from("conversations").upsert(
      { merchant_id: ch.merchant_id, channel_id: ch.id, platform: ev.platform, external_user_id: ev.userId, contact_name: name },
      { onConflict: "channel_id,external_user_id" },
    ).select("id, status").single();
    conv = created;
  }
  if (!conv) return null;

  const { error } = await db.from("conversation_messages").insert({
    conversation_id: conv.id, merchant_id: ch.merchant_id, direction: ev.echo ? "out" : "in", author: ev.echo ? "staff" : "customer",
    body: ev.text, external_id: ev.mid, created_at: ev.at.toISOString(),
  });
  if (error) return null; // duplicate delivery (Meta retries)

  if (ev.echo) {
    // someone of the team answered from Facebook / Instagram itself: the assistant steps back
    await db.from("conversations").update({ status: "human", last_message_at: ev.at.toISOString() }).eq("id", conv.id);
    return null;
  }
  const { data: cur } = await db.from("conversations").select("unread").eq("id", conv.id).single();
  await db.from("conversations").update({ last_message_at: ev.at.toISOString(), last_inbound_at: ev.at.toISOString(), unread: (cur?.unread ?? 0) + 1, status: conv.status === "closed" ? "bot" : conv.status }).eq("id", conv.id);
  return conv.status === "human" ? null : conv.id;
}

/** Answers a conversation with Claude, if the assistant is on, the platform keys exist and the monthly cap allows it. */
export async function respondToConversation(conversationId: string, opts: { debounceMs?: number } = {}) {
  const db = createAdminClient();
  const load = () => db.from("conversations").select("id, merchant_id, channel_id, platform, external_user_id, status, customer_id, last_inbound_at").eq("id", conversationId).single();
  let { data: conv } = await load();
  if (!conv || conv.status !== "bot") return { ok: false as const, reason: "not_bot" };
  // customers often send several short messages in a row: answer once, after the last one
  const seen = conv.last_inbound_at;
  if (opts.debounceMs) {
    await new Promise((r) => setTimeout(r, opts.debounceMs));
    ({ data: conv } = await load());
    if (!conv || conv.status !== "bot" || conv.last_inbound_at !== seen) return { ok: false as const, reason: "superseded" };
  }
  if (!conv.last_inbound_at || Date.now() - Date.parse(conv.last_inbound_at) > WINDOW_MS) return { ok: false as const, reason: "window_closed" };

  const [{ data: settings }, { data: merchant }, { data: booking }, { data: usage }, meta, ai, token] = await Promise.all([
    db.from("assistant_settings").select("*").eq("merchant_id", conv.merchant_id).maybeSingle(),
    db.from("merchants").select("name, timezone, status").eq("id", conv.merchant_id).single(),
    db.from("booking_settings").select("enabled, code, program_id").eq("merchant_id", conv.merchant_id).maybeSingle(),
    db.from("assistant_usage").select("replies").eq("merchant_id", conv.merchant_id).eq("month", usageMonth()).maybeSingle(),
    metaCreds(), anthropicCreds(), channelToken(conv.channel_id).catch(() => null),
  ]);
  if (!settings?.enabled || merchant?.status !== "active") return { ok: false as const, reason: "disabled" };
  if (!meta || !ai || !token) return { ok: false as const, reason: "not_configured" };
  if ((usage?.replies ?? 0) >= settings.monthly_reply_cap) return { ok: false as const, reason: "cap_reached" };
  const { data: sub } = await db.from("subscriptions").select("status, trial_ends_at, current_period_end").eq("merchant_id", conv.merchant_id).maybeSingle();
  if (!subscriptionEntitled(sub)) return { ok: false as const, reason: "not_entitled" };
  // the assistant is a paid add-on (sales demo accounts are free)
  const { data: planOn } = await db.rpc("assistant_active", { p_merchant_id: conv.merchant_id });
  if (!planOn) return { ok: false as const, reason: "no_plan" };

  const { data: rows } = await db.from("conversation_messages").select("direction, author, body, created_at").eq("conversation_id", conv.id).order("created_at", { ascending: false }).limit(30);
  const messages = toClaudeMessages((rows ?? []).reverse());
  if (!messages.length || messages[messages.length - 1]!.role !== "user") return { ok: false as const, reason: "nothing_to_answer" };

  const tz = merchant.timezone || "Africa/Tunis";
  const base = await baseUrlForMerchant(conv.merchant_id);
  const brand = await brandForMerchant(conv.merchant_id);
  const bookingOn = !!(settings.booking_enabled && booking?.enabled && booking.code);
  const now = new Date();
  const today = new Intl.DateTimeFormat("fr-FR", { timeZone: tz, weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(now);
  const todayIso = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now);

  const execute: ToolExec = async (name, input) => {
    if (name === "check_availability") {
      if (!bookingOn) return { text: "Online booking is not available for this business." };
      const day = String(input.day ?? "");
      if (!DAY.test(day)) return { text: "Invalid day, use YYYY-MM-DD." };
      const { data } = await db.rpc("booking_availability", { p_code: booking!.code, p_day: day });
      const r = data as { ok: boolean; slots?: string[] } | null;
      if (!r?.ok) return { text: "Booking is unavailable right now." };
      return { text: r.slots?.length ? `Free times on ${day}: ${r.slots.join(", ")}` : `No free time on ${day}.` };
    }
    if (name === "book_appointment") {
      if (!bookingOn) return { text: "Online booking is not available for this business." };
      const day = String(input.day ?? ""), time = String(input.time ?? "");
      const phone = normalizePhone(String(input.phone ?? ""));
      if (!DAY.test(day) || !HHMM.test(time)) return { text: "Invalid day or time." };
      if (!phone) return { text: "The phone number is not valid: ask the customer again." };
      const last = String(input.last_name ?? "").trim();
      const { data } = await db.rpc("book_appointment", {
        p_code: booking!.code, p_day: day, p_time: time, p_first_name: String(input.first_name ?? "").slice(0, 60),
        p_last_name: (last && last !== "-" ? last.slice(0, 60) : null) as string, p_phone: phone,
        p_note: `${String(input.note ?? "").slice(0, 400)} (via ${conv!.platform === "instagram" ? "Instagram" : "Messenger"})`, p_locale: "fr", p_card_token: null as unknown as string,
      });
      const r = data as { ok: boolean; error?: string; card_token?: string; customer_id?: string } | null;
      if (!r?.ok) return { text: r?.error === "slot_taken" ? "This time was just taken: check availability again and offer other times." : r?.error === "too_many" ? "This customer already has 2 upcoming appointments." : `Booking failed (${r?.error ?? "error"}).` };
      if (r.card_token) {
        const { data: card } = await db.from("loyalty_cards").select("customer_id").eq("public_token", r.card_token).maybeSingle();
        if (card?.customer_id) await db.from("conversations").update({ customer_id: card.customer_id }).eq("id", conv!.id);
      }
      await db.from("notifications").insert({ merchant_id: conv!.merchant_id, type: "assistant.booking", title: `Nouvelle demande de rendez-vous (${day} ${time})`, body: `Réservée par l'assistant sur ${conv!.platform === "instagram" ? "Instagram" : "Messenger"}.`, link: "/dashboard/appointments" });
      return { text: `Request sent for ${day} at ${time}; the business will confirm it.${r.card_token ? ` Card link (confirmation arrives there): ${base}/c/${r.card_token}` : ""}` };
    }
    if (name === "loyalty_card_link") {
      const { data: link } = await db.from("enrollment_links").select("code").eq("merchant_id", conv!.merchant_id).eq("is_active", true).order("created_at").limit(1).maybeSingle();
      return { text: link ? `${base}/join/${link.code}` : "This business has no loyalty card link yet." };
    }
    if (name === "current_offers") {
      const nowIso = new Date().toISOString();
      const [{ data: coupons }, { data: programs }] = await Promise.all([
        db.from("coupons").select("name, kind, value, description, terms, ends_at, min_purchase_millimes, starts_at").eq("merchant_id", conv!.merchant_id).eq("status", "active").or(`ends_at.is.null,ends_at.gt.${nowIso}`).limit(10),
        db.from("loyalty_programs").select("name, type, stamps_required, points_per_unit, reward_title, welcome_bonus, referral_enabled, referral_reward, description").eq("merchant_id", conv!.merchant_id).eq("status", "active").limit(3),
      ]);
      const dt = (n: number) => `${(n / 1000).toLocaleString("fr-TN")} DT`;
      const c = (coupons ?? []).filter((x) => !x.starts_at || x.starts_at <= nowIso).map((x) => {
        const v = x.kind === "percent" ? `-${x.value}%` : x.kind === "fixed" && x.value ? `-${dt(x.value)}` : x.kind === "free_item" ? "free item" : "special offer";
        return `- ${x.name}: ${v}${x.description ? ` (${x.description})` : ""}${x.min_purchase_millimes ? `, from ${dt(x.min_purchase_millimes)} purchase` : ""}${x.ends_at ? `, until ${x.ends_at.slice(0, 10)}` : ""}${x.terms ? `. Terms: ${x.terms}` : ""}`;
      });
      const p = (programs ?? []).map((x) => `- Loyalty card "${x.name}" (${x.type}${x.type === "stamps" && x.stamps_required ? `, ${x.stamps_required} stamps` : ""})${x.reward_title ? `, reward: ${x.reward_title}` : ""}${x.welcome_bonus ? `, welcome bonus: ${x.welcome_bonus}` : ""}${x.referral_enabled && x.referral_reward ? `, referral reward: ${x.referral_reward}` : ""}. Free, on the phone (Apple/Google Wallet).`);
      if (!c.length && !p.length) return { text: "No active coupon or loyalty program right now: do not mention any offer." };
      return { text: [c.length ? `Active coupons/promotions (get them via the loyalty card or at the counter):\n${c.join("\n")}` : "No active coupon.", p.join("\n")].filter(Boolean).join("\n") };
    }
    if (name === "save_lead") {
      const phone = normalizePhone(String(input.phone ?? ""));
      if (!phone) return { text: "The phone number is not valid: ask the customer again." };
      const first = String(input.first_name ?? "").trim().slice(0, 60);
      const interest = String(input.interest ?? "").trim().slice(0, 500);
      await db.from("conversation_messages").insert({ conversation_id: conv!.id, merchant_id: conv!.merchant_id, direction: "out", author: "system", body: `Prospect : ${first} · ${phone}\n${interest}` });
      if (first) await db.from("conversations").update({ contact_name: first }).eq("id", conv!.id).is("contact_name", null);
      await db.from("notifications").insert({ merchant_id: conv!.merchant_id, type: "assistant.lead", title: `Nouveau prospect : ${first} (${phone})`, body: interest.slice(0, 300), link: `/dashboard/assistant/${conv!.id}` });
      return { text: "Saved: the team will call them back. Thank them and tell them when they can expect the call if the business information says so." };
    }
    if (name === "ask_team") {
      const q = String(input.question ?? "").trim().slice(0, 500);
      await db.from("conversation_messages").insert({ conversation_id: conv!.id, merchant_id: conv!.merchant_id, direction: "out", author: "system", body: `Question pour l'équipe : ${q}` });
      await db.from("notifications").insert({ merchant_id: conv!.merchant_id, type: "assistant.question", title: "Question d'un client", body: q.slice(0, 300), link: `/dashboard/assistant/${conv!.id}` });
      return { text: "Sent to the team; they will call the customer back. Keep the conversation going: answer their other questions and propose a next step." };
    }
    if (name === "handoff_to_human") {
      await db.from("conversations").update({ status: "human", handoff_reason: String(input.reason ?? "").slice(0, 300) }).eq("id", conv!.id);
      await db.from("notifications").insert({ merchant_id: conv!.merchant_id, type: "assistant.handoff", title: "Un client attend une réponse", body: String(input.reason ?? "").slice(0, 300), link: `/dashboard/assistant/${conv!.id}` });
      return { text: "Handed over to the team.", handoff: true };
    }
    return { text: "Unknown tool." };
  };

  // One turn per customer message, whichever path (webhook or poller) gets here first: the claim is the time of the
  // newest customer message being answered, so a later message can be claimed again but the same one never twice.
  const { data: claimed } = await db.from("conversations").update({ answered_inbound_at: conv.last_inbound_at })
    .eq("id", conv.id).eq("status", "bot").or(`answered_inbound_at.is.null,answered_inbound_at.lt."${conv.last_inbound_at}"`)
    .select("id").maybeSingle();
  if (!claimed) return { ok: false as const, reason: "already_answered" };

  const result = await runAssistantLoop({
    client: new Anthropic({ apiKey: ai.apiKey }),
    model: ai.model,
    system: [
      { type: "text", text: systemPrompt({ name: merchant.name, info: settings.business_info, tone: settings.tone, booking: bookingOn, brand: brand.name }), cache_control: { type: "ephemeral" } },
      { type: "text", text: `Now: ${today} (${todayIso}, timezone ${tz}). Channel: ${conv.platform === "instagram" ? "Instagram" : "Facebook Messenger"}.` },
    ],
    messages,
    execute,
  });
  await db.rpc("assistant_take_reply", { p_merchant: conv.merchant_id, p_input: result.inputTokens, p_output: result.outputTokens });

  if (result.refused || (!result.reply && result.handoff)) {
    await db.from("conversations").update({ status: "human", handoff_reason: result.handoff }).eq("id", conv.id);
  }
  if (!result.reply) return { ok: true as const, sent: false };
  const mid = await sendText(meta, token, conv.external_user_id, result.reply);
  await db.from("conversation_messages").insert({ conversation_id: conv.id, merchant_id: conv.merchant_id, direction: "out", author: "assistant", body: result.reply.slice(0, 4000), external_id: mid });
  await db.from("conversations").update({ last_message_at: new Date().toISOString() }).eq("id", conv.id);
  return { ok: true as const, sent: true };
}

/** A team member's reply typed in VAYRO. */
export async function sendStaffReply(conversationId: string, text: string) {
  const db = createAdminClient();
  const { data: conv } = await db.from("conversations").select("id, merchant_id, channel_id, external_user_id, last_inbound_at").eq("id", conversationId).single();
  if (!conv) return { ok: false as const, error: "not_found" };
  if (!conv.last_inbound_at || Date.now() - Date.parse(conv.last_inbound_at) > WINDOW_MS) return { ok: false as const, error: "window_closed" };
  const [meta, token] = await Promise.all([metaCreds(), channelToken(conv.channel_id).catch(() => null)]);
  if (!meta || !token) return { ok: false as const, error: "not_configured" };
  try {
    const mid = await sendText(meta, token, conv.external_user_id, text);
    await db.from("conversation_messages").insert({ conversation_id: conv.id, merchant_id: conv.merchant_id, direction: "out", author: "staff", body: text.slice(0, 4000), external_id: mid });
    await db.from("conversations").update({ last_message_at: new Date().toISOString(), unread: 0 }).eq("id", conv.id);
    return { ok: true as const };
  } catch {
    return { ok: false as const, error: "send_failed" };
  }
}
