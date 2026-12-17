import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import { decryptSecret } from "@/lib/crypto/vault";
import { loadCredentials } from "@/lib/integrations";
import { GraphError, graph, metaCreds, subscribePage, type MetaCreds } from "@/lib/meta/graph";
import { channelTokenAad, respondToConversation, storeInbound } from "./respond";
import { merchantReadiness, usageMonth, type Readiness } from "./entitlement";
import {
  CONVERSATION_FIELDS, MESSAGE_FIELDS, WINDOW_MS, backoffMs, changedSince, channelPollState, describeFailure, diagnosisPending, failureKind,
  formatReport, needsNextPage, needsReply, nextCursor, parseConversationList, parseSubscribedApps, parseThreadMessages, planMessages, pollCutoff,
  readStopsChannel, redact, scopeReport, sendStopsChannel, subscriptionCheckDue, toInboundEvent,
  type GraphFailure, type Outcome, type PolledConversation, type PolledMessage, type ReportStep, type StoredMessage,
} from "./poll-core";

/** Reading Meta stops after this, leaving time for the replies (the route may run 60 s). */
const READ_BUDGET_MS = 25_000;
/** No reply (Claude + Meta) is started after this, so it ends before the route's 60 s. */
const REPLY_START_MS = 30_000;
/** Conversations read per run, all channels together, and per channel. */
const MAX_READS_PER_RUN = 12;
const MAX_READS_PER_CHANNEL = 6;
/** Pages of the conversation list (25 each) read per channel and run. */
const MAX_LIST_PAGES = 3;
/** Replies started per run (in parallel). */
const MAX_REPLIES_PER_RUN = 3;
/** A run that started longer ago than this is over (killed by the platform): the next one may start. */
const RUN_LOCK_MS = 90_000;
/** Stored messages loaded per conversation for the dedupe, before the cutoff. */
const STORED_LOOKBACK_MS = 3600_000;
const DIAGNOSIS_BUDGET_MS = 40_000;

type Db = ReturnType<typeof createAdminClient>;
type Platform = "facebook" | "instagram";
type ChannelRow = {
  id: string; merchant_id: string; platform: string; external_id: string; page_id: string; name: string; username: string | null; token_ciphertext: string | null;
  poll_since: string | null; poll_cursor: string | null; poll_error: string | null; poll_failures: number; poll_backoff_until: string | null;
  subscription_checked_at: string | null; subscribe_attempted_at: string | null;
};
type ChannelUpdate = {
  last_polled_at?: string; poll_since?: string | null; poll_cursor?: string | null; poll_error?: string | null; poll_error_at?: string | null;
  poll_failures?: number; poll_backoff_until?: string | null; subscription_status?: string; subscription_checked_at?: string; subscribe_attempted_at?: string;
};
type ChannelRun = {
  id: string; platform: string; name: string; merchant_id: string; readiness: Readiness["reason"];
  state: "not_ready" | "backoff" | "next_run" | "initialized" | "polled" | "error";
  read: number; stored: number; held: number; more?: boolean; error?: string; backoff_until?: string | null; subscription?: string;
};
type Replies = { tried: number; sent: number; failed: number; reasons: Record<string, number> };
export type AssistantPollResult = { ok: boolean; skipped?: string; channels?: number; initialized?: number; read?: number; stored?: number; errors?: number; replies?: Replies };

const failureOf = (e: unknown): GraphFailure =>
  e instanceof GraphError ? { code: e.code ?? null, subcode: e.subcode ?? null, status: e.status ?? null, message: e.message } : null;
/** The channel's last error was a refused reply (kept, and counted for the back-off, until a reply goes through). */
const REPLY_REFUSED = "reply refused";
const replyRefused = (error: string | null | undefined) => !!error && error.startsWith(REPLY_REFUSED);
const platformOf = (p: string): Platform => (p === "instagram" ? "instagram" : "facebook");
const graphPlatform = (p: string) => (p === "instagram" ? "instagram" : "messenger");

