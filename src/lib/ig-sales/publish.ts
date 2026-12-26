import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import { STUDIO_BUCKET, isStudioPath } from "@/lib/studio";
import { IgGraphError, igCreds, igGraph, type IgCreds } from "./graph";
import {
  MISSED_SLOT_ERROR, MISSED_SLOT_MS, LEASE_MS, SIGNED_URL_SECONDS, STALE_CLAIM_MS,
  afterContainerFailure, afterStartFailure, classifyProblem, cleanError, containerStep, findOurPost, isImagePath, olderThan, parsePosts, pickDue,
  type CallProblem, type Failure, type Post, type QueuedReel,
} from "./publish-core";

// The Reels queued in public.ig_publish_queue, published on VAYRO's own Instagram account with the «Vayro studio» system
// token, by the 2-minute ig-sales cron (first in each run, within its own time budget). Same steps as the studio script:
// signed URLs (2 h) → POST /{ig}/media (REELS) → on the next runs, GET /{container} until FINISHED →
// POST /{ig}/media_publish → GET /{media} (permalink). Never twice: the start is claimed (scheduled → processing), the
// publish step is claimed (compare-and-set), a reel whose container exists never gets a second one, and before any
// publish the container and the account's latest posts are checked for a publish whose answer was lost.
// Nothing here ever logs or stores the token or a signed URL.

const TABLE = "ig_publish_queue";
const COLUMNS = "id, name, video_path, cover_path, caption, publish_at, status, container_id, media_id, permalink, error, attempts, started_at, published_at, updated_at";

export type PublishRun = { ok: boolean; skipped?: string; missed: number; checked: number; started: number; published: number; failed: number };

type Ctx = { db: ReturnType<typeof createAdminClient>; ig: IgCreds; deadline: number; out: PublishRun };

/**
 * One publisher run, to finish by `deadline` (a Graph call may run a few seconds past it). Marks the missed slots,
 * moves on the reels being published, then starts at most ONE reel whose slot has come.
 */
export async function runIgPublisher(deadline: number): Promise<PublishRun> {
  const out: PublishRun = { ok: true, missed: 0, checked: 0, started: 0, published: 0, failed: 0 };
  const db = createAdminClient();
  const now = Date.now();

  // slots more than 12 h in the past are never published without a fresh decision
  const missed = await db.from(TABLE).update({ status: "failed", error: MISSED_SLOT_ERROR })
    .eq("status", "scheduled").lt("publish_at", new Date(now - MISSED_SLOT_MS).toISOString()).select("id, name, publish_at");
  if (missed.error) return { ...out, ok: false, skipped: "queue_unavailable" };
  for (const m of missed.data ?? []) await log("warn", `missed slot: ${m.name}`, { id: m.id, name: m.name, publish_at: m.publish_at, error: MISSED_SLOT_ERROR });
  out.missed = missed.data?.length ?? 0;

  // the reels being published (one another run touched within the last minute is left to it) and the ones whose slot has come
  const [processing, due] = await Promise.all([
    db.from(TABLE).select(COLUMNS).eq("status", "processing").lt("updated_at", new Date(now - LEASE_MS).toISOString()).order("started_at").limit(5),
    db.from(TABLE).select(COLUMNS).eq("status", "scheduled").lte("publish_at", new Date(now).toISOString()).order("publish_at").limit(5),
  ]);
  if (processing.error || due.error) return { ...out, ok: false, skipped: "queue_unavailable" };
  const next = pickDue(due.data ?? [], now);
  // nothing to do: neither the token nor Instagram is touched
  if (!processing.data?.length && !next) return out;
  const ig = await igCreds();
  if (!ig) return { ...out, ok: false, skipped: "instagram_not_configured" };

  const ctx: Ctx = { db, ig, deadline, out };
  for (const reel of processing.data ?? []) {
    if (left(ctx) < 5_000) break;
    out.checked++;
    await continueReel(ctx, reel).catch((e) => unexpected(ctx, reel, e));
  }
  if (next && left(ctx) >= 8_000) await startReel(ctx, next).catch((e) => unexpected(ctx, next, e));
  return out;
}

const left = (ctx: Ctx) => ctx.deadline - Date.now();

