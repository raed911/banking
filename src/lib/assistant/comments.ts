import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import { igGraph, type IgCreds } from "@/lib/ig-sales/graph";
import { anthropicCreds, failureOf, systemCredsFor } from "./channel-access";
import type { Readiness } from "./entitlement";
import { backoffMs, describeFailure, failureKind, readStopsChannel, redact, sendStopsChannel, type ReportStep } from "./poll-core";
import { usesSystemToken } from "./token-source";
import {
  COMMENT_DECISION_SCHEMA, COMMENT_FIELDS, COMMENT_MAX_AGE_MS, COMMENT_MAX_TOKENS, COMMENT_MEDIA_FIELDS, COMMENT_MEDIA_LIMIT, COMMENT_PAGE_LIMIT, MAX_COMMENT_PAGES,
  commentCutoff, commentDecisionAllowed, commentReplyAllowance, commentSystemPrompt, commentUserMessage, mediaToRead, needsMoreComments, nextMediaCursor,
  parseComments, parseCommentDecision, parseMediaCursor, parseMediaList, selectComments, type CommentDecision, type IgComment, type IgMedia,
} from "./comments-core";

// Public replies to the comments under the Instagram posts of the channels on VAYRO's system token, inside the poller's
// runs, after the DMs. Only while assistant_poll_settings.comments_enabled, only for businesses the poller serves.

type Db = ReturnType<typeof createAdminClient>;

/** No comment work starts after this point of the poller run, and no Claude call after the second (the route may run 60 s). */
const COMMENTS_START_MS = 36_000;
const DECISION_START_MS = 40_000;
const CLAUDE_TIMEOUT_MS = 10_000;
/** Comment ids per lookup of the handled ones (they go in the request's address). */
const LOOKUP_CHUNK = 100;

export type CommentChannel = {
  id: string; merchant_id: string; platform: string; external_id: string; name: string; username: string | null; token_source?: string | null;
  comments_since: string | null; comments_cursor: unknown; comments_failures: number | null; comments_backoff_until: string | null;
};
export type CommentChannelRun = {
  id: string; name: string; state: "not_ready" | "cap_reached" | "backoff" | "next_run" | "initialized" | "checked" | "error";
  posts_read: number; new_comments: number; replied: number; skipped: number; flagged: number; failed: number; waiting: number;
  error?: string; backoff_until?: string | null;
};
export type CommentsResult = { replied: number; skipped: number; flagged: number; failed: number; channels: CommentChannelRun[] };

type Ai = { apiKey: string; model: string };
type Outcome = { action: "replied" | "skipped" | "flagged" | "failed"; reason: string; reply_text?: string | null; reply_id?: string | null; input_tokens?: number; output_tokens?: number };
type Options = { channels: CommentChannel[]; ready: Map<string, Readiness>; sys: IgCreds | null; switches: (string | null | undefined)[]; elapsed: () => number; now: number };

/**
 * One pass over the comments (called by the poller after the DMs, while comments are switched on): for each Instagram
 * channel on the system token of a business the poller serves, the new top-level comments of its recent posts get one
 * decision each from Claude (reply, skip, flag) and the replies are posted, within the caps and the run's time budget.
 */
