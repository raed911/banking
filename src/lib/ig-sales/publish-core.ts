// VAYRO's own Instagram Reels, published on schedule from public.ig_publish_queue: the pure rules (no I/O).
// The publisher (./publish) reads the queue, asks Instagram and writes the outcome; every decision is made here.
import { redact } from "./webhook";

export const PUBLISH_STATUSES = ["scheduled", "processing", "published", "failed", "cancelled"] as const;
export type PublishStatus = (typeof PUBLISH_STATUSES)[number];

/** One queued reel, as the publisher reads it. */
export type QueuedReel = {
  id: string; name: string; video_path: string; cover_path: string | null; caption: string; publish_at: string;
  status: string; container_id: string | null; media_id: string | null; permalink: string | null; error: string | null;
  attempts: number; started_at: string | null; published_at: string | null; updated_at: string;
};

/** A slot further in the past is never published without a fresh decision: the owner reschedules it. */
export const MISSED_SLOT_MS = 12 * 3_600_000;
export const MISSED_SLOT_ERROR = "missed slot, reschedule";
/** Instagram still processing the video this long after the start: the reel is given up. */
export const CONTAINER_TIMEOUT_MS = 30 * 60_000;
/** Once its container exists, a reel Instagram keeps answering with passing errors (or not at all) is tried again until then. */
export const RETRY_WINDOW_MS = 2 * 3_600_000;
/** Containers created per reel: a passing problem before the container exists puts the reel back in the queue, up to this. */
export const MAX_ATTEMPTS = 3;
/** Lifetime of the signed URLs Instagram downloads the video and the cover from. */
export const SIGNED_URL_SECONDS = 2 * 3600;
/** A reel a run touched this recently is left alone by the other runs (two runs never handle the same reel at once). */
export const LEASE_MS = 60_000;
/** Claimed this long ago and still without a container: that run was cut off, the reel goes back to the queue. */
export const STALE_CLAIM_MS = 5 * 60_000;
export const TOKEN_ERROR = "token lacks instagram_content_publish or is invalid";

/** A queued file that is a picture (a feed post), not a video (a reel). Instagram takes JPEG pictures only. */
export function isImagePath(path: string | null | undefined): boolean {
  return !!path && /\.jpe?g$/i.test(path);
}

const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) : NaN);

/** The slot is more than 12 h in the past. */
export function isMissedSlot(publishAt: string, now: number): boolean {
  const t = time(publishAt);
  return Number.isFinite(t) && t < now - MISSED_SLOT_MS;
}

/** Waiting, its slot has come, and it is not missed. */
export function isDue(r: Pick<QueuedReel, "status" | "publish_at">, now: number): boolean {
  const t = time(r.publish_at);
  return r.status === "scheduled" && Number.isFinite(t) && t <= now && !isMissedSlot(r.publish_at, now);
}

/** The one reel to start in a run: the earliest due slot. */
export function pickDue<T extends Pick<QueuedReel, "status" | "publish_at">>(rows: readonly T[], now: number): T | null {
  let best: T | null = null;
  for (const r of rows) if (isDue(r, now) && (!best || time(r.publish_at) < time(best.publish_at))) best = r;
  return best;
}

/** Started more than `ms` ago (a reel without a start time counts as old). */
export function olderThan(startedAt: string | null, ms: number, now: number): boolean {
  const t = time(startedAt);
  return !Number.isFinite(t) || now - t > ms;
}

/**
 * A stored or logged error: known secrets blanked, every address removed (a signed URL is a key to the video),
 * on one line, at most 500 characters.
 */
