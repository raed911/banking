// مساعد المبيعات — pure helpers (no I/O): Instagram payload parsing, who spoke last, the 24 h window and the caps.

/** VAYRO's own Instagram account (vayrocard.company). */
export const VAYRO_IG_USER_ID = "17841413759076643";
/** Graph API version checked against the «Vayro studio» app token. */
export const IG_GRAPH_VERSION = "v21.0";
export const WINDOW_MS = 24 * 3600 * 1000;
/** Messages given to Claude / kept per thread. */
export const HISTORY_LIMIT = 20;

export const IG_SALES_MODELS = ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"] as const;
export type IgSalesModel = (typeof IG_SALES_MODELS)[number];
export const THREAD_STATUSES = ["bot", "needs_raed", "raed_handles"] as const;
export type ThreadStatus = (typeof THREAD_STATUSES)[number];

export type IgConversation = { id: string; updatedTime: string | null; customer: { id: string; username: string | null } | null };
/** One message, oldest first after parsing. `fromUs` = sent by VAYRO's account. */
export type IgMessage = { id: string; text: string; fromId: string; fromUs: boolean; at: string; attachments?: IgAttachment[] };
/** `url` is Instagram's short-lived media address: used right away to copy the picture, never stored. */
export type IgAttachment = { type: "image" | "other"; url?: string };
/** A picture a prospect sent, copied to storage (brand-assets bucket). */
export type ThreadMedia = { message_id: string; index: number; path: string; at: string };
export const IMAGE_PLACEHOLDER = "[image envoyée / image sent]";
export const ATTACHMENT_PLACEHOLDER = "[pièce jointe / attachment]";
/** Pictures kept per conversation, and copied per poller run. */
export const MEDIA_PER_THREAD = 12;
export const MEDIA_PER_RUN = 3;

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : null);
const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : Array.isArray(obj(v)?.data) ? (obj(v)!.data as unknown[]) : []);

/** `GET /{ig-id}/conversations?platform=instagram&fields=updated_time,participants` → conversations. */
export function parseConversations(payload: unknown, ourId = VAYRO_IG_USER_ID): IgConversation[] {
  const out: IgConversation[] = [];
  for (const item of list(payload)) {
    const c = obj(item);
    const id = str(c?.id);
    if (!c || !id) continue;
    const other = list(c.participants).map(obj).find((p) => p && str(p.id) && str(p.id) !== ourId);
    out.push({ id, updatedTime: str(c.updated_time), customer: other ? { id: str(other.id)!, username: str(other.username) } : null });
  }
  return out;
}

/**
 * `GET /{conversation-id}?fields=messages{id,message,from,created_time}` (or `/{conversation-id}/messages`) → messages, OLDEST FIRST.
 * Instagram returns the newest first; messages without text (photo, sticker, story reply…) get a placeholder.
 */
