// Assistant poller: while VAYRO's Meta app is in development mode, Meta sends webhooks only for people who have a role on
// the app, so real customers' messages never reach /api/meta/webhook. The poller reads each connected page's
// Conversations API instead. Pure helpers (no network, no database): Graph payload parsing, what to do with each
// message, the reading cursor, when to answer, back-off, the page's app subscription and the diagnosis report.

import type { InboundEvent } from "@/lib/meta/webhook";

export const WINDOW_MS = 24 * 3600 * 1000;
/** Newest messages read per conversation. */
export const HISTORY_LIMIT = 20;
export const CONVERSATION_FIELDS = "id,updated_time,participants";
export const MESSAGE_FIELDS = `messages.limit(${HISTORY_LIMIT}){id,message,from,created_time}`;
/** Text stored for a message without text (photo, voice, sticker, story reply…). */
export const ATTACHMENT_TEXT = "[attachment]";
/** A page message this soon after the customer's message is an automatic reply of Meta's inbox (instant reply, away message), never a person. */
export const AUTOMATION_GAP_MS = 5_000;
/** An unknown page message younger than this may be our own reply being saved right now, or a person answering in Meta's inbox: looked at again next run. */
export const ECHO_SETTLE_MS = 60_000;
/** Our stored reply and the same text read back from Meta are at most this far apart. */
export const OWN_ECHO_TOLERANCE_MS = 10 * 60_000;
/** The same customer message stored by the webhook (milliseconds) and read by the poller (seconds). */
export const INBOUND_TOLERANCE_MS = 3_000;
/** The newest customer message must be this old before answering: a burst of messages settles, a webhook's own debounce acts first. */
export const REPLY_QUIET_MS = 4_000;
/** No reply is started when Meta's 24 h window closes in less than this. */
export const WINDOW_MARGIN_MS = 2 * 60_000;
/** The page's subscription to the app is checked again after this. */
export const SUBSCRIPTION_RECHECK_MS = 24 * 3600 * 1000;

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : null);
const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : Array.isArray(obj(v)?.data) ? (obj(v)!.data as unknown[]) : []);
const iso = (v: unknown) => {
  const s = str(v);
  const t = s ? Date.parse(s) : NaN;
  return Number.isNaN(t) ? null : new Date(t).toISOString();
};

// ---- Graph payloads ----

export type PolledConversation = { id: string; updatedTime: string | null; customerId: string | null };
/** One message, oldest first after parsing. `fromUs` = sent by the page / the Instagram account. */
export type PolledMessage = { id: string; text: string; fromId: string; fromUs: boolean; at: string };

/** Is this participant / sender the page or the Instagram account itself (by id, or by the account's username)? */
const isUs = (p: Raw | null, ourIds: string[], ourUsername?: string | null) =>
  !!p && (ourIds.includes(str(p.id) ?? "") || (!!ourUsername && str(p.username)?.toLowerCase() === ourUsername.toLowerCase()));

/** `GET /{page-id}/conversations?platform=messenger|instagram&fields=id,updated_time,participants` → conversations (+ the next page's cursor). */
export function parseConversationList(payload: unknown, ourIds: string[], ourUsername?: string | null): { conversations: PolledConversation[]; after: string | null } {
  const conversations: PolledConversation[] = [];
  for (const item of list(payload)) {
    const c = obj(item);
    const id = str(c?.id);
    if (!c || !id) continue;
    const other = list(c.participants).map(obj).find((p) => !!p && !!str(p.id) && !isUs(p, ourIds, ourUsername));
    conversations.push({ id, updatedTime: iso(c.updated_time), customerId: other ? str(other.id) : null });
  }
  const paging = obj(obj(payload)?.paging);
  return { conversations, after: paging?.next ? str(obj(paging.cursors)?.after) : null };
}