/** Channels the poller looks at: connected, with a page token. Least recently polled first. */
async function activeChannels(db: Db) {
  const { data } = await db.from("social_channels")
    .select("id, merchant_id, platform, external_id, page_id, name, username, token_ciphertext, poll_since, poll_cursor, poll_error, poll_failures, poll_backoff_until, subscription_checked_at, subscribe_attempted_at")
    .eq("status", "active").not("token_ciphertext", "is", null).order("last_polled_at", { ascending: true, nullsFirst: true });
  return (data ?? []) as ChannelRow[];
}

/** Assistant on, business active, subscription, paid add-on and monthly cap, per business (the rules of respondToConversation). */
async function readiness(db: Db, merchantIds: string[], now: number): Promise<Map<string, Readiness>> {
  if (!merchantIds.length) return new Map();
  const [{ data: settings }, { data: merchants }, { data: subs }, { data: usage }, plans] = await Promise.all([
    db.from("assistant_settings").select("merchant_id, enabled, monthly_reply_cap").in("merchant_id", merchantIds),
    db.from("merchants").select("id, status").in("id", merchantIds),
    db.from("subscriptions").select("merchant_id, status, trial_ends_at, current_period_end").in("merchant_id", merchantIds),
    db.from("assistant_usage").select("merchant_id, replies").in("merchant_id", merchantIds).eq("month", usageMonth(new Date(now))),
    Promise.all(merchantIds.map(async (id) => [id, !!(await db.rpc("assistant_active", { p_merchant_id: id })).data] as const)),
  ]);
  const plan = new Map(plans);
  return new Map(merchantIds.map((id) => {
    const s = settings?.find((x) => x.merchant_id === id);
    return [id, merchantReadiness({
      enabled: s?.enabled, merchantStatus: merchants?.find((x) => x.id === id)?.status, sub: subs?.find((x) => x.merchant_id === id),
      planOn: plan.get(id) ?? false, replies: usage?.find((x) => x.merchant_id === id)?.replies ?? 0, cap: s?.monthly_reply_cap ?? 0,
    }, now)];
  }));
}

/** Two runs never overlap: a run takes the settings row first (a run killed by the platform frees it after RUN_LOCK_MS). */
async function claimRun(db: Db, now: number) {
  const edge = new Date(now - RUN_LOCK_MS).toISOString();
  const { data } = await db.from("assistant_poll_settings").update({ run_started_at: new Date(now).toISOString() })
    .eq("id", true).or(`run_started_at.is.null,run_started_at.lt."${edge}"`).select("id").maybeSingle();
  return !!data;
}

/**
 * Meta lets the app receive this page's messages, and answer them inside the 24 h window, only while the page is
 * subscribed to the app with the `messages` field. Checked on the first poll of a channel and then daily; when missing,
 * the page is subscribed once (the fields of the connect flow) and Meta's answer is recorded on the channel.
 */
async function ensureSubscribed(creds: MetaCreds, ch: ChannelRow, token: string): Promise<{ status: string; attempted: boolean }> {
  let apps;
  try {
    apps = parseSubscribedApps(await graph(creds, `${ch.page_id}/subscribed_apps`, { token }), creds.appId);
  } catch (e) {
    const f = failureOf(e);
    const kind = failureKind(f);
    // limits, token, block, no answer: the channel stops; a refused check alone does not stop the reading
    if (kind !== "permission" && kind !== "other") throw e;
    return { status: `check failed: ${describeFailure(f)}`, attempted: false };
  }
  if (apps.messages) return { status: `subscribed (${apps.fields.join(", ")})`, attempted: false };
  const found = apps.ours ? `subscribed without messages (${apps.fields.join(", ") || "no field"})` : "not subscribed";
  if (ch.subscribe_attempted_at) return { status: `${found}; subscribing was already tried at ${ch.subscribe_attempted_at.slice(0, 16)}`, attempted: false };
  try {
    await subscribePage(creds, ch.page_id, token);
    return { status: `${found}: subscribed by the poller (messages, messaging_postbacks, message_echoes)`, attempted: true };
  } catch (e) {
    return { status: `${found}; subscribing failed: ${describeFailure(failureOf(e))}`, attempted: true };
  }
}

