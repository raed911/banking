import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadCredentials } from "@/lib/integrations";
import {
  AUTO_MAX_PER_RUN, MEDIA_PER_THREAD, HISTORY_LIMIT, OLD_REPLY_MAX_AGE_MS, WINDOW_MS, attachmentHostAllowed, imagesToCopy, isOnboardingHandoff, needsOldReply, signupUrl, storedMessage, type ThreadMedia,
  IG_GRAPH_VERSION, IG_SALES_MODELS, VAYRO_IG_USER_ID, autoCutoff, autoSendDecision, conversationChanged, lastCustomerMessageAt, needsDraft,
  parseConversations, parseDraftOutput, parseMessages, tunisDayStart, unansweredCustomerMessages, windowRemainingMs, type IgMessage, type IgSalesModel,
} from "./core";
import { createHash } from "node:crypto";
import { DRAFT_SCHEMA, salesFacts, salesSystemPrompt, transcript } from "./prompt";
import { normalizeIncomingImage } from "@/lib/account-setup/image";
import { BRAND_BUCKET } from "@/lib/storage";

export const SITE_URL = "https://vayrocard.company";

/** Time budget of one poller run (the route may run 60 s). */
const RUN_BUDGET_MS = 45_000;
/** At most this many drafts (Claude calls) per run. */
const MAX_DRAFTS_PER_RUN = 3;
/** At most this many conversations re-read per run. */
const MAX_THREAD_READS_PER_RUN = 10;

export type IgCreds = { igUserId: string; token: string };

/** The «Vayro studio» Instagram token (Integrations). SERVER ONLY — never log or return it. */
export async function igCreds(): Promise<IgCreds | null> {
  const c = await loadCredentials("instagram_vayro", null);
  if (!c?.secrets.accessToken) return null;
  return { igUserId: c.config.igUserId || VAYRO_IG_USER_ID, token: c.secrets.accessToken };
}

export class IgGraphError extends Error {
  constructor(message: string, public code?: number, public status?: number, public subcode?: number) { super(message); }
  /** The message with Instagram's raw error code and subcode, as kept on a draft that could not be sent. */
  get detail() {
    return `${this.message} [code ${this.code ?? "?"}, subcode ${this.subcode ?? "none"}, http ${this.status ?? "?"}]`.slice(0, 500);
  }
}

