import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadCredentials } from "@/lib/integrations";
import { IgGraphError, igCreds, igGraph, type IgCreds } from "./graph";
import { IG_SALES_MODELS, type IgSalesModel } from "./core";
import {
  MAX_PER_RUN, MEDIA_PER_POLL, POLL_EVERY_MS, commentsToTake, dueAt, hasLink, mayAnswer, parseCommentDecision, parseComments, parsePosts,
  privateReplyOpen, stopsCommentReplies, type IgComment, type IgPost,
} from "./comments-core";
import { COMMENT_SCHEMA, commentMessage, commentSystemPrompt } from "./prompt";
import { salesFactsFromDb } from "./server";

// Comment replies on VAYRO's own Instagram posts (vayrocard.company), run by the 2-minute ig-sales cron with the
// «Vayro studio» system token. Switch: ig_sales_settings.comments_enabled. Every comment is answered at most once, a few
// minutes after it was written, one at a time, with a gap between answers and an hourly cap (calm, never a burst).

type CommentSettings = { enabled: boolean; model: string; comments_enabled: boolean; comments_hourly_cap: number; comments_last_polled_at: string | null };
export type CommentRunResult = { ok: boolean; skipped?: string; taken?: number; answered?: number; outcome?: string };

/** Reads the newest posts' comments and stores the new ones (status 'new', answered later). */
async function takeNewComments(ig: IgCreds, deadline: number): Promise<number> {
  const db = createAdminClient();
  const posts = parsePosts(await igGraph(ig, `${ig.igUserId}/media`, { params: { fields: "id,caption,permalink,timestamp,comments_count", limit: String(MEDIA_PER_POLL) } }));
  const me = await igGraph<{ username?: string }>(ig, ig.igUserId, { params: { fields: "username" } }).catch(() => ({ username: undefined }));
  const ours = { id: ig.igUserId, username: me.username ?? "vayrocard.company" };
  const found: { c: IgComment; post: IgPost }[] = [];
  for (const post of posts.filter((p) => p.comments > 0)) {
    if (Date.now() > deadline) break;
    const r = await igGraph(ig, `${post.id}/comments`, { params: { fields: "id,text,timestamp,username,from{id,username},replies{username,from{id}}", limit: "50" } }).catch(() => null);
    if (r) for (const c of parseComments(r, post.id, ours)) found.push({ c, post });
  }
  if (!found.length) return 0;
  const { data: known } = await db.from("ig_comment_replies").select("comment_id").in("comment_id", found.map((f) => f.c.id));
  const take = new Set(commentsToTake(found.map((f) => f.c), new Set((known ?? []).map((k) => k.comment_id))).map((c) => c.id));
  const rows = found.filter((f) => take.has(f.c.id)).map(({ c, post }) => ({
    comment_id: c.id, media_id: post.id, media_caption: post.caption, media_permalink: post.permalink,
    username: c.username, from_id: c.fromId, text: c.text, commented_at: c.at, due_at: dueAt(c.id, c.at),
  }));
  if (!rows.length) return 0;
  const { error } = await db.from("ig_comment_replies").upsert(rows, { onConflict: "comment_id", ignoreDuplicates: true });
  return error ? 0 : rows.length;
}

async function decide(apiKey: string, model: IgSalesModel, facts: string, c: { username: string | null; text: string; commented_at: string }, caption: string) {
  const client = new Anthropic({ apiKey, timeout: 30_000, maxRetries: 1 });
  const res = await client.beta.messages.create({
    model,
    max_tokens: 2000,
    ...(model === "claude-haiku-5-5" ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }),
    output_config: { effort: "low", format: { type: "json_schema", schema: COMMENT_SCHEMA as unknown as Record<string, unknown> } },
    cache_control: { type: "ephemeral" },
    system: [{ type: "text", text: commentSystemPrompt(facts) }],
    messages: [{ role: "user", content: commentMessage({ username: c.username, text: c.text, at: c.commented_at }, { caption }) }],
  });
  const inputTokens = (res.usage.input_tokens ?? 0) + (res.usage.cache_read_input_tokens ?? 0) + (res.usage.cache_creation_input_tokens ?? 0);
  if (res.stop_reason === "refusal") return { d: { action: "handoff" as const, publicReply: "", privateMessage: "", reason: "model_refusal" }, inputTokens, outputTokens: res.usage.output_tokens ?? 0 };
  const text = res.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text).join("\n");
  return { d: parseCommentDecision(text), inputTokens, outputTokens: res.usage.output_tokens ?? 0 };
}