export function parseMessages(payload: unknown, ourId = VAYRO_IG_USER_ID): IgMessage[] {
  const root = obj(payload);
  const items = root && "messages" in root ? list(root.messages) : list(payload);
  const out: IgMessage[] = [];
  for (const item of items) {
    const m = obj(item);
    const id = str(m?.id);
    const from = obj(m?.from);
    const fromId = str(from?.id);
    const at = str(m?.created_time);
    if (!m || !id || !fromId || !at || Number.isNaN(Date.parse(at))) continue;
    const text = (str(m.message) ?? "").trim();
    const attachments = list(m.attachments).map(obj).filter((a): a is Raw => !!a).map((a): IgAttachment => {
      const image = str(obj(a.image_data)?.url) ?? ((str(a.mime_type) ?? "").startsWith("image/") ? str(a.file_url) : null);
      return image ? { type: "image", url: image } : { type: "other" };
    });
    const placeholder = attachments.some((a) => a.type === "image") ? IMAGE_PLACEHOLDER : ATTACHMENT_PLACEHOLDER;
    out.push({ id, text: text || placeholder, fromId, fromUs: fromId === ourId, at: new Date(Date.parse(at)).toISOString(), ...(attachments.length ? { attachments } : {}) });
  }
  return out.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** Who wrote the newest message. */
export function lastSpeaker(messages: IgMessage[]): "customer" | "us" | null {
  const last = messages[messages.length - 1];
  return last ? (last.fromUs ? "us" : "customer") : null;
}

/** The customer's messages since our last reply (what a draft answers). */
export function unansweredCustomerMessages(messages: IgMessage[]): IgMessage[] {
  const out: IgMessage[] = [];
  for (let i = messages.length - 1; i >= 0 && !messages[i]!.fromUs; i--) out.unshift(messages[i]!);
  return out;
}

export function lastCustomerMessageAt(messages: IgMessage[]): string | null {
  for (let i = messages.length - 1; i >= 0; i--) if (!messages[i]!.fromUs) return messages[i]!.at;
  return null;
}

/** Instagram only allows a reply within 24 h of the customer's last message. Milliseconds left (0 = closed). */
export function windowRemainingMs(lastCustomerAt: string | null | undefined, now = Date.now()): number {
  if (!lastCustomerAt) return 0;
  const t = Date.parse(lastCustomerAt);
  if (Number.isNaN(t)) return 0;
  return Math.max(0, t + WINDOW_MS - now);
}

/**
 * Should the poller write a draft for this thread now? Only when the newest message is from the customer,
 * it is newer than what we already handled, and the assistant still handles the thread.
 */
export function needsDraft(t: { status: string; lastHandledMessageId: string | null }, messages: IgMessage[]): boolean {
  if (t.status !== "bot") return false;
  const last = messages[messages.length - 1];
  if (!last || last.fromUs) return false;
  return last.id !== t.lastHandledMessageId;
}

/** «محادثات قديمة»: how far back a conversation left unanswered still gets a reply to copy. */
export const OLD_REPLY_MAX_AGE_MS = 60 * 86400 * 1000;
/**
 * Does this conversation get its one reply for Raed to send by hand? The assistant handles it, the customer wrote
 * last, Instagram's 24 h window is closed (not older than 60 days), and no such reply was ever written for it.
 */
export function needsOldReply(t: { status: string; lastCustomerMessageAt: string | null; oldReplyAt: string | null }, messages: IgMessage[], now = Date.now()): boolean {
  if (t.status !== "bot" || t.oldReplyAt) return false;
  const last = messages[messages.length - 1];
  if (!last || last.fromUs || !t.lastCustomerMessageAt) return false;
  const at = Date.parse(t.lastCustomerMessageAt);
  return Number.isFinite(at) && windowRemainingMs(t.lastCustomerMessageAt, now) <= 0 && now - at <= OLD_REPLY_MAX_AGE_MS;
}

/** Is a conversation new or changed since we last read it? */
export function conversationChanged(updatedTime: string | null, seen: string | null | undefined): boolean {
  if (!seen || !updatedTime) return true;
  return Date.parse(updatedTime) > Date.parse(seen);
}

export type CapState = { enabled: boolean; hourlyCap: number; dailyCap: number; usedHour: number; usedDay: number };
/** Same rule as public.ig_sales_take_call (which enforces it atomically). */
export function capAllows(s: CapState): { ok: true } | { ok: false; reason: "disabled" | "hourly_cap" | "daily_cap" } {
  if (!s.enabled) return { ok: false, reason: "disabled" };
  if (s.usedHour >= s.hourlyCap) return { ok: false, reason: "hourly_cap" };
  if (s.usedDay >= s.dailyCap) return { ok: false, reason: "daily_cap" };
  return { ok: true };
}

/** Start of today in Tunis, as an ISO instant (the daily cap's day). */
export function tunisDayStart(now = new Date()): string {
  const d = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  // Tunisia is UTC+1 all year (no daylight saving time)
  return new Date(`${d}T00:00:00+01:00`).toISOString();
}

export type DraftOutput = { reply: string; handoff: boolean; reason: string };
/** Raed-will-answer fallback when Claude's output can't be used. */
export const FALLBACK_HANDOFF: DraftOutput = { reply: "Merci pour votre message 🙏 Raed va vous répondre personnellement très bientôt.", handoff: true, reason: "unreadable_model_output" };

/** Claude's answer → {reply, handoff, reason}. Accepts a bare JSON object, a ```json block or JSON inside text; otherwise hands off. */
export function parseDraftOutput(text: string | null | undefined): DraftOutput {
  if (!text) return FALLBACK_HANDOFF;
  const candidates: string[] = [text.trim()];
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  if (fence?.[1]) candidates.push(fence[1].trim());
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a >= 0 && b > a) candidates.push(text.slice(a, b + 1));
  for (const c of candidates) {
    try {
      const j = obj(JSON.parse(c));
      if (!j) continue;
      const reply = typeof j.reply === "string" ? j.reply.trim() : "";
      const handoff = j.handoff === true || j.handoff === "true";
      const reason = typeof j.reason === "string" ? j.reason.trim().slice(0, 300) : "";
      if (!reply) return { ...FALLBACK_HANDOFF, reason: reason || "empty_reply" };
      return { reply: reply.slice(0, 1900), handoff, reason };
    } catch { /* next candidate */ }
  }
  return FALLBACK_HANDOFF;
}