/** One Graph call with the Instagram token (the token goes in the Authorization header, never in a logged URL). */
export async function igGraph<T = Record<string, unknown>>(creds: IgCreds, path: string, opts: { method?: "GET" | "POST"; params?: Record<string, string>; body?: unknown } = {}): Promise<T> {
  const url = new URL(`https://graph.facebook.com/${IG_GRAPH_VERSION}/${path.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(opts.params ?? {})) url.searchParams.set(k, v);
  const res = await fetch(url, {
    method: opts.method ?? "GET",
    headers: { Authorization: `Bearer ${creds.token}`, ...(opts.body ? { "Content-Type": "application/json" } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; code?: number; error_subcode?: number } };
  if (!res.ok || json.error) throw new IgGraphError((json.error?.message ?? `graph_${res.status}`).slice(0, 300), json.error?.code, res.status, json.error?.error_subcode);
  return json;
}

export async function igUsername(creds: IgCreds) {
  const r = await igGraph<{ username?: string }>(creds, creds.igUserId, { params: { fields: "username" } });
  return r.username ?? null;
}

export async function listConversations(creds: IgCreds) {
  const r = await igGraph(creds, `${creds.igUserId}/conversations`, { params: { platform: "instagram", fields: "updated_time,participants", limit: "25" } });
  return parseConversations(r, creds.igUserId);
}

export async function readMessages(creds: IgCreds, conversationId: string) {
  const fields = (extra: string) => ({ params: { fields: `messages.limit(${HISTORY_LIMIT}){id,message,from,created_time${extra}}` } });
  // with the pictures when Instagram accepts the field; a refusal of it must never stop the assistant
  const r = await igGraph(creds, conversationId, fields(",attachments{id,mime_type,name,image_data,file_url}"))
    .catch((e) => { if (e instanceof IgGraphError && e.status === 400) return igGraph(creds, conversationId, fields("")); throw e; });
  return parseMessages(r, creds.igUserId).slice(-HISTORY_LIMIT);
}

/** The largest picture downloaded from Instagram. */
const MEDIA_MAX_BYTES = 8 * 1024 * 1024;

/**
 * Downloads one picture of a conversation. Instagram's media addresses redirect to its CDN: redirects are followed by
 * hand, and every address on the way must be one of Instagram's own media hosts (nothing else is ever fetched).
 */
async function fetchMedia(url: string): Promise<Buffer | null> {
  let next = url;
  for (let hop = 0; hop < 4; hop++) {
    if (!attachmentHostAllowed(next)) return null;
    const res = await fetch(next, { signal: AbortSignal.timeout(10_000), redirect: "manual", cache: "no-store" });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) return null;
      try { next = new URL(loc, next).toString(); } catch { return null; }
      continue;
    }
    if (!res.ok || !(res.headers.get("content-type") ?? "image/").startsWith("image/") || Number(res.headers.get("content-length") ?? 0) > MEDIA_MAX_BYTES) return null;
    const raw = Buffer.from(await res.arrayBuffer());
    return raw.length <= MEDIA_MAX_BYTES ? raw : null;
  }
  return null;
}

/**
 * Copies the pictures a prospect just sent (the logo) into storage: Instagram's media addresses expire within hours.
 * Each picture is re-encoded, never stored as received, under an address nobody can guess.
 */
export async function copyThreadMedia(threadId: string, messages: IgMessage[], media: ThreadMedia[]): Promise<ThreadMedia[]> {
  const todo = imagesToCopy(messages, media);
  if (!todo.length) return media;
  const db = createAdminClient();
  const out = [...media];
  for (const t of todo) {
    try {
      const raw = await fetchMedia(t.url);
      const img = raw ? await normalizeIncomingImage(raw) : null;
      if (!img) continue;
      const path = `ig-sales/${threadId}/${createHash("sha256").update(`${threadId}#${t.messageId}#${t.index}`).digest("hex").slice(0, 32)}.${img.ext}`;
      const { error } = await db.storage.from(BRAND_BUCKET).upload(path, img.data, { contentType: img.contentType, upsert: true, cacheControl: "31536000" });
      if (!error) out.push({ message_id: t.messageId, index: t.index, path, at: t.at });
    } catch { /* tried again on the next change of the conversation */ }
  }
  return out.slice(-MEDIA_PER_THREAD);
}

type Settings = { enabled: boolean; mode: string; model: string; hourly_cap: number; daily_cap: number; auto_since: string | null };

async function salesContext() {
  const db = createAdminClient();
  const [{ data: prices }, { data: plan }, { data: addon }] = await Promise.all([
    db.from("plan_prices").select("period, interval_months, amount_millimes, label, badge, plan:plans!inner(key)").eq("is_active", true).eq("plan.key", "pro").order("interval_months"),
    db.from("plans").select("trial_days").eq("key", "pro").maybeSingle(),
    db.from("assistant_prices").select("months, amount_millimes").eq("is_active", true).order("months"),
  ]);
  return salesFacts({
    prices: (prices ?? []).map((p) => ({ period: p.period, interval_months: p.interval_months, amount_millimes: Number(p.amount_millimes), label: p.label, badge: p.badge })),
    trialDays: plan?.trial_days ?? 14,
    assistantPrices: (addon ?? []).map((p) => ({ months: p.months, amount_millimes: Number(p.amount_millimes) })),
    siteUrl: SITE_URL,
  });
}

/** Asks Claude for one draft. Never sends anything. */
async function writeDraft(apiKey: string, model: IgSalesModel, facts: string, messages: IgMessage[], link: { signupUrl: string | null; registered: boolean; reopening?: boolean }) {
  const client = new Anthropic({ apiKey, timeout: 40_000, maxRetries: 1 });
  const res = await client.beta.messages.create({
    model,
    max_tokens: 4000,
    ...(model === "claude-haiku-5-5" ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }),
    output_config: { effort: "medium", format: { type: "json_schema", schema: DRAFT_SCHEMA as unknown as Record<string, unknown> } },
    cache_control: { type: "ephemeral" },
    system: [{ type: "text", text: salesSystemPrompt(facts) }],
    messages: [{ role: "user", content: transcript(messages, link) }],
  });
  const inputTokens = (res.usage.input_tokens ?? 0) + (res.usage.cache_read_input_tokens ?? 0) + (res.usage.cache_creation_input_tokens ?? 0);
  const outputTokens = res.usage.output_tokens ?? 0;
  if (res.stop_reason === "refusal") return { out: { reply: "", handoff: true, reason: "model_refusal" }, inputTokens, outputTokens, refused: true };
  const text = res.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text).join("\n");
  return { out: parseDraftOutput(text), inputTokens, outputTokens, refused: false };
}

export type PollResult = { ok: boolean; skipped?: string; conversations?: number; read?: number; drafts?: number; capped?: boolean; errors?: number; autoSent?: number; autoStopped?: boolean; oldDrafts?: number };

/**
 * One poller run: read recent conversations, refresh the changed ones, write at most a few drafts.
 * Mode 'draft': drafts only, nothing is sent. Mode 'auto': the drafts that pass every rule of
 * autoSendDecision are then sent by autoSendDrafts.
 */
export async function pollIgSales(): Promise<PollResult> {
  const started = Date.now();
  const db = createAdminClient();
  const { data: settings } = await db.from("ig_sales_settings").select("enabled, mode, model, hourly_cap, daily_cap, auto_since").eq("id", true).maybeSingle<Settings>();
  if (!settings?.enabled) return { ok: true, skipped: "disabled" };
  const [ig, ai] = await Promise.all([igCreds(), loadCredentials("anthropic", null)]);
  if (!ig) return { ok: true, skipped: "instagram_not_configured" };
  const apiKey = ai?.secrets.apiKey;

  let conversations;
  try {
    conversations = await listConversations(ig);
  } catch (e) {
    await db.from("ig_sales_settings").update({ last_polled_at: new Date().toISOString(), last_poll_error: e instanceof IgGraphError ? e.message : "instagram_unavailable" }).eq("id", true);
    return { ok: false, skipped: "instagram_error" };
  }
  const { data: known } = await db.from("ig_sales_threads").select("id, conversation_id, status, last_handled_message_id, conversation_updated_at, media").in("conversation_id", conversations.map((c) => c.id));
  const byConv = new Map((known ?? []).map((t) => [t.conversation_id, t]));
  const model = (IG_SALES_MODELS as readonly string[]).includes(settings.model) ? (settings.model as IgSalesModel) : "claude-sonnet-5-5";

  let read = 0, drafts = 0, errors = 0, capped = false;
  let facts: string | null = null;
  // oldest change first among the changed ones, so nobody waits forever behind newer threads
  const changed = conversations.filter((c) => conversationChanged(c.updatedTime, byConv.get(c.id)?.conversation_updated_at)).reverse();
  for (const conv of changed) {
    if (read >= MAX_THREAD_READS_PER_RUN || Date.now() - started > RUN_BUDGET_MS) break;
    read++;
    let messages: IgMessage[];
    try { messages = await readMessages(ig, conv.id); } catch { errors++; continue; }
    const customer = conv.customer ?? (() => { const m = messages.find((x) => !x.fromUs); return m ? { id: m.fromId, username: null } : null; })();
    if (!customer) continue;
    const last = messages[messages.length - 1];
    const row = {
      conversation_id: conv.id, customer_igsid: customer.id, customer_username: customer.username?.slice(0, 100) ?? null,
      messages: messages.map(storedMessage),
      last_message_id: last?.id ?? null, last_message_at: last?.at ?? null, last_customer_message_at: lastCustomerMessageAt(messages),
    };
    const prev = byConv.get(conv.id);
    const { data: thread } = prev
      ? await db.from("ig_sales_threads").update(row).eq("id", prev.id).select("id, status, last_handled_message_id, signup_code, merchant_id, media").single()
      : await db.from("ig_sales_threads").upsert(row, { onConflict: "conversation_id" }).select("id, status, last_handled_message_id, signup_code, merchant_id, media").single();
    if (!thread) { errors++; continue; }
    // keep the pictures the prospect sent (their logo) before Instagram's addresses expire
    const before = (Array.isArray(thread.media) ? thread.media : []) as unknown as ThreadMedia[];
    const media = await copyThreadMedia(thread.id, messages, before).catch(() => before);
    if (media.length !== before.length) await db.from("ig_sales_threads").update({ media }).eq("id", thread.id);

    const wants = needsDraft({ status: thread.status, lastHandledMessageId: thread.last_handled_message_id }, messages)
      && windowRemainingMs(row.last_customer_message_at) > 0;
    // the thread is marked read only once nothing is left to do for it (a capped thread is retried next run)
    const markRead = () => db.from("ig_sales_threads").update({ conversation_updated_at: conv.updatedTime }).eq("id", thread.id);
    if (!wants) { await markRead(); continue; }
    if (!apiKey || capped || drafts >= MAX_DRAFTS_PER_RUN || Date.now() - started > RUN_BUDGET_MS - 15_000) continue;

    const { data: callId } = await db.rpc("ig_sales_take_call", { p_thread: thread.id, p_model: model });
    if (!callId) { capped = true; continue; }
    try {
      facts ??= await salesContext();
      const r = await writeDraft(apiKey, model, facts, messages, { signupUrl: thread.signup_code ? signupUrl(SITE_URL, thread.signup_code) : null, registered: !!thread.merchant_id });
      // "ONBOARDING: …" is a note for the concierge (it prepares la carte), not a call for Raed: the assistant keeps the conversation
      const parks = r.out.handoff && !isOnboardingHandoff(r.out.reason);
      await db.from("ig_sales_calls").update({ input_tokens: r.inputTokens, output_tokens: r.outputTokens, ok: !r.refused }).eq("id", callId);
      const answered = unansweredCustomerMessages(messages);
      await db.from("ig_sales_drafts").update({ status: "superseded" }).eq("thread_id", thread.id).eq("status", "pending").in("kind", ["reply", "old"]);
      if (r.out.reply) {
        await db.from("ig_sales_drafts").insert({
          thread_id: thread.id, answers_message_ids: answered.map((m) => m.id), answers_text: answered.map((m) => m.text).join("\n").slice(0, 4000),
          draft_text: r.out.reply.slice(0, 2000), handoff: parks, handoff_reason: r.out.reason?.slice(0, 300) || null,
          model, input_tokens: r.inputTokens, output_tokens: r.outputTokens,
        });
      }
      await db.from("ig_sales_threads").update({
        last_handled_message_id: last!.id, conversation_updated_at: conv.updatedTime,
        ...(parks ? { status: "needs_raed" as const, handoff_reason: (r.out.reason || "handoff").slice(0, 300) } : r.out.handoff ? { handoff_reason: (r.out.reason || "handoff").slice(0, 300) } : {}),
      }).eq("id", thread.id);
      drafts++;
    } catch (e) {
      errors++;
      await db.from("ig_sales_calls").update({ ok: false }).eq("id", callId);
      await db.from("system_logs").insert({ level: "error", source: "ig-sales", message: "draft failed", context: { thread_id: thread.id, error: e instanceof Anthropic.APIError ? `anthropic_${e.status}` : "error" } });
    }
  }
  // «محادثات قديمة»: conversations left unanswered past the 24 h window get a reply Raed can copy (never sent by the app)
  let oldDrafts = 0;
  if (apiKey && !capped && drafts < MAX_DRAFTS_PER_RUN && Date.now() - started < RUN_BUDGET_MS - 15_000) {
    oldDrafts = await draftOldThreads(apiKey, model, async () => (facts ??= await salesContext()), MAX_DRAFTS_PER_RUN - drafts).catch(() => 0);
  }
  await db.from("ig_sales_settings").update({ last_polled_at: new Date().toISOString(), last_poll_error: null }).eq("id", true);
  const auto = settings.mode === "auto" ? await autoSendDrafts(settings, ig) : { sent: 0, stopped: false };
  return { ok: true, conversations: conversations.length, read, drafts, capped, errors, autoSent: auto.sent, autoStopped: auto.stopped, oldDrafts };
}

/**
 * «محادثات قديمة»: writes ONE reply (kind 'old', at most once per conversation, ever) for conversations the assistant
 * handles whose last word is the customer's and whose 24 h window is closed (newest first, back to 60 days).
 * Instagram no longer lets the app answer them: the draft is there for Raed to copy and send by hand from the
 * Instagram app; the app never sends it. Uses the same caps as every other draft.
 */
export async function draftOldThreads(apiKey: string, model: IgSalesModel, loadFacts: () => string | Promise<string>, max: number, now = Date.now()): Promise<number> {
  const db = createAdminClient();
  const { data: threads } = await db.from("ig_sales_threads").select("id, status, messages, signup_code, merchant_id, last_customer_message_at, old_reply_at")
    .eq("status", "bot").is("old_reply_at", null)
    .lt("last_customer_message_at", new Date(now - WINDOW_MS).toISOString()).gte("last_customer_message_at", new Date(now - OLD_REPLY_MAX_AGE_MS).toISOString())
    .order("last_customer_message_at", { ascending: false }).limit(40);
  let written = 0;
  for (const t of threads ?? []) {
    if (written >= max) break;
    const messages = (Array.isArray(t.messages) ? t.messages : []) as unknown as IgMessage[];
    if (!needsOldReply({ status: t.status, lastCustomerMessageAt: t.last_customer_message_at, oldReplyAt: t.old_reply_at }, messages, now)) continue;
    // claimed first: one model call per conversation, even with two pollers at once
    const { data: claimed } = await db.from("ig_sales_threads").update({ old_reply_at: new Date().toISOString() }).eq("id", t.id).is("old_reply_at", null).select("id").maybeSingle();
    if (!claimed) continue;
    const { data: callId } = await db.rpc("ig_sales_take_call", { p_thread: t.id, p_model: model });
    if (!callId) {
      // a cap is reached: nothing was asked, the conversation waits for a later run
      await db.from("ig_sales_threads").update({ old_reply_at: null }).eq("id", t.id);
      break;
    }
    try {
      const r = await writeDraft(apiKey, model, await loadFacts(), messages, { signupUrl: t.signup_code ? signupUrl(SITE_URL, t.signup_code) : null, registered: !!t.merchant_id, reopening: true });
      await db.from("ig_sales_calls").update({ input_tokens: r.inputTokens, output_tokens: r.outputTokens, ok: !r.refused }).eq("id", callId);
      const answered = unansweredCustomerMessages(messages);
      if (r.out.reply) {
        const { error } = await db.from("ig_sales_drafts").insert({
          thread_id: t.id, kind: "old", answers_message_ids: answered.map((m) => m.id), answers_text: answered.map((m) => m.text).join("\n").slice(0, 4000),
          draft_text: r.out.reply.slice(0, 2000), handoff: false, handoff_reason: r.out.reason?.slice(0, 300) || null, model, input_tokens: r.inputTokens, output_tokens: r.outputTokens,
        });
        if (!error) written++;
      }
    } catch (e) {
      await db.from("ig_sales_calls").update({ ok: false }).eq("id", callId);
      await db.from("system_logs").insert({ level: "error", source: "ig-sales", message: "old reply failed", context: { thread_id: t.id, error: e instanceof Anthropic.APIError ? `anthropic_${e.status}` : "error" } });
    }
  }
  return written;
}

/**
 * Mode 'auto': sends the pending drafts that autoSendDecision allows. Each draft is claimed before the send (no double
 * send) and tried once (never retried by the cron). If Instagram refuses a message (limit, block, permission, token),
 * the automatic mode switches itself back to 'draft' and the reason is shown on the admin page.
 */
export async function autoSendDrafts(settings: Settings, ig: IgCreds, now = Date.now()): Promise<{ sent: number; stopped: boolean }> {
  const db = createAdminClient();
  const cutoff = autoCutoff(settings.auto_since, now);
  if (cutoff === null) return { sent: 0, stopped: false };
  const hourAgo = new Date(now - 3_600_000).toISOString();
  const [{ data: drafts }, { count: sentHour }, { count: sentDay }] = await Promise.all([
    db.from("ig_sales_drafts").select("id, thread_id, draft_text, handoff, answers_message_ids, created_at")
      .eq("status", "pending").eq("kind", "reply").is("auto_attempted_at", null).gte("created_at", new Date(cutoff).toISOString()).order("created_at").limit(20),
    db.from("ig_sales_drafts").select("id", { count: "exact", head: true }).eq("auto_sent", true).gte("sent_at", hourAgo),
    db.from("ig_sales_drafts").select("id", { count: "exact", head: true }).eq("auto_sent", true).gte("sent_at", tunisDayStart(new Date(now))),
  ]);
  let sent = 0, usedHour = sentHour ?? 0, usedDay = sentDay ?? 0;
  for (const d of drafts ?? []) {
    if (sent >= AUTO_MAX_PER_RUN) break;
    const { data: thread } = await db.from("ig_sales_threads").select("id, status, customer_igsid, last_customer_message_at, messages").eq("id", d.thread_id).maybeSingle();
    if (!thread) continue;
    const { data: lastAuto } = await db.from("ig_sales_drafts").select("sent_at, handoff").eq("thread_id", thread.id).eq("auto_sent", true).order("sent_at", { ascending: false }).limit(10);
    const messages = (Array.isArray(thread.messages) ? thread.messages : []) as unknown as IgMessage[];
    const decision = autoSendDecision(
      { id: d.id, createdAt: d.created_at, handoff: d.handoff, answersMessageIds: d.answers_message_ids },
      { status: thread.status, messages, lastCustomerMessageAt: thread.last_customer_message_at, lastAutoSentAt: lastAuto?.[0]?.sent_at ?? null, handoffLineSentAt: lastAuto?.find((x) => x.handoff)?.sent_at ?? null },
      { autoSince: settings.auto_since, hourlyCap: settings.hourly_cap, dailyCap: settings.daily_cap, sentHour: usedHour, sentDay: usedDay }, now);
    if (!decision.send) {
      if (decision.reason === "hourly_cap" || decision.reason === "daily_cap") break;
      continue;
    }
    const body = d.draft_text.trim().slice(0, 1000);
    const at = new Date().toISOString();
    // claim: whoever flips the draft out of 'pending' first sends it, nobody else can
    const { data: claimed } = await db.from("ig_sales_drafts").update({ status: "sent", sent_text: body, sent_at: at, auto_sent: true, auto_attempted_at: at, error: null })
      .eq("id", d.id).eq("status", "pending").is("auto_attempted_at", null).select("id").maybeSingle();
    if (!claimed) continue;
    try {
      const mid = await sendIgText(ig, thread.customer_igsid, body);
      await db.from("ig_sales_drafts").update({ sent_message_id: mid }).eq("id", d.id);
      await db.from("ig_sales_threads").update({ messages: [...messages, { id: mid ?? `local-${d.id}`, text: body, fromId: ig.igUserId, fromUs: true, at }], last_message_id: mid, last_message_at: at }).eq("id", thread.id);
      await db.from("audit_logs").insert({ merchant_id: null, actor_id: null, actor_type: "system", action: "ig_sales.auto_sent", entity_type: "ig_sales_draft", entity_id: d.id, details: { handoff: d.handoff } });
      sent++; usedHour++; usedDay++;
    } catch (e) {
      const refused = e instanceof IgGraphError;
      const reason = refused ? e.detail : "send_failed";
      // back to pending for a person to look at; auto_attempted_at stays, so the cron never tries this draft again
      await db.from("ig_sales_drafts").update({ status: "pending", sent_text: null, sent_at: null, auto_sent: false, error: reason }).eq("id", d.id);
      await db.from("system_logs").insert({ level: "error", source: "ig-sales", message: "auto send failed", context: { draft_id: d.id, thread_id: thread.id, error: refused ? `graph_${e.code ?? e.status ?? "error"}` : "network", code: refused ? e.code ?? null : null, subcode: refused ? e.subcode ?? null : null } });
      if (refused) {
        await db.from("ig_sales_settings").update({ mode: "draft", last_poll_error: `auto mode stopped: ${reason}`.slice(0, 500) }).eq("id", true);
        return { sent, stopped: true };
      }
    }
  }
  return { sent, stopped: false };
}

/** Sends one text to a customer on VAYRO's Instagram. Only called by the admin's «إرسال» button. */
export async function sendIgText(creds: IgCreds, recipientId: string, text: string) {
  const r = await igGraph<{ message_id?: string }>(creds, `${creds.igUserId}/messages`, { method: "POST", body: { recipient: { id: recipientId }, message: { text: text.slice(0, 1000) } } });
  return r.message_id ?? null;
}

/**
 * One more try to send a pending draft, asked for by a person (a database request read by the cron).
 * Same checks as the «إرسال» button: still pending, 24 h window open, claimed before sending. Returns a line for the report.
 */
export async function retryDraft(draftId: string): Promise<string> {
  const db = createAdminClient();
  const { data: d } = await db.from("ig_sales_drafts").select("id, status, draft_text, thread:ig_sales_threads!inner(id, customer_igsid, customer_username, last_customer_message_at, messages)").eq("id", draftId).maybeSingle();
  if (!d) return `retry ${draftId}: not found`;
  const who = `retry ${draftId} (@${d.thread.customer_username ?? "?"})`;
  if (d.status !== "pending") return `${who}: not pending (${d.status})`;
  if (windowRemainingMs(d.thread.last_customer_message_at) <= 0) return `${who}: 24 h window closed`;
  const ig = await igCreds();
  if (!ig) return `${who}: Instagram VAYRO is not configured`;
  const body = d.draft_text.trim().slice(0, 1000);
  const at = new Date().toISOString();
  const { data: claimed } = await db.from("ig_sales_drafts").update({ status: "sent", sent_text: body, sent_at: at, error: null }).eq("id", d.id).eq("status", "pending").select("id").maybeSingle();
  if (!claimed) return `${who}: already handled`;
  try {
    const mid = await sendIgText(ig, d.thread.customer_igsid, body);
    const messages = Array.isArray(d.thread.messages) ? d.thread.messages : [];
    await db.from("ig_sales_drafts").update({ sent_message_id: mid }).eq("id", d.id);
    await db.from("ig_sales_threads").update({ messages: [...messages, { id: mid ?? `local-${d.id}`, text: body, fromId: ig.igUserId, fromUs: true, at }], last_message_id: mid, last_message_at: at }).eq("id", d.thread.id);
    await db.from("audit_logs").insert({ merchant_id: null, actor_id: null, actor_type: "system", action: "ig_sales.retry_sent", entity_type: "ig_sales_draft", entity_id: d.id, details: {} });
    return `${who}: SENT${mid ? "" : " (no message id)"}`;
  } catch (e) {
    const reason = e instanceof IgGraphError ? e.detail : "send_failed";
    await db.from("ig_sales_drafts").update({ status: "pending", sent_text: null, sent_at: null, error: reason }).eq("id", d.id);
    return `${who}: FAILED ${reason}`;
  }
}