/**
 * One run: reads the comments (every few minutes), then answers at most one due comment if the pacing allows it.
 * A Graph refusal that means the account cannot answer (token, permission, block, limit) switches the replies off.
 */
export async function runIgComments(deadline: number): Promise<CommentRunResult> {
  const db = createAdminClient();
  const { data: s } = await db.from("ig_sales_settings").select("enabled, model, comments_enabled, comments_hourly_cap, comments_last_polled_at").eq("id", true).maybeSingle<CommentSettings>();
  if (!s?.comments_enabled) return { ok: true, skipped: "disabled" };
  if (Date.now() > deadline - 5_000) return { ok: true, skipped: "no_time" };
  const [ig, ai] = await Promise.all([igCreds(), loadCredentials("anthropic", null)]);
  if (!ig) return { ok: true, skipped: "instagram_not_configured" };

  let taken = 0;
  if (!s.comments_last_polled_at || Date.now() - Date.parse(s.comments_last_polled_at) >= POLL_EVERY_MS) {
    await db.from("ig_sales_settings").update({ comments_last_polled_at: new Date().toISOString() }).eq("id", true);
    try {
      taken = await takeNewComments(ig, deadline - 20_000);
      await db.from("ig_sales_settings").update({ comments_last_error: null }).eq("id", true);
    } catch (e) {
      const msg = e instanceof IgGraphError ? e.detail : "instagram_unavailable";
      await db.from("ig_sales_settings").update({ comments_last_error: `read: ${msg}`.slice(0, 500) }).eq("id", true);
      if (e instanceof IgGraphError && stopsCommentReplies(e.code)) {
        await db.from("ig_sales_settings").update({ comments_enabled: false }).eq("id", true);
        return { ok: false, skipped: "stopped" };
      }
      return { ok: false, skipped: "instagram_error" };
    }
  }

  const apiKey = ai?.secrets.apiKey;
  if (!apiKey || Date.now() > deadline - 22_000) return { ok: true, taken, answered: 0 };
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  const [{ count: lastHour }, { data: last }] = await Promise.all([
    db.from("ig_comment_replies").select("comment_id", { count: "exact", head: true }).eq("status", "replied").gte("replied_at", hourAgo),
    db.from("ig_comment_replies").select("replied_at").eq("status", "replied").order("replied_at", { ascending: false }).limit(1),
  ]);
  const pace = mayAnswer({ answeredLastHour: lastHour ?? 0, hourlyCap: s.comments_hourly_cap, lastAnsweredAt: last?.[0]?.replied_at ?? null });
  if (!pace.ok) return { ok: true, taken, answered: 0, outcome: pace.reason };

  const { data: due } = await db.from("ig_comment_replies").select("comment_id, media_caption, username, text, commented_at")
    .eq("status", "new").lte("due_at", new Date().toISOString()).order("commented_at", { ascending: false }).limit(MAX_PER_RUN);
  let answered = 0, outcome: string | undefined;
  for (const c of due ?? []) {
    // claimed first: one answer per comment, even with two runs at once
    const { data: claimed } = await db.from("ig_comment_replies").update({ status: "working", decided_at: new Date().toISOString() }).eq("comment_id", c.comment_id).eq("status", "new").select("comment_id").maybeSingle();
    if (!claimed) continue;
    const model = (IG_SALES_MODELS as readonly string[]).includes(s.model) ? (s.model as IgSalesModel) : "claude-sonnet-5-5";
    const { data: callId } = await db.rpc("ig_sales_take_call", { p_thread: null as unknown as string /* no DM thread: a comment */, p_model: model });
    if (!callId) { await db.from("ig_comment_replies").update({ status: "new" }).eq("comment_id", c.comment_id); return { ok: true, taken, answered, outcome: "ai_cap" }; }
    let r;
    try {
      r = await decide(apiKey, model, await salesFactsFromDb(), c, c.media_caption ?? "");
      await db.from("ig_sales_calls").update({ input_tokens: r.inputTokens, output_tokens: r.outputTokens, ok: true }).eq("id", callId);
    } catch (e) {
      await db.from("ig_sales_calls").update({ ok: false }).eq("id", callId);
      await db.from("ig_comment_replies").update({ status: "new" }).eq("comment_id", c.comment_id);
      await db.from("system_logs").insert({ level: "error", source: "ig-comments", message: "decision failed", context: { comment_id: c.comment_id, error: e instanceof Anthropic.APIError ? `anthropic_${e.status}` : "error" } });
      return { ok: false, taken, answered, outcome: "ai_error" };
    }
    const d = r.d;
    // a link never goes in a public reply; a reply that has one is left for Raed
    if (d.action !== "reply" || hasLink(d.publicReply)) {
      const status = d.action === "skip" ? "skipped" : "needs_raed";
      await db.from("ig_comment_replies").update({ status, reason: (d.action === "reply" ? "link in public reply" : d.reason) || null, model, public_reply: d.publicReply || null, private_reply: d.privateMessage || null }).eq("comment_id", c.comment_id);
      outcome = status;
      continue;
    }
    const at = new Date().toISOString();
    let publicId: string | null = null, privateId: string | null = null, error: string | null = null;
    try {
      if (d.publicReply) publicId = (await igGraph<{ id?: string }>(ig, `${c.comment_id}/replies`, { method: "POST", body: { message: d.publicReply } })).id ?? null;
    } catch (e) {
      const reason = e instanceof IgGraphError ? e.detail : "send_failed";
      await db.from("ig_comment_replies").update({ status: "failed", error: `public: ${reason}`.slice(0, 500), model, public_reply: d.publicReply, private_reply: d.privateMessage || null }).eq("comment_id", c.comment_id);
      await db.from("system_logs").insert({ level: "error", source: "ig-comments", message: "public reply failed", context: { comment_id: c.comment_id, code: e instanceof IgGraphError ? e.code ?? null : null } });
      if (e instanceof IgGraphError && stopsCommentReplies(e.code)) {
        await db.from("ig_sales_settings").update({ comments_enabled: false, comments_last_error: `stopped: ${reason}`.slice(0, 500) }).eq("id", true);
        return { ok: false, taken, answered, outcome: "stopped" };
      }
      return { ok: false, taken, answered, outcome: "public_failed" };
    }
    if (d.privateMessage && privateReplyOpen(c.commented_at)) {
      try {
        privateId = (await igGraph<{ message_id?: string }>(ig, `${ig.igUserId}/messages`, { method: "POST", body: { recipient: { comment_id: c.comment_id }, message: { text: d.privateMessage } } })).message_id ?? null;
      } catch (e) {
        error = `private: ${e instanceof IgGraphError ? e.detail : "send_failed"}`.slice(0, 500);
      }
    }
    await db.from("ig_comment_replies").update({
      status: "replied", replied_at: at, model, reason: d.reason || null, error,
      public_reply: d.publicReply || null, public_reply_id: publicId, private_reply: d.privateMessage || null, private_message_id: privateId,
    }).eq("comment_id", c.comment_id);
    await db.from("audit_logs").insert({ merchant_id: null, actor_id: null, actor_type: "system", action: "ig_comments.replied", entity_type: "ig_comment", entity_id: c.comment_id, details: { private: !!privateId } });
    answered++;
    outcome = "replied";
  }
  return { ok: true, taken, answered, outcome };
}