export async function answerComments(db: Db, o: Options): Promise<CommentsResult> {
  const out: CommentsResult = { replied: 0, skipped: 0, flagged: 0, failed: 0, channels: [] };
  const nowIso = new Date(o.now).toISOString();
  const capped = new Set<string>(); // businesses whose monthly reply cap was reached during this run
  let ai: Ai | null | undefined;
  for (const ch of o.channels) {
    if (!usesSystemToken(ch)) continue;
    const run: CommentChannelRun = { id: ch.id, name: ch.name, state: "not_ready", posts_read: 0, new_comments: 0, replied: 0, skipped: 0, flagged: 0, failed: 0, waiting: 0 };
    out.channels.push(run);
    const r = o.ready.get(ch.merchant_id);
    if (!r?.poll) {
      // assistant off or not paid: forget where comments stood, so switching it back on never answers what came meanwhile
      if (ch.comments_since) await db.from("social_channels").update({ comments_since: null, comments_cursor: {} }).eq("id", ch.id);
      continue;
    }
    if (!r.reply || capped.has(ch.merchant_id)) { run.state = "cap_reached"; continue; }
    if (ch.comments_backoff_until && Date.parse(ch.comments_backoff_until) > o.now) {
      run.state = "backoff";
      run.backoff_until = ch.comments_backoff_until;
      continue;
    }
    if (!o.sys) { run.state = "error"; run.error = "VAYRO's system token is not saved (Integrations, Instagram VAYRO)"; continue; }
    if (o.elapsed() > COMMENTS_START_MS) { run.state = "next_run"; continue; }
    if (!ch.comments_since) {
      // first run for this channel: only comments written from now on will ever be answered, never the backlog
      await db.from("social_channels").update({ comments_since: nowIso, comments_cursor: {}, comments_checked_at: nowIso }).eq("id", ch.id);
      run.state = "initialized";
      continue;
    }
    ai ??= await anthropicCreds().catch(() => null);
    if (!ai) { run.state = "error"; run.error = "no Claude key (Integrations)"; continue; }
    await channelComments(db, ch, { sys: o.sys, switches: o.switches, elapsed: o.elapsed, now: o.now, ai, capped, run });
    out.replied += run.replied; out.skipped += run.skipped; out.flagged += run.flagged; out.failed += run.failed;
  }
  return out;
}