// ---- mode 'auto': the cron sends a draft by itself ----

/** Drafts that were waiting more than this before the switch to 'auto' are left for a person. */
export const AUTO_GRACE_MS = 15 * 60 * 1000;
/** A draft older than this is never sent automatically (the poller was down, the moment has passed). */
export const AUTO_MAX_AGE_MS = 30 * 60 * 1000;
/** At most this many automatic messages per cron run. */
export const AUTO_MAX_PER_RUN = 5;

/** A human-like wait after the customer's message: 60–180 s, fixed per draft (so it does not change between runs). */
export function autoDelayMs(draftId: string): number {
  let h = 0;
  for (let i = 0; i < draftId.length; i++) h = (h * 31 + draftId.charCodeAt(i)) >>> 0;
  return 60_000 + (h % 121) * 1000;
}

/** The oldest creation time a draft may have to be sent automatically. */
export function autoCutoff(autoSince: string | null | undefined, now = Date.now()): number | null {
  const since = autoSince ? Date.parse(autoSince) : NaN;
  if (Number.isNaN(since)) return null;
  return Math.max(since - AUTO_GRACE_MS, now - AUTO_MAX_AGE_MS);
}

export type AutoDraft = { id: string; createdAt: string; handoff: boolean; answersMessageIds: string[] };
export type AutoThread = { status: string; messages: IgMessage[]; lastCustomerMessageAt: string | null; lastAutoSentAt: string | null; handoffLineSentAt: string | null };
export type AutoDecision = { send: true } | { send: false; reason: "too_old" | "status" | "not_latest" | "already_answered" | "window_closed" | "handoff_line_sent" | "wait" | "hourly_cap" | "daily_cap" };

/**
 * May this pending draft go out by itself now? Every rule of the automatic mode in one place:
 *  - only drafts written after the switch (minus a short grace), never an old one;
 *  - a normal reply only while the assistant handles the thread; the polite "Raed will answer" line once, then silence;
 *  - the customer spoke last, and the draft answers that very message: never two automatic messages in a row;
 *  - inside Instagram's 24 h window, after a human-like wait, within the hourly / daily caps.
 */
