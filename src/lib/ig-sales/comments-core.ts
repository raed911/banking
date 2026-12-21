// Comment replies on VAYRO's own Instagram posts — pure helpers (no I/O): payload parsing, which comments get an answer,
// the calm pacing, and the model's answer. The server side is in ./comments.

/** A private reply (DM to the person who commented) is accepted by Instagram up to 7 days after the comment. */
export const PRIVATE_REPLY_MS = 7 * 24 * 3600 * 1000;
/** Only comments younger than this are taken in (older ones were seen by Raed or are too old to answer now). */
export const COMMENT_MAX_AGE_MS = PRIVATE_REPLY_MS;
/** A comment is answered a few minutes after it was written (between these two), never at once like a bot. */
export const MIN_DELAY_MS = 4 * 60_000;
export const MAX_DELAY_MS = 14 * 60_000;
/** At least this long between two answers on the account. */
export const MIN_GAP_MS = 3 * 60_000;
/** At most this many answers per cron run. */
export const MAX_PER_RUN = 1;
/** The posts whose comments are read (newest first), and how often the comments are read. */
export const MEDIA_PER_POLL = 12;
export const POLL_EVERY_MS = 4 * 60_000;

export const COMMENT_STATUSES = ["new", "working", "replied", "skipped", "needs_raed", "failed"] as const;
export type CommentStatus = (typeof COMMENT_STATUSES)[number];

export type IgPost = { id: string; caption: string; permalink: string | null; at: string | null; comments: number };
export type IgComment = {
  id: string; mediaId: string; text: string; at: string; username: string | null; fromId: string | null;
  /** Someone of VAYRO's account already answered under it (by hand or earlier). */
  answeredByUs: boolean;
};

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : null);
const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : Array.isArray(obj(v)?.data) ? (obj(v)!.data as unknown[]) : []);
const isoOrNull = (v: unknown) => { const s = str(v); const t = s ? Date.parse(s) : NaN; return Number.isFinite(t) ? new Date(t).toISOString() : null; };

/** `GET /{ig-id}/media?fields=id,caption,permalink,timestamp,comments_count` → posts. */
export function parsePosts(payload: unknown): IgPost[] {
  return list(payload).map(obj).filter((p): p is Raw => !!p && !!str(p.id)).map((p) => ({
    id: str(p.id)!, caption: (str(p.caption) ?? "").slice(0, 600), permalink: str(p.permalink), at: isoOrNull(p.timestamp), comments: Number(p.comments_count ?? 0) || 0,
  }));
}

/**
 * `GET /{media-id}/comments?fields=id,text,timestamp,username,from{id,username},replies{username,from{id}}` → top-level
 * comments that are not VAYRO's own. `ourUsername` / `ourId`: VAYRO's account (its own comments and replies are recognised by either).
 */
export function parseComments(payload: unknown, mediaId: string, ours: { id: string; username: string | null }): IgComment[] {
  const isUs = (r: Raw | null) => {
    if (!r) return false;
    const from = obj(r.from);
    const id = str(from?.id), user = (str(r.username) ?? str(from?.username))?.toLowerCase() ?? null;
    return (!!id && id === ours.id) || (!!user && !!ours.username && user === ours.username.toLowerCase());
  };
  const out: IgComment[] = [];
  for (const c of list(payload).map(obj)) {
    const id = str(c?.id), at = isoOrNull(c?.timestamp);
    if (!c || !id || !at || isUs(c)) continue;
    const from = obj(c.from);
    out.push({
      id, mediaId, at, text: (str(c.text) ?? "").trim().slice(0, 1000),
      username: (str(c.username) ?? str(from?.username))?.slice(0, 100) ?? null, fromId: str(from?.id),
      answeredByUs: list(c.replies).map(obj).some(isUs),
    });
  }
  return out;
}

/** The comments to take in: not ours, not already answered by us, young enough, with text. */
export function commentsToTake(comments: IgComment[], known: Set<string>, now = Date.now()): IgComment[] {
  return comments.filter((c) => !known.has(c.id) && !c.answeredByUs && !!c.text && now - Date.parse(c.at) <= COMMENT_MAX_AGE_MS);
}

/** When a comment may be answered: a few minutes after it was written, the same delay every time for one comment. */
export function dueAt(commentId: string, commentedAt: string): string {
  let h = 0;
  for (const ch of commentId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const delay = MIN_DELAY_MS + (h % (MAX_DELAY_MS - MIN_DELAY_MS + 1));
  return new Date(Date.parse(commentedAt) + delay).toISOString();
}

/** Whether an answer may go out now: hourly cap, and a gap since the last one. */
export function mayAnswer(o: { answeredLastHour: number; hourlyCap: number; lastAnsweredAt: string | null }, now = Date.now()) {
  if (o.answeredLastHour >= o.hourlyCap) return { ok: false as const, reason: "hourly_cap" };
  if (o.lastAnsweredAt && now - Date.parse(o.lastAnsweredAt) < MIN_GAP_MS) return { ok: false as const, reason: "gap" };
  return { ok: true as const };
}

/** The private reply can still be sent. */
export function privateReplyOpen(commentedAt: string, now = Date.now()) {
  return now - Date.parse(commentedAt) < PRIVATE_REPLY_MS - 10 * 60_000;
}

export type CommentDecision = { action: "reply" | "skip" | "handoff"; publicReply: string; privateMessage: string; reason: string };

/** The model's JSON → a decision. Anything malformed is a handoff (nothing is sent). */
export function parseCommentDecision(text: string): CommentDecision {
  try {
    const j = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, "")) as Raw;
    const action = j.action === "reply" || j.action === "skip" || j.action === "handoff" ? j.action : "handoff";
    const publicReply = cleanReply(str(j.public_reply) ?? "", 300);
    const privateMessage = cleanReply(str(j.private_message) ?? "", 1000);
    if (action === "reply" && !publicReply && !privateMessage) return { action: "handoff", publicReply: "", privateMessage: "", reason: "empty reply" };
    return { action, publicReply: action === "reply" ? publicReply : "", privateMessage: action === "reply" ? privateMessage : "", reason: (str(j.reason) ?? "").slice(0, 300) };
  } catch {
    return { action: "handoff", publicReply: "", privateMessage: "", reason: "unreadable model answer" };
  }
}

/** Public replies never carry a link (Instagram treats links in comments as spam); trims and caps the length. */
export function cleanReply(s: string, max: number) {
  return s.replace(/\s*[\u2014\u2013]\s*/g, ", ").replace(/[ \t]+\n/g, "\n").trim().slice(0, max);
}
export function hasLink(s: string) {
  return /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|company|tn|net|org|io|app)\b)/i.test(s);
}

/**
 * Graph errors that mean the account or the token cannot answer at all (permission, token, block, rate limit): the
 * comment replies switch themselves off and the reason is kept for Raed. Other errors stop only that one comment.
 */
export function stopsCommentReplies(code: number | undefined) {
  return code !== undefined && [4, 10, 17, 32, 190, 200, 368, 613].includes(code);
}