async function channelComments(db: Db, ch: CommentChannel, o: { sys: IgCreds; switches: (string | null | undefined)[]; elapsed: () => number; now: number; ai: Ai; capped: Set<string>; run: CommentChannelRun }) {
  const { run } = o;
  const c = systemCredsFor(o.sys, ch.external_id);
  const nowIso = new Date(o.now).toISOString();
  const cursor = parseMediaCursor(ch.comments_cursor);
  const cutoffMs = commentCutoff(ch.comments_since, o.switches);

  /** Meta refused (limit, block, permission, token, no answer): comments stop for this channel, with a back-off. */
  const pause = async (e: unknown, doing: string) => {
    const f = failureOf(e);
    const kind = failureKind(f);
    const failures = (ch.comments_failures ?? 0) + 1;
    run.state = "error";
    run.error = redact(`${doing}, ${kind}: ${describeFailure(f)}`, [o.sys.token]).slice(0, 500);
    run.backoff_until = new Date(o.now + backoffMs(kind, failures)).toISOString();
    await db.from("social_channels").update({ comments_checked_at: nowIso, comments_error: run.error, comments_error_at: nowIso, comments_failures: failures, comments_backoff_until: run.backoff_until }).eq("id", ch.id);
    await log(db, "warn", "comments paused after a Meta error", { channel_id: ch.id, kind, code: f?.code ?? null, subcode: f?.subcode ?? null, until: run.backoff_until, failures });
  };

  // 1. the account's recent posts, and the comments of those whose comment count changed
  let media: IgMedia[];
  try {
    media = parseMediaList(await igGraph(c, `${ch.external_id}/media`, { params: { fields: COMMENT_MEDIA_FIELDS, limit: String(COMMENT_MEDIA_LIMIT) } }));
  } catch (e) {
    await pause(e, "reading the posts");
    return;
  }
  const toRead = mediaToRead(media, cursor);
  run.posts_read = toRead.length;
  const pending = new Set<string>(); // posts read again next run
  const comments: IgComment[] = [];
  const freshMs = Math.max(cutoffMs, o.now - COMMENT_MAX_AGE_MS);
  const reads = await Promise.allSettled(toRead.map((m) => readComments(c, m.id, freshMs)));
  const refused = reads.flatMap((s) => (s.status === "rejected" ? [s.reason as unknown] : []));
  // Meta's limits, a block, a permission or the token (or no post readable at all): comments stop for a while
  const stop = refused.find((e) => readStopsChannel(failureKind(failureOf(e)))) ?? (refused.length && refused.length === reads.length ? refused[0] : undefined);
  if (stop !== undefined) {
    await pause(stop, "reading the comments");
    return;
  }
  for (const [i, s] of reads.entries()) {
    if (s.status === "fulfilled") comments.push(...s.value);
    else {
      // this one post cannot be read now: read again next run
      pending.add(toRead[i]!.id);
      run.error = redact(`reading the comments of post ${toRead[i]!.id}: ${describeFailure(failureOf(s.reason))}`, [o.sys.token]).slice(0, 500);
    }
  }

  // 2. the new comments: never the backlog, never ours, never one handled before
  const handled = await handledIds(db, comments.filter((x) => Date.parse(x.at) > freshMs).map((x) => x.id));
  const sel = selectComments(comments, { sinceMs: cutoffMs, nowMs: o.now, ourIds: [ch.external_id], ourUsername: ch.username, handled });
  const posts = new Map(media.map((m) => [m.id, m]));
  run.new_comments = sel.candidates.length + sel.skipped.length;
  for (const s of sel.skipped) {
    if (await claim(db, ch, s.comment, posts.get(s.comment.mediaId), { action: "skipped", reason: s.reason })) run.skipped++;
  }

  // 3. one decision per comment, oldest first, within the caps and the time budget
  if (sel.candidates.length) {
    const hourAgo = new Date(o.now - 3600_000).toISOString(), dayAgo = new Date(o.now - 86400_000).toISOString();
    const rows = () => db.from("assistant_comment_replies").select("id", { count: "exact", head: true }).eq("channel_id", ch.id);
    const [{ count: hour }, { count: day }, { count: decidedHour }, { data: settings }, { data: merchant }] = await Promise.all([
      rows().eq("action", "replied").gte("created_at", hourAgo),
      rows().eq("action", "replied").gte("created_at", dayAgo),
      rows().gte("input_tokens", 1).gte("created_at", hourAgo),
      db.from("assistant_settings").select("business_info, tone").eq("merchant_id", ch.merchant_id).maybeSingle(),
      db.from("merchants").select("name, timezone").eq("id", ch.merchant_id).maybeSingle(),
    ]);
    const today = localToday(merchant?.timezone, o.now);
    const client = new Anthropic({ apiKey: o.ai.apiKey, timeout: CLAUDE_TIMEOUT_MS, maxRetries: 0 });
    const system: Anthropic.Beta.BetaTextBlockParam[] = [{ type: "text", text: commentSystemPrompt({ name: merchant?.name ?? ch.name, info: settings?.business_info ?? "", tone: settings?.tone ?? "" }), cache_control: { type: "ephemeral" } }];
    let decisions = 0;
    const later = (from: number) => {
      // a later run answers the rest
      for (const rest of sel.candidates.slice(from)) pending.add(rest.mediaId);
      run.waiting = sel.candidates.length - from;
    };
    for (const [i, cm] of sel.candidates.entries()) {
      const post = posts.get(cm.mediaId);
      const allowance = commentReplyAllowance({ run: run.replied, hour: (hour ?? 0) + run.replied, day: (day ?? 0) + run.replied });
      if (allowance <= 0 || o.capped.has(ch.merchant_id) || !commentDecisionAllowed({ run: decisions, hour: (decidedHour ?? 0) + decisions }) || o.elapsed() > DECISION_START_MS) {
        later(i);
        break;
      }
      // claimed first: a run cut short leaves the comment as 'failed' and it is never answered twice
      if (!(await claim(db, ch, cm, post, { action: "failed", reason: "interrupted before the outcome was recorded" }))) continue;
      decisions++;
      let d: Decided;
      try {
        d = await decide(client, o.ai.model, system, cm, post, ch.username, today);
      } catch (e) {
        // Claude did not answer: the comment is released for the next run, nothing more is asked in this one
        await db.from("assistant_comment_replies").delete().eq("comment_id", cm.id);
        run.error = `Claude unavailable (${e instanceof Anthropic.APIError ? `http ${e.status ?? "?"}` : "no answer"})`;
        await log(db, "error", "comment decision failed", { channel_id: ch.id, comment_id: cm.id, error: run.error });
        later(i);
        break;
      }
      const { decision } = d;
      const tokens = { input_tokens: d.inputTokens, output_tokens: d.outputTokens };
      if (decision.action === "skip") {
        await settle(db, cm.id, { action: "skipped", reason: decision.reason, ...tokens });
        run.skipped++;
        continue;
      }
      if (decision.action === "flag") {
        await settle(db, cm.id, { action: "flagged", reason: decision.reason, ...tokens });
        await log(db, "warn", "Instagram comment flagged for the team", {
          channel_id: ch.id, merchant_id: ch.merchant_id, comment_id: cm.id, author: cm.username ? `@${cm.username}` : null, permalink: post?.permalink ?? null,
          reason: decision.reason, text: cm.text.slice(0, 300),
        });
        run.flagged++;
        continue;
      }
      // a public reply counts like a DM reply in the monthly usage (false: the cap is reached), before it is posted
      const { data: took } = await db.rpc("assistant_take_reply", { p_merchant: ch.merchant_id, p_input: d.inputTokens, p_output: d.outputTokens });
      if (!took) {
        o.capped.add(ch.merchant_id);
        await settle(db, cm.id, { action: "skipped", reason: "not posted: monthly reply cap reached", reply_text: decision.reply, ...tokens });
        run.skipped++;
        continue;
      }
      try {
        const posted = await igGraph<{ id?: string }>(c, `${cm.id}/replies`, { method: "POST", params: { message: decision.reply } });
        await settle(db, cm.id, { action: "replied", reason: decision.reason, reply_text: decision.reply, reply_id: posted.id ?? null, ...tokens });
        run.replied++;
      } catch (e) {
        const f = failureOf(e);
        const kind = failureKind(f);
        await settle(db, cm.id, { action: "failed", reason: redact(`not posted, ${kind}: ${describeFailure(f)}`, [o.sys.token]), reply_text: decision.reply, ...tokens });
        run.failed++;
        if (sendStopsChannel(kind)) {
          await pause(e, "replying");
          return;
        }
        if (kind === "transient") {
          // no answer from Meta: the rest waits for the next run
          later(i + 1);
          break;
        }
      }
    }
  }

  // 4. the posts fully handled keep their comment count: they are read again only when it changes
  run.state = "checked";
  await db.from("social_channels").update({
    comments_checked_at: nowIso, comments_cursor: nextMediaCursor(media, cursor, pending) as Json, comments_error: run.error ?? null, comments_failures: 0, comments_backoff_until: null,
  }).eq("id", ch.id);
}