/** A Graph call within what is left of the run (3 to 15 s to answer). */
function call<T>(ctx: Ctx, path: string, opts: { method?: "GET" | "POST"; params?: Record<string, string>; body?: unknown } = {}, minMs = 3_000) {
  return igGraph<T>(ctx.ig, path, { ...opts, timeoutMs: Math.min(15_000, Math.max(minMs, left(ctx))) });
}

/** A failed call, as a problem without anything secret. */
function problem(e: unknown): CallProblem {
  if (e instanceof IgGraphError) return { message: e.message, code: e.code, subcode: e.subcode, status: e.status };
  return { noAnswer: e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError") ? "timeout" : "network_error" };
}

/** Claims a due reel (whoever moves it out of 'scheduled' first starts it), signs its files and creates its container. */
async function startReel(ctx: Ctx, reel: QueuedReel) {
  const now = Date.now();
  const { data: claimed } = await ctx.db.from(TABLE)
    .update({ status: "processing", attempts: reel.attempts + 1, started_at: new Date(now).toISOString(), container_id: null, error: null })
    .eq("id", reel.id).eq("status", "scheduled").eq("attempts", reel.attempts)
    .lte("publish_at", new Date(now).toISOString()).gte("publish_at", new Date(now - MISSED_SLOT_MS).toISOString())
    .select(COLUMNS).maybeSingle();
  if (!claimed) return;
  ctx.out.started++;
  const giveBack = (f: Failure) => { const n = afterStartFailure(f, claimed.attempts); return settle(ctx, claimed, n.status, n.error); };

  if (!isStudioPath(claimed.video_path) || (claimed.cover_path && !isStudioPath(claimed.cover_path))) {
    return settle(ctx, claimed, "failed", "video_path and cover_path must be files under in/ or out/ of the studio bucket");
  }
  const video = await sign(ctx, claimed.video_path);
  if (!video.ok) return giveBack(video.failure);
  const cover = claimed.cover_path && !isImagePath(claimed.video_path) ? await sign(ctx, claimed.cover_path) : null;
  if (cover && !cover.ok) return giveBack(cover.failure);
  const secrets = [ctx.ig.token, video.url, cover?.ok ? cover.url : null];

  let containerId: string;
  try {
    const r = await call<{ id?: string | number }>(ctx, `${ctx.ig.igUserId}/media`, {
      method: "POST",
      // a queued .jpg is a picture post; anything else is a reel
      body: isImagePath(claimed.video_path)
        ? { image_url: video.url, caption: claimed.caption }
        : { media_type: "REELS", video_url: video.url, caption: claimed.caption, share_to_feed: true, ...(cover?.ok ? { cover_url: cover.url } : {}) },
    });
    if (!r.id) return giveBack({ kind: "transient", text: "Instagram answered without a container id" });
    containerId = String(r.id);
  } catch (e) {
    return giveBack(classifyProblem(problem(e), secrets));
  }
  // not saved (database down)? The reel goes back to the queue after a few minutes: this container is never published
  const { error } = await ctx.db.from(TABLE).update({ container_id: containerId }).eq("id", claimed.id).eq("status", "processing").is("container_id", null);
  await log("info", `container created: ${claimed.name}`, { id: claimed.id, name: claimed.name, container_id: containerId, attempts: claimed.attempts, ...(error ? { save_error: cleanError(error.message) } : {}) });
}

/** A signed URL (2 h) of a studio file, for Instagram to download it. */
async function sign(ctx: Ctx, path: string): Promise<{ ok: true; url: string } | { ok: false; failure: Failure }> {
  try {
    const { data, error } = await ctx.db.storage.from(STUDIO_BUCKET).createSignedUrl(path, SIGNED_URL_SECONDS);
    if (data?.signedUrl) return { ok: true, url: data.signedUrl };
    const status = (error as { status?: number } | null)?.status;
    if (status === 400 || status === 404 || /not.?found/i.test(error?.message ?? "")) return { ok: false, failure: { kind: "fatal", text: `not found in the studio bucket: ${path}` } };
    return { ok: false, failure: { kind: "transient", text: cleanError(`storage: ${error?.message ?? "no signed url"}`) } };
  } catch (e) {
    return { ok: false, failure: { kind: "transient", text: cleanError(`storage: ${e instanceof Error ? e.message : "error"}`) } };
  }
}

/** A reel being published: its container's status decides (wait, publish, record a publish already done, or give up). */
async function continueReel(ctx: Ctx, reel: QueuedReel) {
  const now = Date.now();
  if (reel.media_id) return; // cannot be (a reel with a post is 'published'): never touched
  if (!reel.container_id) {
    // claimed by a run that was cut off before its container was saved: back to the queue (any container it made is never published)
    if (!olderThan(reel.started_at, STALE_CLAIM_MS, now)) return;
    const n = afterStartFailure({ kind: "transient", text: "the run was interrupted before the container was saved" }, reel.attempts);
    return settle(ctx, reel, n.status, n.error);
  }
  let st: { status_code?: unknown; status?: unknown };
  try {
    st = await call(ctx, reel.container_id, { params: { fields: "status_code,status" } });
  } catch (e) {
    const n = afterContainerFailure(classifyProblem(problem(e), [ctx.ig.token]), reel.started_at, now);
    return settle(ctx, reel, n.status, n.error);
  }
  const step = containerStep(reel, st.status_code, st.status, now);
  if (step.do === "wait") return;
  if (step.do === "fail") return settle(ctx, reel, "failed", step.error);
  if (step.do === "published") return adopt(ctx, reel, "its container says PUBLISHED");
  return publishReel(ctx, reel);
}

/** The container is ready: checks that no earlier try published it, claims the publish step and publishes. */
async function publishReel(ctx: Ctx, reel: QueuedReel) {
  // not enough time left to wait for Instagram's answer: the next run publishes it
  if (left(ctx) < 10_000) return;
  const recent = await latestPosts(ctx);
  if (!recent.ok) {
    const n = afterContainerFailure(recent.failure, reel.started_at, Date.now());
    return settle(ctx, reel, n.status, n.error);
  }
  const mine = findOurPost(recent.posts, reel, await takenMediaIds(ctx));
  if (mine) return adopt(ctx, reel, "found on the account before publishing", mine);

  // of two runs that got this far at once, only the one that changes the row first (same updated_at as read) publishes
  const { data: claimed } = await ctx.db.from(TABLE).update({ error: null })
    .eq("id", reel.id).eq("status", "processing").is("media_id", null).eq("updated_at", reel.updated_at).select("id").maybeSingle();
  if (!claimed) return;
  let mediaId: string | null;
  try {
    const r = await call<{ id?: string | number }>(ctx, `${ctx.ig.igUserId}/media_publish`, { method: "POST", params: { creation_id: reel.container_id! } }, 10_000);
    mediaId = r.id ? String(r.id) : null;
  } catch (e) {
    // refused for good → failed; a passing refusal or no answer → the next run checks the container and the account first
    const p = problem(e);
    const n = afterContainerFailure(classifyProblem(p, [ctx.ig.token]), reel.started_at, Date.now());
    return settle(ctx, reel, n.status, n.status === "processing" ? `${"noAnswer" in p ? "publish not confirmed" : "publish refused for now"}: ${n.error}` : n.error);
  }
  if (!mediaId) return settle(ctx, reel, "processing", "publish answered without a media id: checked again on the next run");
  await savePublished(ctx, reel, mediaId);
}

/** The post is live: saved at once (this wins over a cancel or a failure written meanwhile), then its permalink. */
async function savePublished(ctx: Ctx, reel: QueuedReel, mediaId: string) {
  const { error } = await ctx.db.from(TABLE).update({ status: "published", media_id: mediaId, published_at: new Date().toISOString(), error: null })
    .eq("id", reel.id).is("media_id", null);
  ctx.out.published++;
  let facts: { permalink: string | null; shortcode: string | null; media_product_type: string | null; media_type: string | null } | null = null;
  try {
    const m = await call<Record<string, unknown>>(ctx, mediaId, { params: { fields: "permalink,shortcode,timestamp,media_product_type,media_type" } });
    const s = (v: unknown) => (typeof v === "string" ? v.slice(0, 500) : null);
    facts = { permalink: s(m.permalink), shortcode: s(m.shortcode), media_product_type: s(m.media_product_type), media_type: s(m.media_type) };
    if (facts.permalink) await ctx.db.from(TABLE).update({ permalink: facts.permalink }).eq("id", reel.id);
  } catch { /* the post is live; its address can be read on Instagram */ }
  await log("info", `reel published: ${reel.name}`, {
    id: reel.id, name: reel.name, media_id: mediaId, container_id: reel.container_id, attempts: reel.attempts, ...(facts ?? {}),
    ...(error ? { save_error: cleanError(error.message) } : {}),
  });
}

/**
 * The reel is on the account already (an earlier try published it, but its answer or saving it was lost): recorded as
 * published, never published again. Without `post`, the account's latest posts are searched for it.
 */
async function adopt(ctx: Ctx, reel: QueuedReel, how: string, post?: Post | null) {
  let missing = "the post was not found among the latest posts";
  if (post === undefined) {
    const recent = await latestPosts(ctx);
    post = recent.ok ? findOurPost(recent.posts, reel, await takenMediaIds(ctx)) : null;
    if (!recent.ok) missing = `the account's posts could not be read (${recent.failure.text})`;
  }
  const postedAt = post?.timestamp ? Date.parse(post.timestamp) : NaN;
  const { data } = await ctx.db.from(TABLE).update({
    status: "published", media_id: post?.id ?? null, permalink: post?.permalink?.slice(0, 500) ?? null,
    published_at: new Date(Number.isFinite(postedAt) ? postedAt : Date.now()).toISOString(),
    error: post ? null : cleanError(`published (its container says PUBLISHED), but ${missing}`),
  }).eq("id", reel.id).neq("status", "published").is("media_id", null).select("id").maybeSingle();
  if (!data) return;
  ctx.out.published++;
  await log("info", `reel published (${how}): ${reel.name}`, { id: reel.id, name: reel.name, media_id: post?.id ?? null, permalink: post?.permalink ?? null, container_id: reel.container_id });
}

/** The account's 10 latest posts. */
async function latestPosts(ctx: Ctx): Promise<{ ok: true; posts: Post[] } | { ok: false; failure: Failure }> {
  try {
    const r = await call<unknown>(ctx, `${ctx.ig.igUserId}/media`, { params: { fields: "id,caption,timestamp,permalink,media_product_type", limit: "10" } });
    return { ok: true, posts: parsePosts(r) };
  } catch (e) {
    return { ok: false, failure: classifyProblem(problem(e), [ctx.ig.token]) };
  }
}

/** Posts already recorded for queued reels: never taken for another reel. */
async function takenMediaIds(ctx: Ctx): Promise<Set<string>> {
  const { data } = await ctx.db.from(TABLE).select("media_id").not("media_id", "is", null).order("published_at", { ascending: false }).limit(100);
  return new Set((data ?? []).flatMap((r) => (r.media_id ? [r.media_id] : [])));
}

/**
 * Writes a reel's next state, only while it is still being published by this run (a reel with a post is never touched).
 * 'processing' keeps the reel for the next run with the reason; logged when the reason changes.
 */
async function settle(ctx: Ctx, reel: QueuedReel, status: "scheduled" | "processing" | "failed", reason: string) {
  const error = cleanError(reason, [ctx.ig.token]);
  const { data } = await ctx.db.from(TABLE).update({ status, error }).eq("id", reel.id).eq("status", "processing").is("media_id", null).select("id").maybeSingle();
  if (!data) return;
  if (status === "failed") ctx.out.failed++;
  if (status === "processing" && error === reel.error) return;
  const what = status === "failed" ? "reel failed" : status === "scheduled" ? "reel back in the queue" : "reel waits";
  await log(status === "failed" ? "error" : "warn", `${what}: ${reel.name}`, { id: reel.id, name: reel.name, error, attempts: reel.attempts, container_id: reel.container_id });
}

async function unexpected(ctx: Ctx, reel: QueuedReel, e: unknown) {
  await log("error", `publisher error: ${reel.name}`, { id: reel.id, name: reel.name, error: cleanError(e instanceof Error ? e.message : "error", [ctx.ig.token]) });
}

async function log(level: "info" | "warn" | "error", message: string, context: Record<string, unknown>) {
  await createAdminClient().from("system_logs").insert({ level, source: "ig-publish", message: message.slice(0, 300), context: context as NonNullable<Json> })
    .then(() => undefined, () => undefined);
}