async function storedMessages(db: Db, channelId: string, customerId: string, cutoffMs: number): Promise<StoredMessage[]> {
  const { data: conv } = await db.from("conversations").select("id").eq("channel_id", channelId).eq("external_user_id", customerId).maybeSingle();
  if (!conv) return [];
  const { data } = await db.from("conversation_messages").select("external_id, direction, author, body, created_at").eq("conversation_id", conv.id)
    .gte("created_at", new Date(cutoffMs - STORED_LOOKBACK_MS).toISOString()).order("created_at", { ascending: false }).limit(100);
  return (data ?? []) as StoredMessage[];
}

/**
 * Reads one channel's changed conversations and stores their new messages through storeInbound, exactly as if the
 * webhook had delivered them. Only messages after the cutoff; a message already stored (by id) is never stored again.
 * A listing error throws (the whole channel stops); a reading error stops the channel or skips one conversation.
 */
async function readChannel(db: Db, creds: MetaCreds, ch: ChannelRow, token: string, cutoffMs: number, now: number, takeRead: () => boolean) {
  const ours = [ch.external_id, ch.page_id];
  const sinceMs = Math.max(cutoffMs, ch.poll_cursor ? Date.parse(ch.poll_cursor) : Number.NEGATIVE_INFINITY);
  const listed: PolledConversation[] = [];
  let after: string | null = null;
  for (let page = 0; page < MAX_LIST_PAGES; page++) {
    const r = await graph(creds, `${ch.page_id}/conversations`, { token, params: { platform: graphPlatform(ch.platform), fields: CONVERSATION_FIELDS, limit: "25", ...(after ? { after } : {}) } });
    const p = parseConversationList(r, ours, ch.username);
    listed.push(...p.conversations);
    if (!needsNextPage(p.conversations, p.after, sinceMs)) break;
    after = p.after;
  }

  const outcomes: Outcome[] = [];
  const out = { read: 0, stored: 0, held: [] as string[], skipped: 0, more: false, failure: undefined as unknown };
  for (const conv of changedSince(listed, sinceMs)) {
    if (!takeRead()) { outcomes.push({ updatedTime: conv.updatedTime, done: false }); out.more = true; break; }
    out.read++;
    let messages: PolledMessage[];
    try {
      messages = parseThreadMessages(await graph(creds, conv.id, { token, params: { fields: MESSAGE_FIELDS } }), ours, ch.username);
    } catch (e) {
      if (readStopsChannel(failureKind(failureOf(e)))) { out.failure = e; outcomes.push({ updatedTime: conv.updatedTime, done: false }); break; }
      out.skipped++; // this one conversation cannot be read (e.g. the person is gone): not retried
      outcomes.push({ updatedTime: conv.updatedTime, done: true });
      continue;
    }
    const customerId = conv.customerId ?? messages.find((m) => !m.fromUs)?.fromId ?? null;
    let done = true;
    if (customerId) {
      try {
        const plan = planMessages(messages, { cutoffMs, nowMs: now, stored: await storedMessages(db, ch.id, customerId, cutoffMs) });
        for (const step of plan) {
          if (step.action !== "inbound" && step.action !== "staff") continue;
          await storeInbound(toInboundEvent({ platform: platformOf(ch.platform), external_id: ch.external_id }, customerId, step.msg), creds);
          out.stored++;
        }
        // an unknown page message too recent to judge: no answer in this run, read again next run
        if (plan.some((s) => s.action === "defer")) { done = false; out.held.push(customerId); }
      } catch {
        done = false;
      }
    }
    outcomes.push({ updatedTime: conv.updatedTime, done });
  }
  return { ...out, cursor: nextCursor(outcomes, ch.poll_cursor) };
}