export function cleanError(text: string, secrets: (string | null | undefined)[] = []): string {
  return redact(text, secrets)
    .replace(/\b(?:https?:\/\/|www\.)[^\s"'<>]+/gi, "[url]")
    .replace(/\b(access_token|token|signature)=[^\s&"']+/gi, "$1=[hidden]")
    .replace(/\s+/g, " ").trim().slice(0, 500);
}

/** What went wrong with a call, without anything secret: Instagram's error, or no answer at all. */
export type CallProblem = { message: string; code?: number; subcode?: number; status?: number } | { noAnswer: "timeout" | "network_error" };
/** permission: the token (replace it); transient: may pass (tried again); fatal: this reel cannot be published as it is. */
export type Failure = { kind: "permission" | "transient" | "fatal"; text: string };

// permission denied, invalid / expired token, missing capability (200-299: every "permission" error)
const PERMISSION_CODES = new Set([3, 10, 102, 190]);
// unknown or temporary errors, rate limits, media not fetched / not ready yet
const TRANSIENT_CODES = new Set([-2, -1, 1, 2, 4, 17, 32, 341, 613, 9004, 9007]);
// Instagram server error, download timeout, media expired (upload again), not ready, create again, unknown upload error
const TRANSIENT_SUBCODES = new Set([2207001, 2207003, 2207020, 2207027, 2207032, 2207053]);

/** Sorts a refusal (or a missing answer) and words it for the queue: code, subcode and Meta's message, never a token or URL. */
export function classifyProblem(p: CallProblem, secrets: (string | null | undefined)[] = []): Failure {
  if ("noAnswer" in p) return { kind: "transient", text: `no answer from Instagram (${p.noAnswer === "timeout" ? "timeout" : "network error"})` };
  const text = cleanError(`${p.message} [code ${p.code ?? "?"}, subcode ${p.subcode ?? "none"}, http ${p.status ?? "?"}]`, secrets);
  const code = p.code;
  if (code !== undefined && (PERMISSION_CODES.has(code) || (code >= 200 && code <= 299))) return { kind: "permission", text: cleanError(`${TOKEN_ERROR}: ${text}`) };
  const passing = (code !== undefined && (TRANSIENT_CODES.has(code) || (code >= 80001 && code <= 80014)))
    || (p.subcode !== undefined && TRANSIENT_SUBCODES.has(p.subcode)) || p.status === 429 || (p.status ?? 0) >= 500;
  return { kind: passing ? "transient" : "fatal", text };
}

export type NextState = { status: "scheduled" | "processing" | "failed"; error: string };

/** A problem before the container exists: a passing one puts the reel back in the queue, 3 containers at most. */
export function afterStartFailure(f: Failure, attempts: number): NextState {
  if (f.kind === "transient" && attempts < MAX_ATTEMPTS) return { status: "scheduled", error: f.text };
  return { status: "failed", error: f.kind === "transient" ? cleanError(`${f.text} (after ${attempts} attempts)`) : f.text };
}

/**
 * A problem once the container exists. The reel never goes back to the queue (a second container could publish it
 * twice): a passing problem is tried again with the same container on the next runs, for 2 h after the start.
 */
export function afterContainerFailure(f: Failure, startedAt: string | null, now: number): NextState {
  if (f.kind === "transient" && !olderThan(startedAt, RETRY_WINDOW_MS, now)) return { status: "processing", error: f.text };
  return { status: "failed", error: f.kind === "transient" ? cleanError(`${f.text} (still failing 2 h after the start: check the account before rescheduling)`) : f.text };
}

/** What a container's status means for its reel. "published": an earlier try did publish it (its answer was lost). */
export type ContainerStep = { do: "publish" } | { do: "wait" } | { do: "published" } | { do: "fail"; error: string };

/** `GET /{container}?fields=status_code,status` → next step. */
export function containerStep(reel: Pick<QueuedReel, "publish_at" | "started_at">, statusCode: unknown, statusText: unknown, now: number): ContainerStep {
  const code = typeof statusCode === "string" ? statusCode.toUpperCase() : "";
  if (code === "PUBLISHED") return { do: "published" };
  if (code === "ERROR" || code === "EXPIRED") return { do: "fail", error: cleanError(`container ${code}${typeof statusText === "string" && statusText ? `: ${statusText}` : ""}`) };
  if (code === "FINISHED") return isMissedSlot(reel.publish_at, now) ? { do: "fail", error: MISSED_SLOT_ERROR } : { do: "publish" };
  // IN_PROGRESS, or no status yet
  if (olderThan(reel.started_at, CONTAINER_TIMEOUT_MS, now)) return { do: "fail", error: `container still ${code || "without a status"} 30 min after the start` };
  return { do: "wait" };
}

export type Post = { id: string; caption: string; timestamp: string | null; permalink: string | null; mediaProductType: string | null };

const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : null);

/** `GET /{ig-user-id}/media?fields=id,caption,timestamp,permalink,media_product_type` → posts (newest first). */
export function parsePosts(payload: unknown): Post[] {
  const data = (payload as { data?: unknown } | null)?.data;
  const out: Post[] = [];
  for (const item of Array.isArray(data) ? data : []) {
    const p = item as Record<string, unknown> | null;
    const id = str(p?.id);
    if (!p || !id) continue;
    out.push({ id, caption: str(p.caption) ?? "", timestamp: str(p.timestamp), permalink: str(p.permalink), mediaProductType: str(p.media_product_type) });
  }
  return out;
}

const sameText = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim();
/** Clock difference tolerated between our start time and Instagram's time of the post. */
const CLOCK_SKEW_MS = 2 * 60_000;

/**
 * Our reel among the account's latest posts, when a publish went through but its answer (or saving it) was lost:
 * a reel (or, for a queued picture, a feed post) with the same caption, posted after the start, that is not the post of another queued row.
 */
export function findOurPost(posts: readonly Post[], reel: Pick<QueuedReel, "caption" | "started_at"> & { video_path?: string }, taken: ReadonlySet<string>): Post | null {
  const since = time(reel.started_at);
  if (!Number.isFinite(since)) return null;
  const caption = sameText(reel.caption);
  const kind = isImagePath(reel.video_path) ? "FEED" : "REELS";
  return posts.find((p) => !taken.has(p.id) && sameText(p.caption) === caption && time(p.timestamp) >= since - CLOCK_SKEW_MS
    && (!p.mediaProductType || p.mediaProductType === kind)) ?? null;
}

type SummaryRow = Pick<QueuedReel, "name" | "status" | "publish_at" | "started_at" | "published_at" | "permalink" | "error" | "attempts" | "container_id" | "updated_at">;

/** The queue at a glance, for the diagnosis: counts per status, the next slot, what is being published, the last outcomes. */
export function queueSummary(rows: readonly SummaryRow[], now: number) {
  const counts: Record<string, number> = Object.fromEntries(PUBLISH_STATUSES.map((s) => [s, 0]));
  for (const r of rows) counts[r.status] = (counts[r.status] ?? 0) + 1;
  const latest = (status: string, key: "published_at" | "updated_at") =>
    rows.filter((r) => r.status === status).sort((a, b) => (time(b[key]) || 0) - (time(a[key]) || 0)).slice(0, 3);
  const next = rows.filter((r) => r.status === "scheduled").sort((a, b) => time(a.publish_at) - time(b.publish_at))[0];
  return {
    counts,
    next_due: next ? { name: next.name, publish_at: next.publish_at, due_in_minutes: Math.round((time(next.publish_at) - now) / 60_000), ...(isMissedSlot(next.publish_at, now) ? { missed: true } : {}) } : null,
    processing: rows.filter((r) => r.status === "processing").map((r) => ({ name: r.name, started_at: r.started_at, attempts: r.attempts, has_container: !!r.container_id, error: r.error })),
    last_published: latest("published", "published_at").map((r) => ({ name: r.name, published_at: r.published_at, permalink: r.permalink, ...(r.error ? { note: r.error } : {}) })),
    last_failed: latest("failed", "updated_at").map((r) => ({ name: r.name, error: r.error, attempts: r.attempts, at: r.updated_at })),
  };
}