/** `GET /{conversation-id}?fields=messages{id,message,from,created_time}` → messages, OLDEST FIRST (Meta returns the newest first). */
export function parseThreadMessages(payload: unknown, ourIds: string[], ourUsername?: string | null): PolledMessage[] {
  const root = obj(payload);
  const items = root && "messages" in root ? list(root.messages) : list(payload);
  const out: PolledMessage[] = [];
  for (const item of items) {
    const m = obj(item);
    const id = str(m?.id);
    const from = obj(m?.from);
    const fromId = str(from?.id);
    const at = iso(m?.created_time);
    if (!m || !id || !fromId || !at) continue;
    const text = (str(m.message) ?? "").trim();
    out.push({ id, text: (text || ATTACHMENT_TEXT).slice(0, 4000), fromId, fromUs: isUs(from, ourIds, ourUsername), at });
  }
  // newest first → oldest first, then a stable sort by time (messages of the same second keep Meta's order)
  return out.reverse().sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** A polled message in exactly the shape the webhook gives storeInbound. Page messages are echoes without an app id (like a reply typed in Meta's inbox). */
export function toInboundEvent(ch: { platform: "facebook" | "instagram"; external_id: string }, customerId: string, m: PolledMessage): InboundEvent {
  return { platform: ch.platform, accountId: ch.external_id, userId: customerId, mid: m.id, text: m.text.slice(0, 4000), echo: m.fromUs, at: new Date(m.at) };
}

// ---- what is new ----

/** Messages at or before this instant are never processed: when polling started for the channel, and when the poller was last switched on. */
export function pollCutoff(pollSince: string | null | undefined, enabledSince: string | null | undefined): number {
  const ts = [pollSince, enabledSince].map((v) => (v ? Date.parse(v) : NaN)).filter((t) => !Number.isNaN(t));
  return ts.length ? Math.max(...ts) : Number.POSITIVE_INFINITY;
}

/** Conversations updated after `sinceMs`, oldest change first (so nobody waits forever behind newer ones). */
export function changedSince(convs: PolledConversation[], sinceMs: number): (PolledConversation & { updatedTime: string })[] {
  return convs
    .filter((c): c is PolledConversation & { updatedTime: string } => !!c.updatedTime && Date.parse(c.updatedTime) > sinceMs)
    .sort((a, b) => Date.parse(a.updatedTime) - Date.parse(b.updatedTime));
}

/** Another page of the conversation list is needed while the oldest one listed is still newer than what we have read. */
export function needsNextPage(page: PolledConversation[], after: string | null, sinceMs: number): boolean {
  const oldest = page[page.length - 1];
  return !!after && !!oldest?.updatedTime && Date.parse(oldest.updatedTime) > sinceMs;
}

export type Outcome = { updatedTime: string; done: boolean };
/**
 * The new reading cursor: the newest update time such that every changed conversation up to it was fully handled.
 * `outcomes` oldest first; one not done (deferred, failed, out of budget) holds the cursor before it, so it is read again.
 */
export function nextCursor(outcomes: Outcome[], current: string | null): string | null {
  const open = outcomes.find((o) => !o.done);
  const limit = open ? Date.parse(open.updatedTime) : Number.POSITIVE_INFINITY;
  let best = current ? Date.parse(current) : Number.NEGATIVE_INFINITY;
  for (const o of outcomes) {
    if (!o.done) break;
    const t = Date.parse(o.updatedTime);
    if (t < limit && t > best) best = t;
  }
  return Number.isFinite(best) ? new Date(best).toISOString() : current;
}

// ---- each message: store, skip or wait ----

export type StoredMessage = { external_id: string | null; direction: string; author: string; body: string; created_at: string };
/**
 * old: before the cutoff (never processed) · known: already stored (by its id, or the same message stored by the webhook) ·
 * inbound: a new customer message → stored · own_echo: our own reply read back · automation: Meta's automatic reply →
 * skipped (the assistant still answers) · defer: an unknown page message too recent to judge → next run ·
 * staff: a person of the business answered in Meta's inbox → stored, the assistant steps back (like the webhook's echo).
 */
export type MessageAction = "old" | "known" | "inbound" | "own_echo" | "automation" | "defer" | "staff";

const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
const isPlaceholder = (s: string) => /^\[[^\]]*\]$/.test(s);
function sameText(a: string, b: string) {
  const x = norm(a), y = norm(b);
  if (!x || !y) return false;
  if (x === y || (isPlaceholder(x) && isPlaceholder(y))) return true;
  // a long reply is cut when sent (1900 characters) but stored longer
  return Math.min(x.length, y.length) >= 200 && (x.startsWith(y) || y.startsWith(x));
}

/** The dedupe decision for one conversation's messages (oldest first). A webhook delivery and a poll never store a message twice. */
export function planMessages(messages: PolledMessage[], o: { cutoffMs: number; nowMs: number; stored: StoredMessage[] }): { msg: PolledMessage; action: MessageAction }[] {
  const knownIds = new Set(o.stored.map((s) => s.external_id).filter((x): x is string => !!x));
  const readIds = new Set(messages.map((m) => m.id));
  // stored rows not matched by id can match one message each by direction, text and time
  const used = new Set<number>();
  const matchStored = (m: PolledMessage, t: number) => {
    const i = o.stored.findIndex((s, k) => !used.has(k) && !(s.external_id && readIds.has(s.external_id))
      && (m.fromUs ? s.direction === "out" && s.author !== "system" : s.direction === "in")
      && Math.abs(Date.parse(s.created_at) - t) <= (m.fromUs ? OWN_ECHO_TOLERANCE_MS : INBOUND_TOLERANCE_MS)
      && sameText(s.body, m.text));
    if (i >= 0) used.add(i);
    return i >= 0;
  };
  const out: { msg: PolledMessage; action: MessageAction }[] = [];
  let lastCustomerAt: number | null = null;
  for (const m of messages) {
    const t = Date.parse(m.at);
    let action: MessageAction;
    if (knownIds.has(m.id)) action = "known";
    else if (t <= o.cutoffMs) action = "old";
    else if (!m.fromUs) action = matchStored(m, t) ? "known" : "inbound";
    else if (matchStored(m, t)) action = "own_echo";
    else if (lastCustomerAt !== null && t >= lastCustomerAt && t - lastCustomerAt <= AUTOMATION_GAP_MS) action = "automation";
    else if (o.nowMs - t < ECHO_SETTLE_MS) action = "defer";
    else action = "staff";
    out.push({ msg: m, action });
    if (!m.fromUs) lastCustomerAt = t;
  }
  return out;
}

// ---- answering ----

export type ConversationState = { status: string; last_inbound_at: string | null; answered_inbound_at: string | null };
/**
 * Should the assistant answer this stored conversation now? The assistant handles it, the newest customer message is
 * after the cutoff (never the old backlog), inside Meta's 24 h window, settled for a few seconds, and nobody took a turn
 * for it yet (respondToConversation claims it before calling Claude, so a webhook and a poll never answer it twice).
 */
export function needsReply(c: ConversationState, cutoffMs: number, nowMs: number): boolean {
  if (c.status !== "bot" || !c.last_inbound_at) return false;
  const t = Date.parse(c.last_inbound_at);
  if (Number.isNaN(t) || t <= cutoffMs) return false;
  if (nowMs - t >= WINDOW_MS - WINDOW_MARGIN_MS || nowMs - t < REPLY_QUIET_MS) return false;
  return !c.answered_inbound_at || Date.parse(c.answered_inbound_at) < t;
}

// ---- channel state, errors and back-off ----

export function channelPollState(ch: { poll_since: string | null; poll_backoff_until: string | null }, nowMs: number): "backoff" | "init" | "poll" {
  if (ch.poll_backoff_until && Date.parse(ch.poll_backoff_until) > nowMs) return "backoff";
  return ch.poll_since ? "poll" : "init";
}

export type GraphFailure = { code?: number | null; subcode?: number | null; status?: number | null; message?: string | null } | null;
export type FailureKind = "rate_limit" | "blocked" | "permission" | "token" | "transient" | "other";

/** Meta's error codes: 4/17/32/613/341/80xxx limits, 368 policy block, 10/2xx permission, 190/102 token; no answer or 5xx = transient. */
export function failureKind(f: GraphFailure): FailureKind {
  const code = f?.code ?? null;
  if (!f) return "transient"; // network error or timeout
  if (code === 190 || code === 102) return "token";
  if (code === 4 || code === 17 || code === 32 || code === 613 || code === 341 || (code !== null && code >= 80000 && code < 80100)) return "rate_limit";
  if (code === 368) return "blocked";
  if (code === 10 || (code !== null && code >= 200 && code < 300)) return "permission";
  if (code === 1 || code === 2 || !f.status || f.status >= 500) return "transient";
  return "other";
}

export const BACKOFF: Record<FailureKind, { baseMs: number; maxMs: number }> = {
  transient: { baseMs: 2 * 60_000, maxMs: 30 * 60_000 },
  rate_limit: { baseMs: 15 * 60_000, maxMs: 4 * 3600_000 },
  other: { baseMs: 30 * 60_000, maxMs: 6 * 3600_000 },
  permission: { baseMs: 3600_000, maxMs: 12 * 3600_000 },
  blocked: { baseMs: 3600_000, maxMs: 24 * 3600_000 },
  token: { baseMs: 6 * 3600_000, maxMs: 24 * 3600_000 },
};

/** How long the poller leaves a channel alone after its n-th failure in a row (doubling, capped). */
export function backoffMs(kind: FailureKind, failures: number): number {
  const b = BACKOFF[kind];
  return Math.min(b.maxMs, b.baseMs * 2 ** (Math.min(Math.max(failures, 1), 20) - 1));
}

/** A failure while reading stops the whole channel (with a back-off), except an error about one conversation only. */
export const readStopsChannel = (kind: FailureKind) => kind !== "other";
/**
 * A refused reply stops the channel for Meta's limits, a policy block, a dead token or a refused permission (e.g. an app
 * not yet approved may not message people without a role on it): no more Claude calls for replies Meta refuses.
 * A recipient who is unavailable (other codes) or no answer from Meta concerns one reply only.
 */
export const sendStopsChannel = (kind: FailureKind) => kind === "rate_limit" || kind === "blocked" || kind === "token" || kind === "permission";

export function describeFailure(f: GraphFailure): string {
  if (!f) return "no answer from Meta (network error or timeout)";
  return `${(f.message ?? "error").slice(0, 300)} [code ${f.code ?? "?"}, subcode ${f.subcode ?? "none"}, http ${f.status ?? "?"}]`;
}

// ---- the page's subscription to the app ----

export function subscriptionCheckDue(checkedAt: string | null | undefined, nowMs: number): boolean {
  const t = checkedAt ? Date.parse(checkedAt) : NaN;
  return Number.isNaN(t) || nowMs - t >= SUBSCRIPTION_RECHECK_MS;
}

export type SubscribedApps = { ours: boolean; messages: boolean; fields: string[]; apps: { id: string | null; name: string | null; fields: string[] }[] };
/** `GET /{page-id}/subscribed_apps` → is our app subscribed with the `messages` field (Meta delivers and allows replies only then). */
export function parseSubscribedApps(payload: unknown, appId: string): SubscribedApps {
  const apps = list(payload).map(obj).filter((a): a is Raw => !!a)
    .map((a) => ({ id: str(a.id), name: str(a.name), fields: list(a.subscribed_fields).map(str).filter((f): f is string => !!f) }));
  const ours = apps.find((a) => a.id === appId);
  return { ours: !!ours, messages: !!ours?.fields.includes("messages"), fields: ours?.fields ?? [], apps };
}

// ---- diagnosis ----

/** Permissions the assistant needs to read and answer messages, per channel. */
export const MESSAGING_SCOPES = {
  facebook: ["pages_show_list", "pages_manage_metadata", "pages_messaging"],
  instagram: ["pages_show_list", "pages_manage_metadata", "instagram_basic", "instagram_manage_messages"],
} as const;
/** Permissions comments would need (not requested by the connect flow today). */
export const COMMENT_SCOPES = {
  instagram: ["instagram_basic", "instagram_manage_comments"],
  facebook_read: ["pages_read_engagement", "pages_read_user_content"],
  facebook_reply: ["pages_manage_engagement"],
} as const;

type Granular = { scope?: unknown; target_ids?: unknown };
/** What a token's scopes (debug_token) allow for one channel: messaging, and whether comments could be supported. */
export function scopeReport(platform: "facebook" | "instagram", scopes: string[], granular: Granular[], accountIds: string[]) {
  const missing = (need: readonly string[]) => need.filter((s) => !scopes.includes(s));
  const covers = (s: string) => {
    if (!scopes.includes(s)) return "not granted";
    const g = granular.find((x) => x.scope === s);
    const targets = Array.isArray(g?.target_ids) ? (g.target_ids as unknown[]).map(String) : [];
    if (!targets.length) return "granted";
    return targets.some((id) => accountIds.includes(id)) ? "granted for this account" : "granted for OTHER accounts only";
  };
  const need = MESSAGING_SCOPES[platform];
  const check = (needed: readonly string[]) => ({ needed: [...needed], missing: missing(needed), ok: missing(needed).length === 0 });
  const all = [...new Set([...need, ...COMMENT_SCOPES.instagram, ...COMMENT_SCOPES.facebook_read, ...COMMENT_SCOPES.facebook_reply])];
  return {
    messaging: check(need),
    comments: { instagram_read_and_reply: check(COMMENT_SCOPES.instagram), facebook_read: check(COMMENT_SCOPES.facebook_read), facebook_reply: check(COMMENT_SCOPES.facebook_reply) },
    per_scope: Object.fromEntries(all.map((s) => [s, covers(s)])),
  };
}

export function diagnosisPending(s: { diagnose_requested_at: string | null; last_diagnosis_at: string | null } | null | undefined): boolean {
  const asked = s?.diagnose_requested_at ? Date.parse(s.diagnose_requested_at) : NaN;
  if (Number.isNaN(asked)) return false;
  const last = s?.last_diagnosis_at ? Date.parse(s.last_diagnosis_at) : NaN;
  return Number.isNaN(last) || last < asked;
}

const SECRET_KEYS = /^(access_token|token|input_token|app_secret|appsecret|client_secret|appsecret_proof)$/i;

/** Blanks every known secret value in a text (whole reports, error messages). */
export function redact(text: string, secrets: (string | null | undefined)[]): string {
  return secrets.filter((s): s is string => !!s && s.length >= 6).reduce((acc, k) => acc.split(k).join("[hidden]"), text);
}

/** A Graph answer safe to show: token-like fields dropped, any known secret value blanked, sizes bounded. */
export function scrub(value: unknown, secrets: (string | null | undefined)[]): unknown {
  const walk = (v: unknown, depth: number): unknown => {
    if (depth > 8) return "[…]";
    if (typeof v === "string") return redact(v, secrets).slice(0, 600);
    if (Array.isArray(v)) return v.slice(0, 50).map((x) => walk(x, depth + 1));
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).filter(([k]) => !SECRET_KEYS.test(k)).map(([k, x]) => [k, walk(x, depth + 1)]));
    return v;
  };
  return walk(value, 0);
}

export type ReportStep = { step: string; ok: boolean; answer: unknown };
/** The steps as one block of plain text (readable by SQL). Every answer goes through scrub, the whole text through redact. */
export function formatReport(title: string, steps: ReportStep[], secrets: (string | null | undefined)[], at = new Date()): string {
  const body = steps.map((s) => {
    const a = scrub(s.answer, secrets);
    return `\n[${s.ok ? "OK" : "FAILED"}] ${s.step}\n${typeof a === "string" ? a : JSON.stringify(a, null, 2)}`;
  });
  return redact([`${title} · ${at.toISOString()}`, ...body].join("\n"), secrets);
}