/**
 * One poller run (every 2 minutes while assistant_poll_settings.enabled):
 *  1. for each connected channel of a business whose assistant is on and paid: subscribe the page to the app if needed,
 *     read the conversations changed since the cursor and store their new messages (as the webhook does);
 *  2. answer the stored conversations waiting for a reply with respondToConversation, within the run's time budget.
 * A channel refused by Meta (limit, block, permission, token) is left alone for a while (back-off on the channel row).
 */
export async function pollAssistantChannels(now = Date.now()): Promise<AssistantPollResult> {
  const started = Date.now();
  const elapsed = () => Date.now() - started;
  const db = createAdminClient();
  const { data: settings } = await db.from("assistant_poll_settings").select("enabled, enabled_since").eq("id", true).maybeSingle();
  if (!settings?.enabled) return { ok: true, skipped: "disabled" };
  const creds = await metaCreds();
  if (!creds) return { ok: true, skipped: "meta_not_configured" };
  if (!(await claimRun(db, now))) return { ok: true, skipped: "busy" };

  const nowIso = new Date(now).toISOString();
  const runs: ChannelRun[] = [];
  const held = new Set<string>();
  const pages = new Map<string, { status: string; attempted: boolean }>();
  const replyCutoffs = new Map<string, number>();
  const replies: Replies = { tried: 0, sent: 0, failed: 0, reasons: {} };
  let reads = 0, initialized = 0, readTotal = 0, stored = 0, errors = 0, channelCount = 0;
  try {
    const channels = await activeChannels(db);
    const ready = await readiness(db, [...new Set(channels.map((c) => c.merchant_id))], now);
    channelCount = channels.length;

    for (const ch of channels) {
      const r = ready.get(ch.merchant_id) ?? { poll: false, reply: false, reason: "assistant_disabled" as const };
      const run: ChannelRun = { id: ch.id, platform: ch.platform, name: ch.name, merchant_id: ch.merchant_id, readiness: r.reason, state: "not_ready", read: 0, stored: 0, held: 0 };
      runs.push(run);
      if (!r.poll) {
        // assistant off or not paid: forget where polling stood, so switching it back on never answers what came meanwhile
        if (ch.poll_since) await db.from("social_channels").update({ poll_since: null, poll_cursor: null }).eq("id", ch.id);
        continue;
      }
      if (channelPollState(ch, now) === "backoff") {
        run.state = "backoff";
        run.backoff_until = ch.poll_backoff_until;
        continue;
      }
      if (elapsed() > READ_BUDGET_MS || reads >= MAX_READS_PER_RUN) {
        run.state = "next_run";
        if (r.reply && ch.poll_since) replyCutoffs.set(ch.id, pollCutoff(ch.poll_since, settings.enabled_since));
        continue;
      }

      let token: string;
      try {
        token = decryptSecret(ch.token_ciphertext!, channelTokenAad(ch.id));
      } catch {
        run.state = "error";
        run.error = "the stored page token cannot be read: the page must be reconnected";
        await db.from("social_channels").update({ last_polled_at: nowIso, poll_error: run.error, poll_error_at: nowIso }).eq("id", ch.id);
        continue;
      }
      const secrets = [token, creds.appSecret];
      const update: ChannelUpdate = { last_polled_at: nowIso };
      let failure: unknown;
      try {
        if (subscriptionCheckDue(ch.subscription_checked_at, now)) {
          const s = pages.get(ch.page_id) ?? (await ensureSubscribed(creds, ch, token));
          pages.set(ch.page_id, s);
          run.subscription = redact(s.status, secrets).slice(0, 300);
          update.subscription_status = run.subscription;
          update.subscription_checked_at = nowIso;
          if (s.attempted) update.subscribe_attempted_at = nowIso;
        }
        if (!ch.poll_since) {
          // first run for this channel: only messages from now on will ever be processed
          update.poll_since = nowIso;
          run.state = "initialized";
          initialized++;
        } else {
          const cutoffMs = pollCutoff(ch.poll_since, settings.enabled_since);
          let perChannel = 0;
          const takeRead = () => {
            if (elapsed() > READ_BUDGET_MS || reads >= MAX_READS_PER_RUN || perChannel >= MAX_READS_PER_CHANNEL) return false;
            reads++;
            perChannel++;
            return true;
          };
          const got = await readChannel(db, creds, ch, token, cutoffMs, now, takeRead);
          run.state = "polled";
          run.read = got.read;
          run.stored = got.stored;
          run.held = got.held.length;
          run.more = got.more;
          for (const u of got.held) held.add(`${ch.id}:${u}`);
          if (got.cursor !== ch.poll_cursor) update.poll_cursor = got.cursor;
          readTotal += got.read;
          stored += got.stored;
          failure = got.failure;
          if (r.reply && !failure) replyCutoffs.set(ch.id, cutoffMs);
        }
      } catch (e) {
        failure = e ?? new Error("error");
      }
      if (failure) {
        const f = failureOf(failure);
        const kind = failureKind(f);
        const failures = (ch.poll_failures ?? 0) + 1;
        run.state = "error";
        run.error = redact(`${kind}: ${describeFailure(f)}`, secrets).slice(0, 500);
        run.backoff_until = new Date(now + backoffMs(kind, failures)).toISOString();
        Object.assign(update, { poll_error: run.error, poll_error_at: nowIso, poll_failures: failures, poll_backoff_until: run.backoff_until });
        errors++;
        await log(db, "warn", "channel paused after a Meta error", { channel_id: ch.id, kind, code: f?.code ?? null, subcode: f?.subcode ?? null, until: run.backoff_until, failures });
      } else if (replyRefused(ch.poll_error)) {
        update.poll_backoff_until = null; // reading works; the refused replies stay counted until one goes through
      } else {
        Object.assign(update, { poll_error: null, poll_failures: 0, poll_backoff_until: null });
      }
      await db.from("social_channels").update(update).eq("id", ch.id);
    }

    const refused = new Set(channels.filter((c) => replyRefused(c.poll_error)).map((c) => c.id));
    if (elapsed() < REPLY_START_MS) await answerWaiting(db, runs, replyCutoffs, held, refused, replies);
  } finally {
    const summary = { at: nowIso, ms: elapsed(), initialized, read: readTotal, stored, errors, replies, channels: runs };
    await db.from("assistant_poll_settings").update({ run_started_at: null, last_run_at: new Date().toISOString(), last_run: summary as unknown as Json }).eq("id", true);
  }
  if (stored || replies.tried) {
    await log(db, "info", `${stored} message(s) stored, ${replies.sent} repl${replies.sent === 1 ? "y" : "ies"} sent`, { read: readTotal, replies });
  }
  return { ok: true, channels: channelCount, initialized, read: readTotal, stored, errors, replies };
}