export function autoSendDecision(d: AutoDraft, t: AutoThread, s: { autoSince: string | null; hourlyCap: number; dailyCap: number; sentHour: number; sentDay: number }, now = Date.now()): AutoDecision {
  const cutoff = autoCutoff(s.autoSince, now);
  if (cutoff === null || Date.parse(d.createdAt) < cutoff) return { send: false, reason: "too_old" };
  if (d.handoff ? t.status !== "needs_raed" : t.status !== "bot") return { send: false, reason: "status" };
  const last = t.messages[t.messages.length - 1];
  if (!last || last.fromUs || !d.answersMessageIds.includes(last.id)) return { send: false, reason: "not_latest" };
  const lastCustomer = t.lastCustomerMessageAt ? Date.parse(t.lastCustomerMessageAt) : NaN;
  if (Number.isNaN(lastCustomer)) return { send: false, reason: "window_closed" };
  if (t.lastAutoSentAt && Date.parse(t.lastAutoSentAt) >= lastCustomer) return { send: false, reason: "already_answered" };
  if (windowRemainingMs(t.lastCustomerMessageAt, now) <= 0) return { send: false, reason: "window_closed" };
  if (d.handoff && t.handoffLineSentAt && now - Date.parse(t.handoffLineSentAt) < WINDOW_MS) return { send: false, reason: "handoff_line_sent" };
  if (now - lastCustomer < autoDelayMs(d.id)) return { send: false, reason: "wait" };
  if (s.sentHour >= s.hourlyCap) return { send: false, reason: "hourly_cap" };
  if (s.sentDay >= s.dailyCap) return { send: false, reason: "daily_cap" };
  return { send: true };
}

// ---- pictures and the personal sign-up link ----

/** Instagram / Facebook media hosts a picture may be downloaded from (nothing else is ever fetched). */
export function attachmentHostAllowed(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && /(^|\.)(fbcdn\.net|fbsbx\.com|cdninstagram\.com)$/.test(u.hostname);
  } catch { return false; }
}

/** The customer's pictures of a conversation that are not copied yet (oldest first). */
export function imagesToCopy(messages: IgMessage[], media: ThreadMedia[]): { messageId: string; index: number; url: string; at: string }[] {
  const have = new Set(media.map((m) => `${m.message_id}#${m.index}`));
  const out: { messageId: string; index: number; url: string; at: string }[] = [];
  for (const m of messages) {
    if (m.fromUs) continue;
    (m.attachments ?? []).forEach((a, index) => {
      if (a.type === "image" && a.url && attachmentHostAllowed(a.url) && !have.has(`${m.id}#${index}`)) out.push({ messageId: m.id, index, url: a.url, at: m.at });
    });
  }
  return out.slice(0, Math.max(0, Math.min(MEDIA_PER_RUN, MEDIA_PER_THREAD - media.length)));
}

/** What is kept of a message in the database: the short-lived media addresses are dropped. */
export function storedMessage(m: IgMessage): IgMessage {
  return { ...m, text: m.text.slice(0, 2000), ...(m.attachments ? { attachments: m.attachments.map((a) => ({ type: a.type })) } : {}) };
}

export const SIGNUP_CODE = /^[a-z0-9]{8,16}$/;
/** The first valid conversation code among the given values (the sign-up link's cookie, then the one saved with the account). */
export function signupCodeOf(...values: unknown[]): string | null {
  for (const v of values) {
    const c = typeof v === "string" ? v.trim().toLowerCase() : "";
    if (SIGNUP_CODE.test(c)) return c;
  }
  return null;
}
/** The sign-up link of one conversation: whoever registers through it is that conversation's merchant. */
export const signupUrl = (siteUrl: string, code: string) => `${siteUrl}/s/${code}`;
/** An onboarding handoff ("ONBOARDING: …") is information for the concierge, not a call for Raed. */
export const isOnboardingHandoff = (reason: string | null | undefined) => /^\s*onboarding\s*:/i.test(reason ?? "");
/** Cookie that remembers which conversation's sign-up link a visitor came through. */
export const IG_REF_COOKIE = "vayro_ig";