/** A post's comments: the first page, and the next ones while newer comments than `sinceMs` may be there. */
async function readComments(c: IgCreds, mediaId: string, sinceMs: number): Promise<IgComment[]> {
  const comments: IgComment[] = [];
  let after: string | null = null;
  for (let page = 0; page < MAX_COMMENT_PAGES; page++) {
    const r = await igGraph(c, `${mediaId}/comments`, { params: { fields: COMMENT_FIELDS, limit: String(COMMENT_PAGE_LIMIT), ...(after ? { after } : {}) } });
    const p = parseComments(r, mediaId);
    comments.push(...p.comments);
    if (!needsMoreComments(p.comments, !!p.after, sinceMs)) break;
    after = p.after;
  }
  return comments;
}

/** The comments among these already in assistant_comment_replies. */
async function handledIds(db: Db, ids: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += LOOKUP_CHUNK) {
    const { data } = await db.from("assistant_comment_replies").select("comment_id").in("comment_id", unique.slice(i, i + LOOKUP_CHUNK));
    for (const row of data ?? []) out.add(row.comment_id);
  }
  return out;
}

type Decided = { decision: CommentDecision; inputTokens: number; outputTokens: number };

/** One small call to Claude for one comment: the decision, already checked (anything unsafe is a flag). */
/** Today in the business's timezone, e.g. "jeudi 17 décembre 2026 (2026-12-17)". */
function localToday(tz: string | null | undefined, nowMs: number): string {
  const now = new Date(nowMs);
  for (const zone of [tz, "Africa/Tunis"]) {
    if (!zone) continue;
    try {
      const long = new Intl.DateTimeFormat("fr-FR", { timeZone: zone, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(now);
      return `${long} (${new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(now)})`;
    } catch { /* unknown timezone: the next one */ }
  }
  return now.toISOString().slice(0, 10);
}

async function decide(client: Anthropic, model: string, system: Anthropic.Beta.BetaTextBlockParam[], cm: IgComment, post: IgMedia | undefined, ourUsername: string | null, today: string): Promise<Decided> {
  const res = await client.beta.messages.create({
    model,
    max_tokens: COMMENT_MAX_TOKENS,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema: COMMENT_DECISION_SCHEMA as unknown as Record<string, unknown> } },
    system,
    messages: [{ role: "user", content: commentUserMessage(cm, post, today) }],
  });
  const inputTokens = (res.usage.input_tokens ?? 0) + (res.usage.cache_read_input_tokens ?? 0) + (res.usage.cache_creation_input_tokens ?? 0);
  const outputTokens = res.usage.output_tokens ?? 0;
  const flag = (reason: string): CommentDecision => ({ action: "flag", reply: null, reason });
  if (res.stop_reason === "refusal") return { decision: flag("not posted: the model declined to answer"), inputTokens, outputTokens };
  if (res.stop_reason === "max_tokens") return { decision: flag("not posted: the decision was cut short"), inputTokens, outputTokens };
  const text = res.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text).join("\n");
  return { decision: parseCommentDecision(text, { author: cm.username, ourUsername }), inputTokens, outputTokens };
}