/** Phase 2: the stored conversations waiting for an answer (oldest first), answered in parallel by respondToConversation. */
async function answerWaiting(db: Db, runs: ChannelRun[], cutoffs: Map<string, number>, held: Set<string>, refused: Set<string>, replies: Replies) {
  const finite = [...cutoffs.values()].filter(Number.isFinite);
  if (!finite.length) return;
  const lower = Math.max(Math.min(...finite), Date.now() - WINDOW_MS);
  const { data: rows } = await db.from("conversations").select("id, channel_id, external_user_id, status, last_inbound_at, answered_inbound_at")
    .in("channel_id", [...cutoffs.keys()]).eq("status", "bot").gt("last_inbound_at", new Date(lower).toISOString())
    .order("last_inbound_at", { ascending: true }).limit(25);
  const due = (rows ?? [])
    .filter((c) => needsReply(c, cutoffs.get(c.channel_id) ?? Number.POSITIVE_INFINITY, Date.now()) && !held.has(`${c.channel_id}:${c.external_user_id}`))
    .slice(0, MAX_REPLIES_PER_RUN);
  const settled = await Promise.allSettled(due.map((c) => respondToConversation(c.id)));
  for (const [i, s] of settled.entries()) {
    const conv = due[i]!;
    replies.tried++;
    if (s.status === "fulfilled") {
      if (s.value.ok && s.value.sent) {
        replies.sent++;
        if (refused.delete(conv.channel_id)) await db.from("social_channels").update({ poll_error: null, poll_failures: 0 }).eq("id", conv.channel_id);
      } else {
        const why = s.value.ok ? "no_reply" : s.value.reason;
        replies.reasons[why] = (replies.reasons[why] ?? 0) + 1;
      }
      continue;
    }
    replies.failed++;
    const f = failureOf(s.reason);
    const kind = failureKind(f);
    await log(db, "error", "assistant reply failed", { conversation_id: conv.id, error: f ? `graph_${f.code ?? f.status ?? "error"}` : "error", subcode: f?.subcode ?? null });
    const run = runs.find((x) => x.id === conv.channel_id);
    if (f && run && sendStopsChannel(kind)) {
      // Meta refuses this page's replies for a while: stop polling it too, instead of hammering
      const { data: ch } = await db.from("social_channels").select("poll_failures").eq("id", conv.channel_id).maybeSingle();
      const failures = (ch?.poll_failures ?? 0) + 1;
      run.error = `${REPLY_REFUSED}, ${kind}: ${describeFailure(f)}`.slice(0, 500);
      run.backoff_until = new Date(Date.now() + backoffMs(kind, failures)).toISOString();
      await db.from("social_channels").update({ poll_error: run.error, poll_error_at: new Date().toISOString(), poll_failures: failures, poll_backoff_until: run.backoff_until }).eq("id", conv.channel_id);
    }
  }
}

