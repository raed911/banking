import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadCredentials } from "@/lib/integrations";
import {
  HISTORY_LIMIT, IG_GRAPH_VERSION, IG_SALES_MODELS, VAYRO_IG_USER_ID, conversationChanged, lastCustomerMessageAt, needsDraft,
  parseConversations, parseDraftOutput, parseMessages, unansweredCustomerMessages, windowRemainingMs, type IgMessage, type IgSalesModel,
} from "./core";
import { DRAFT_SCHEMA, salesFacts, salesSystemPrompt, transcript } from "./prompt";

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
  constructor(message: string, public code?: number, public status?: number) { super(message); }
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
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; code?: number } };
  if (!res.ok || json.error) throw new IgGraphError((json.error?.message ?? `graph_${res.status}`).slice(0, 300), json.error?.code, res.status);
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
  const r = await igGraph(creds, conversationId, { params: { fields: `messages.limit(${HISTORY_LIMIT}){id,message,from,created_time}` } });
  return parseMessages(r, creds.igUserId).slice(-HISTORY_LIMIT);
}

type Settings = { enabled: boolean; mode: string; model: string; hourly_cap: number; daily_cap: number };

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
    siteUrl: "https://vayrocard.company",
  });
}

/** Asks Claude for one draft. Never sends anything. */
async function writeDraft(apiKey: string, model: IgSalesModel, facts: string, messages: IgMessage[]) {
  const client = new Anthropic({ apiKey, timeout: 40_000, maxRetries: 1 });
  const res = await client.beta.messages.create({
    model,
    max_tokens: 4000,
    ...(model === "claude-haiku-5-5" ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }),
    output_config: { effort: "medium", format: { type: "json_schema", schema: DRAFT_SCHEMA as unknown as Record<string, unknown> } },
    cache_control: { type: "ephemeral" },
    system: [{ type: "text", text: salesSystemPrompt(facts) }],
    messages: [{ role: "user", content: transcript(messages) }],
  });
  const inputTokens = (res.usage.input_tokens ?? 0) + (res.usage.cache_read_input_tokens ?? 0) + (res.usage.cache_creation_input_tokens ?? 0);
  const outputTokens = res.usage.output_tokens ?? 0;
  if (res.stop_reason === "refusal") return { out: { reply: "", handoff: true, reason: "model_refusal" }, inputTokens, outputTokens, refused: true };
  const text = res.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text).join("\n");
  return { out: parseDraftOutput(text), inputTokens, outputTokens, refused: false };
}

export type PollResult = { ok: boolean; skipped?: string; conversations?: number; read?: number; drafts?: number; capped?: boolean; errors?: number };

/**
 * One poller run: read recent conversations, refresh the changed ones, write at most a few drafts.
 * Trial mode: drafts only — this function never calls the Instagram send endpoint.
 */
export async function pollIgSales(): Promise<PollResult> {
  const started = Date.now();
  const db = createAdminClient();
  const { data: settings } = await db.from("ig_sales_settings").select("enabled, mode, model, hourly_cap, daily_cap").eq("id", true).maybeSingle<Settings>();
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
  const { data: known } = await db.from("ig_sales_threads").select("id, conversation_id, status, last_handled_message_id, conversation_updated_at").in("conversation_id", conversations.map((c) => c.id));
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
      messages: messages.map((m) => ({ ...m, text: m.text.slice(0, 2000) })),
      last_message_id: last?.id ?? null, last_message_at: last?.at ?? null, last_customer_message_at: lastCustomerMessageAt(messages),
    };
    const prev = byConv.get(conv.id);
    const { data: thread } = prev
      ? await db.from("ig_sales_threads").update(row).eq("id", prev.id).select("id, status, last_handled_message_id").single()
      : await db.from("ig_sales_threads").upsert(row, { onConflict: "conversation_id" }).select("id, status, last_handled_message_id").single();
    if (!thread) { errors++; continue; }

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
      const r = await writeDraft(apiKey, model, facts, messages);
      await db.from("ig_sales_calls").update({ input_tokens: r.inputTokens, output_tokens: r.outputTokens, ok: !r.refused }).eq("id", callId);
      const answered = unansweredCustomerMessages(messages);
      await db.from("ig_sales_drafts").update({ status: "superseded" }).eq("thread_id", thread.id).eq("status", "pending");
      if (r.out.reply) {
        await db.from("ig_sales_drafts").insert({
          thread_id: thread.id, answers_message_ids: answered.map((m) => m.id), answers_text: answered.map((m) => m.text).join("\n").slice(0, 4000),
          draft_text: r.out.reply.slice(0, 2000), handoff: r.out.handoff, handoff_reason: r.out.reason?.slice(0, 300) || null,
          model, input_tokens: r.inputTokens, output_tokens: r.outputTokens,
        });
      }
      await db.from("ig_sales_threads").update({
        last_handled_message_id: last!.id, conversation_updated_at: conv.updatedTime,
        ...(r.out.handoff ? { status: "needs_raed" as const, handoff_reason: (r.out.reason || "handoff").slice(0, 300) } : {}),
      }).eq("id", thread.id);
      drafts++;
    } catch (e) {
      errors++;
      await db.from("ig_sales_calls").update({ ok: false }).eq("id", callId);
      await db.from("system_logs").insert({ level: "error", source: "ig-sales", message: "draft failed", context: { thread_id: thread.id, error: e instanceof Anthropic.APIError ? `anthropic_${e.status}` : "error" } });
    }
  }
  await db.from("ig_sales_settings").update({ last_polled_at: new Date().toISOString(), last_poll_error: null }).eq("id", true);
  return { ok: true, conversations: conversations.length, read, drafts, capped, errors };
}

/** Sends one text to a customer on VAYRO's Instagram. Only called by the admin's «إرسال» button. */
export async function sendIgText(creds: IgCreds, recipientId: string, text: string) {
  const r = await igGraph<{ message_id?: string }>(creds, `${creds.igUserId}/messages`, { method: "POST", body: { recipient: { id: recipientId }, message: { text: text.slice(0, 1000) } } });
  return r.message_id ?? null;
}