/** Records a comment as handled. False when it already is (another run took it): it is then left alone. */
async function claim(db: Db, ch: CommentChannel, cm: IgComment, post: IgMedia | undefined, first: Outcome): Promise<boolean> {
  const { error } = await db.from("assistant_comment_replies").insert({
    channel_id: ch.id, merchant_id: ch.merchant_id, comment_id: cm.id, media_id: cm.mediaId, media_permalink: post?.permalink?.slice(0, 500) ?? null,
    author_id: cm.fromId, author_username: cm.username?.slice(0, 100) ?? null, comment_text: cm.text.slice(0, 2200), comment_at: cm.at,
    action: first.action, reason: first.reason.slice(0, 500),
  });
  return !error;
}

async function settle(db: Db, commentId: string, o: Outcome) {
  await db.from("assistant_comment_replies").update({ ...o, reason: o.reason.slice(0, 500), reply_text: o.reply_text?.slice(0, 1000) ?? null }).eq("comment_id", commentId);
}

async function log(db: Db, level: "info" | "warn" | "error", message: string, context: Record<string, unknown>) {
  await db.from("system_logs").insert({ level, source: "assistant.comments", message, context: context as NonNullable<Json> }).then(() => undefined, () => undefined);
}

/** The diagnosis lines about one channel's comments: the switch, the state, and what was handled in the last 24 h. */
export async function commentsReport(db: Db, ch: CommentChannel & { comments_checked_at?: string | null; comments_error?: string | null; comments_error_at?: string | null }, enabled: boolean, title: string): Promise<ReportStep> {
  const { data: rows } = await db.from("assistant_comment_replies").select("action, reason, author_username, created_at")
    .eq("channel_id", ch.id).gte("created_at", new Date(Date.now() - 86400_000).toISOString()).order("created_at", { ascending: false }).limit(500);
  const last24h: Record<string, number> = {};
  for (const r of rows ?? []) last24h[r.action] = (last24h[r.action] ?? 0) + 1;
  return {
    step: `${title}: comments (assistant_comment_replies)`,
    ok: enabled && !ch.comments_error,
    answer: {
      comments_enabled: enabled, comments_since: ch.comments_since, comments_checked_at: ch.comments_checked_at ?? null, posts_tracked: Object.keys(parseMediaCursor(ch.comments_cursor)).length,
      comments_error: ch.comments_error ?? null, comments_error_at: ch.comments_error_at ?? null, comments_failures: ch.comments_failures ?? 0, comments_backoff_until: ch.comments_backoff_until,
      handled_last_24h: last24h,
      latest: (rows ?? []).slice(0, 5).map((r) => ({ at: r.created_at, action: r.action, author: r.author_username ? `@${r.author_username}` : null, reason: r.reason })),
    },
  };
}