async function log(db: Db, level: "info" | "warn" | "error", message: string, context: Record<string, unknown>) {
  await db.from("system_logs").insert({ level, source: "assistant.poll", message, context: context as NonNullable<Json> }).then(() => undefined, () => undefined);
}

// ---- diagnosis, requested from the database ----

type Call = { ok: true; json: unknown } | { ok: false; failure: string };
async function call(p: Promise<unknown>): Promise<Call> {
  try {
    return { ok: true, json: await p };
  } catch (e) {
    return { ok: false, failure: describeFailure(failureOf(e)) };
  }
}
const unix = (v: unknown) => (typeof v === "number" ? (v === 0 ? "never" : new Date(v * 1000).toISOString()) : v ?? null);

/**
 * Read-only picture of every active channel (or one business's): the token as it describes itself (debug_token called
 * with the token: type, app, validity, scopes), what it allows (messages, comments), the page's subscription to the
 * app, the conversations Meta shows and the newest message's time, plus the poller's state. Never a token or a message text.
 */
export async function diagnoseAssistantChannels(merchantId?: string | null): Promise<string> {
  const started = Date.now();
  const db = createAdminClient();
  const creds = await metaCreds();
  const secrets: (string | null | undefined)[] = [creds?.appSecret, creds?.verifyToken];
  const steps: ReportStep[] = [];
  const [{ data: settings }, ai, { data: hooks }] = await Promise.all([
    db.from("assistant_poll_settings").select("enabled, enabled_since, last_run_at, last_run").eq("id", true).maybeSingle(),
    loadCredentials("anthropic", null).catch(() => null),
    db.from("system_logs").select("level, message, created_at").eq("source", "meta.webhook").order("created_at", { ascending: false }).limit(3),
  ]);
  steps.push({ step: "poller", ok: !!settings, answer: settings ?? "assistant_poll_settings row missing" });
  steps.push({ step: "VAYRO's Meta app (Integrations)", ok: !!creds, answer: creds ? { app_id: creds.appId, graph_version: creds.version, app_secret_saved: !!creds.appSecret } : "not configured" });
  steps.push({ step: "Claude key (Integrations)", ok: !!ai?.secrets.apiKey, answer: ai?.secrets.apiKey ? "saved" : "missing" });
  steps.push({ step: "last webhook deliveries (system_logs meta.webhook)", ok: !!hooks?.length, answer: hooks?.length ? hooks : "none" });
  if (!creds) return formatReport("assistant poll diagnosis", steps, secrets);

  let q = db.from("social_channels").select("*").eq("status", "active");
  if (merchantId) q = q.eq("merchant_id", merchantId);
  const channels = (await q.order("merchant_id")).data ?? [];
  if (!channels.length) {
    steps.push({ step: "channels", ok: false, answer: "no active channel" });
    return formatReport("assistant poll diagnosis", steps, secrets);
  }
  const ids = [...new Set(channels.map((c) => c.merchant_id))];
  const [ready, { data: names }] = await Promise.all([readiness(db, ids, Date.now()), db.from("merchants").select("id, name").in("id", ids)]);

  for (const ch of channels) {
    if (Date.now() - started > DIAGNOSIS_BUDGET_MS) {
      steps.push({ step: "time budget", ok: false, answer: "stopped before the remaining channels: set diagnose_merchant_id to one business and ask again" });
      break;
    }
    const title = `${ch.platform} «${ch.name}»${ch.username ? ` @${ch.username}` : ""} · ${names?.find((m) => m.id === ch.merchant_id)?.name ?? ch.merchant_id}`;
    const ours = [ch.external_id, ch.page_id];
    const r = ready.get(ch.merchant_id);
    const cutoff = pollCutoff(ch.poll_since, settings?.enabled_since);
    steps.push({ step: `${title}: channel and poller state`, ok: !!r?.poll, answer: {
      channel_id: ch.id, merchant_id: ch.merchant_id, external_id: ch.external_id, page_id: ch.page_id, assistant: r?.reason ?? "unknown",
      poll_since: ch.poll_since, poll_cursor: ch.poll_cursor, last_polled_at: ch.last_polled_at, poll_error: ch.poll_error, poll_error_at: ch.poll_error_at,
      poll_failures: ch.poll_failures, poll_backoff_until: ch.poll_backoff_until, subscription_status: ch.subscription_status,
      subscription_checked_at: ch.subscription_checked_at, subscribe_attempted_at: ch.subscribe_attempted_at,
    } });
    let token: string | null = null;
    try {
      token = ch.token_ciphertext ? decryptSecret(ch.token_ciphertext, channelTokenAad(ch.id)) : null;
    } catch {
      token = null;
    }
    if (!token) {
      steps.push({ step: `${title}: page token`, ok: false, answer: ch.token_ciphertext ? "the stored token cannot be decrypted" : "no token stored" });
      continue;
    }
    secrets.push(token);

    const dbg = await call(graph(creds, "debug_token", { token, params: { input_token: token } }));
    if (dbg.ok) {
      const d = ((dbg.json as { data?: Record<string, unknown> })?.data ?? {}) as Record<string, unknown>;
      const scopes = Array.isArray(d.scopes) ? d.scopes.map(String) : [];
      const granular = Array.isArray(d.granular_scopes) ? (d.granular_scopes as { scope?: unknown; target_ids?: unknown }[]) : [];
      steps.push({ step: `${title}: GET /debug_token (called with the token itself)`, ok: d.is_valid === true, answer: {
        type: d.type, app_id: d.app_id, app_matches_vayro_meta_app: String(d.app_id ?? "") === creds.appId, application: d.application, is_valid: d.is_valid,
        expires_at: unix(d.expires_at), data_access_expires_at: unix(d.data_access_expires_at), issued_at: unix(d.issued_at), profile_id: d.profile_id, user_id: d.user_id,
        scopes, granular_scopes: granular, error: d.error,
      } });
      const rep = scopeReport(platformOf(ch.platform), scopes, granular, ours);
      steps.push({ step: `${title}: what the token allows (messages; comments)`, ok: rep.messaging.ok, answer: rep });
    } else {
      steps.push({ step: `${title}: GET /debug_token (called with the token itself)`, ok: false, answer: dbg.failure });
    }

    const sub = await call(graph(creds, `${ch.page_id}/subscribed_apps`, { token }));
    const apps = sub.ok ? parseSubscribedApps(sub.json, creds.appId) : null;
    steps.push({ step: `${title}: GET /${ch.page_id}/subscribed_apps`, ok: !!apps?.messages, answer: sub.ok
      ? { vayro_app_subscribed_with_messages: apps!.messages, vayro_app_fields: apps!.fields, apps: apps!.apps }
      : sub.failure });

    const platform = graphPlatform(ch.platform);
    const list = await call(graph(creds, `${ch.page_id}/conversations`, { token, params: { platform, fields: "id,updated_time", limit: "25" } }));
    if (!list.ok) {
      steps.push({ step: `${title}: GET /${ch.page_id}/conversations?platform=${platform}`, ok: false, answer: list.failure });
      continue;
    }
    const p = parseConversationList(list.json, ours, ch.username);
    const newest = p.conversations[0];
    let newestMessage: unknown = null;
    if (newest) {
      const m = await call(graph(creds, newest.id, { token, params: { fields: "messages.limit(1){id,created_time,from}" } }));
      const msg = m.ok ? parseThreadMessages(m.json, ours, ch.username).at(-1) : null;
      newestMessage = m.ok ? (msg ? { at: msg.at, from: msg.fromUs ? "the page" : "a customer" } : "no message readable") : m.failure;
    }
    steps.push({ step: `${title}: GET /${ch.page_id}/conversations?platform=${platform}`, ok: p.conversations.length > 0, answer: {
      conversations_on_first_page: p.conversations.length, more_pages: !!p.after, newest_conversation_updated_at: newest?.updatedTime ?? null, newest_message: newestMessage,
      updated_after_poll_cutoff: Number.isFinite(cutoff) ? changedSince(p.conversations, cutoff).length : "polling not started for this channel",
    } });
  }
  return formatReport("assistant poll diagnosis", steps, secrets);
}

/**
 * Requests written in the database, honoured by the 2-minute cron instead of a poll: diagnose_requested_at newer than the
 * last report → diagnosis (of diagnose_merchant_id only, when set) into last_diagnosis. Taken before it runs, so it runs once.
 */
export async function runAssistantPollRequests(): Promise<boolean> {
  const db = createAdminClient();
  const { data: s } = await db.from("assistant_poll_settings").select("diagnose_requested_at, diagnose_merchant_id, last_diagnosis_at").eq("id", true).maybeSingle();
  if (!s || !diagnosisPending(s)) return false;
  const { data: took } = await db.from("assistant_poll_settings").update({ last_diagnosis_at: new Date().toISOString() }).eq("id", true)
    .or(`last_diagnosis_at.is.null,last_diagnosis_at.lt."${s.diagnose_requested_at}"`).select("id").maybeSingle();
  if (!took) return false;
  let report: string;
  try {
    report = await diagnoseAssistantChannels(s.diagnose_merchant_id);
  } catch (e) {
    report = `assistant poll diagnosis · ${new Date().toISOString()}\nFAILED: ${e instanceof GraphError ? describeFailure(failureOf(e)) : "internal error"}`;
  }
  await db.from("assistant_poll_settings").update({ last_diagnosis: report.slice(0, 60_000), last_diagnosis_at: new Date().toISOString() }).eq("id", true);
  return true;
}
