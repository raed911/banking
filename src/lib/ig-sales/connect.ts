import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadCredentials } from "@/lib/integrations";
import { IG_GRAPH_VERSION, VAYRO_IG_USER_ID } from "./core";
import { retryDraft } from "./server";
import { queueSummary } from "./publish-core";
import { IG_WEBHOOK_PATH, VAYRO_IG_APP_ID, WEBHOOK_POLL_GAP_MS, formatReport, linkedPage, redact, scrub, type ReportStep } from "./webhook";

export type IgConnection = { igUserId: string; token: string; appId: string; appSecret: string | null; verifyToken: string | null };

/** Everything stored for VAYRO's Instagram (Integrations). SERVER ONLY: never log or return the token or the secret. */
export async function igConnection(): Promise<IgConnection | null> {
  const c = await loadCredentials("instagram_vayro", null);
  if (!c?.secrets.accessToken) return null;
  return { igUserId: c.config.igUserId || VAYRO_IG_USER_ID, token: c.secrets.accessToken, appId: c.config.appId || VAYRO_IG_APP_ID, appSecret: c.secrets.appSecret || null, verifyToken: c.config.verifyToken || null };
}

type Call = { method?: "GET" | "POST"; params?: Record<string, string>; token?: string };
type GraphResult = { ok: boolean; status: number; json: unknown };
export type GraphFn = (path: string, call?: Call) => Promise<GraphResult>;

/** One Graph call that never throws: the raw answer comes back to be shown. A token goes in the Authorization header. */
const graph: GraphFn = async (path, call = {}) => {
  const url = new URL(`https://graph.facebook.com/${IG_GRAPH_VERSION}/${path.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(call.params ?? {})) url.searchParams.set(k, v);
  try {
    const res = await fetch(url, { method: call.method ?? "GET", headers: call.token ? { Authorization: `Bearer ${call.token}` } : {}, signal: AbortSignal.timeout(12_000), cache: "no-store" });
    const json = await res.json().catch(() => ({ error: { message: `not json (http ${res.status})` } }));
    return { ok: res.ok && !(json as { error?: unknown })?.error, status: res.status, json };
  } catch (e) {
    // never the URL (it can carry a token)
    return { ok: false, status: 0, json: { error: { message: e instanceof Error && e.name === "TimeoutError" ? "timeout" : "network_error" } } };
  }
};

type PageRow = { id?: string; name?: string; access_token?: string; tasks?: string[]; instagram_business_account?: { id?: string; username?: string } | null };

async function findPage(c: IgConnection, g: GraphFn) {
  const r = await g("me/accounts", { token: c.token, params: { fields: "id,name,tasks,access_token,instagram_business_account{id,username}", limit: "100" } });
  const pages = (((r.json as { data?: PageRow[] })?.data) ?? []) as PageRow[];
  return { r, pages, page: r.ok ? linkedPage(pages, c.igUserId) : null };
}

/**
 * «ربط الاستقبال»: asks Meta to deliver this account's messages to the app. Tries both ways that exist and reports
 * the exact answer of each: the Instagram account itself, then the Facebook Page it is linked to (with that Page's token).
 */
export async function subscribeIgWebhook(c: IgConnection, g: GraphFn = graph): Promise<{ ok: boolean; report: string }> {
  const steps: ReportStep[] = [];
  const secrets: (string | null | undefined)[] = [c.token, c.appSecret];
  const add = (step: string, r: GraphResult) => { steps.push({ step: `${step} (http ${r.status})`, ok: r.ok, answer: scrub(r.json, secrets) }); return r.ok; };

  const direct = add(`POST /${c.igUserId}/subscribed_apps?subscribed_fields=messages (Instagram account)`, await g(`${c.igUserId}/subscribed_apps`, { method: "POST", token: c.token, params: { subscribed_fields: "messages" } }));
  const { r, pages, page } = await findPage(c, g);
  secrets.push(...pages.map((p) => p.access_token));
  steps.push({ step: `GET /me/accounts (http ${r.status})`, ok: r.ok && !!page, answer: r.ok ? { pages: pages.map((p) => ({ id: p.id, name: p.name, tasks: p.tasks, instagram_business_account: p.instagram_business_account ?? null })), linked_page: page?.id ?? null } : scrub(r.json, secrets) });
  let viaPage = false;
  if (page?.id && page.access_token) {
    viaPage = add(`POST /${page.id}/subscribed_apps?subscribed_fields=messages (Facebook Page, page token)`, await g(`${page.id}/subscribed_apps`, { method: "POST", token: page.access_token, params: { subscribed_fields: "messages" } }));
    add(`GET /${page.id}/subscribed_apps`, await g(`${page.id}/subscribed_apps`, { token: page.access_token }));
  } else if (r.ok) {
    steps.push({ step: "Facebook Page subscription", ok: false, answer: page ? "the token gives no page access token for the linked Page" : "no Page managed by this token is linked to the Instagram account" });
  }
  const ok = direct || viaPage;
  steps.push({ step: "result", ok, answer: ok ? `subscribed through: ${[direct ? "instagram account" : null, viaPage ? "facebook page" : null].filter(Boolean).join(" + ")}` : "no subscription could be made" });
  return { ok, report: redact(formatReport("ig-sales subscribe", steps), secrets) };
}

/** What debug_token says about a token (never the token itself). */
function tokenFacts(c: IgConnection) {
  return (j: unknown) => {
    const d = ((j as { data?: Record<string, unknown> })?.data ?? {}) as Record<string, unknown>;
    return { type: d.type, app_id: d.app_id, application: d.application, is_valid: d.is_valid, expires_at: d.expires_at, data_access_expires_at: d.data_access_expires_at, user_id: d.user_id, profile_id: d.profile_id, scopes: d.scopes, granular_scopes: d.granular_scopes, error: d.error, app_matches_setting: String(d.app_id ?? "") === c.appId };
  };
}

/** The permissions in a debug_token answer. */
function tokenScopes(j: unknown): string[] {
  const scopes = ((j as { data?: { scopes?: unknown } })?.data?.scopes);
  return Array.isArray(scopes) ? scopes.filter((x): x is string => typeof x === "string") : [];
}

/**
 * «تشخيص»: read-only picture of the connection, as copyable text. Shows the token's type, app and permissions, the
 * linked Page, who is subscribed, the app's webhook subscriptions and the last refused send; for the Reels: whether the
 * token may publish (instagram_content_publish), the account's publishing quota and the queue. Never the token itself.
 */
export async function diagnoseIg(c: IgConnection, callbackUrl: string, g: GraphFn = graph): Promise<string> {
  const steps: ReportStep[] = [];
  const secrets: (string | null | undefined)[] = [c.token, c.appSecret, c.verifyToken];
  const add = (step: string, r: GraphResult, pick?: (j: unknown) => unknown) => { steps.push({ step: `${step} (http ${r.status})`, ok: r.ok, answer: scrub(r.ok && pick ? pick(r.json) : r.json, secrets) }); return r; };
  const appToken = c.appSecret ? `${c.appId}|${c.appSecret}` : null;

  steps.push({ step: "stored settings", ok: !!c.appSecret && !!c.verifyToken, answer: { ig_user_id: c.igUserId, app_id: c.appId, app_secret_saved: !!c.appSecret, verify_token_saved: !!c.verifyToken, callback_url: callbackUrl, graph_version: IG_GRAPH_VERSION } });

  // the token: with the app secret Meta tells everything about it; without, only what the token can say about itself
  const dbg = add(`GET /debug_token (${appToken ? "app token" : "the token itself: save the App Secret for the full answer"})`,
    await g("debug_token", { params: { input_token: c.token, access_token: appToken ?? c.token } }), tokenFacts(c));
  if (!dbg.ok) add("GET /me/permissions", await g("me/permissions", { token: c.token }));
  add("GET /me?fields=id,name", await g("me", { token: c.token, params: { fields: "id,name" } }));
  add(`GET /${c.igUserId}?fields=id,username`, await g(c.igUserId, { token: c.token, params: { fields: "id,username" } }));

  const { r, pages, page } = await findPage(c, g);
  secrets.push(...pages.map((p) => p.access_token));
  steps.push({ step: `GET /me/accounts: linked Facebook Page (http ${r.status})`, ok: r.ok && !!page, answer: r.ok ? { pages: pages.map((p) => ({ id: p.id, name: p.name, tasks: p.tasks, has_page_token: !!p.access_token, instagram_business_account: p.instagram_business_account ?? null })), linked_page: page?.id ?? null } : scrub(r.json, secrets) });
  if (page?.id && page.access_token) add(`GET /${page.id}/subscribed_apps (page token)`, await g(`${page.id}/subscribed_apps`, { token: page.access_token }));
  add(`GET /${c.igUserId}/subscribed_apps (Instagram account)`, await g(`${c.igUserId}/subscribed_apps`, { token: c.token }));
  if (appToken) add(`GET /${c.appId}/subscriptions (webhooks of the app)`, await g(`${c.appId}/subscriptions`, { params: { access_token: appToken } }));
  else steps.push({ step: "webhooks of the app", ok: false, answer: "needs the App Secret (Integrations)" });

  // Reels (ig_publish_queue): what the token says about itself, whether it may publish, the account's publishing quota
  const self = appToken
    ? add("GET /debug_token (the token itself, for publishing)", await g("debug_token", { params: { input_token: c.token, access_token: c.token } }), tokenFacts(c))
    : dbg;
  const canPublish = tokenScopes(self.json).includes("instagram_content_publish");
  steps.push({ step: `instagram_content_publish: ${self.ok ? (canPublish ? "yes" : "no") : "unknown"}`, ok: self.ok && canPublish,
    answer: self.ok ? (canPublish ? "the token may publish Reels" : "the token may NOT publish Reels: replace it with one that has instagram_content_publish") : "the token could not describe itself (see debug_token above)" });
  add(`GET /${c.igUserId}/content_publishing_limit?fields=quota_usage,config`, await g(`${c.igUserId}/content_publishing_limit`, { token: c.token, params: { fields: "quota_usage,config" } }));

  const db = createAdminClient();
  const [{ data: failed }, { data: settings }, { data: logs }, queue] = await Promise.all([
    db.from("ig_sales_drafts").select("error, status, created_at, sent_at, thread_id").not("error", "is", null).order("created_at", { ascending: false }).limit(3),
    db.from("ig_sales_settings").select("enabled, mode, last_polled_at, last_poll_error, last_webhook_at").eq("id", true).maybeSingle(),
    db.from("system_logs").select("level, message, created_at").eq("source", "ig_sales.webhook").order("created_at", { ascending: false }).limit(5),
    db.from("ig_publish_queue").select("name, status, publish_at, started_at, published_at, permalink, error, attempts, container_id, updated_at").order("publish_at", { ascending: false }).limit(1000),
  ]);
  steps.push({ step: "last refused sends (stored draft errors)", ok: !failed?.length, answer: failed?.length ? failed : "none" });
  steps.push({ step: "webhook deliveries received", ok: !!settings?.last_webhook_at, answer: { last_webhook_at: settings?.last_webhook_at ?? null, recent: logs ?? [] } });
  steps.push({ step: "assistant", ok: true, answer: settings ?? null });
  steps.push({ step: "reels queue (ig_publish_queue)", ok: !queue.error, answer: queue.error ? `not readable: ${queue.error.message}` : scrub(queueSummary(queue.data ?? [], Date.now()), secrets) });
  return redact(formatReport("ig-sales diagnosis", steps), secrets);
}

/** Takes the right to start a webhook-triggered read (one per WEBHOOK_POLL_GAP_MS). False: another read just started. */
export async function claimWebhookPoll(now = Date.now()): Promise<boolean> {
  const db = createAdminClient();
  const edge = new Date(now - WEBHOOK_POLL_GAP_MS).toISOString();
  const { data } = await db.from("ig_sales_settings").update({ webhook_poll_at: new Date(now).toISOString() }).eq("id", true).or(`webhook_poll_at.is.null,webhook_poll_at.lt."${edge}"`).select("id").maybeSingle();
  return !!data;
}

/** Keeps the last diagnosis (already free of tokens) so it can be read later, from the page or by SQL. */
export async function saveDiagnosis(report: string) {
  await createAdminClient().from("ig_sales_settings").update({ last_diagnosis: report.slice(0, 60_000), last_diagnosis_at: new Date().toISOString() }).eq("id", true);
}

/**
 * Admin requests written in the database, run by the 2-minute cron instead of a read (the next read comes 2 minutes later):
 * connect_requested_at → «ربط الاستقبال», retry_draft_id → one more try to send that draft,
 * diagnose_requested_at newer than the last report → «تشخيص». Each request is taken before it runs, so it runs once.
 * The outcome goes to last_diagnosis. True when something ran.
 */
export async function runAdminRequests(origin: string): Promise<boolean> {
  const db = createAdminClient();
  const { data: s } = await db.from("ig_sales_settings").select("connect_requested_at, retry_draft_id, diagnose_requested_at, last_diagnosis_at").eq("id", true).maybeSingle();
  if (!s) return false;
  const asked = s.diagnose_requested_at ? Date.parse(s.diagnose_requested_at) : NaN;
  const diagnose = Number.isFinite(asked) && !(s.last_diagnosis_at && Date.parse(s.last_diagnosis_at) >= asked);
  if (!s.connect_requested_at && !s.retry_draft_id && !diagnose) return false;
  const c = await igConnection();
  const parts: string[] = [];
  if (s.connect_requested_at) {
    const { data: took } = await db.from("ig_sales_settings").update({ connect_requested_at: null }).eq("id", true).not("connect_requested_at", "is", null).select("id").maybeSingle();
    if (took) parts.push(c ? (await subscribeIgWebhook(c)).report : "ig-sales subscribe: Instagram VAYRO is not configured (Integrations)");
  }
  if (s.retry_draft_id) {
    const { data: took } = await db.from("ig_sales_settings").update({ retry_draft_id: null }).eq("id", true).eq("retry_draft_id", s.retry_draft_id).select("id").maybeSingle();
    if (took) parts.push(await retryDraft(s.retry_draft_id));
  }
  if (diagnose) parts.push(c ? await diagnoseIg(c, `${origin}${IG_WEBHOOK_PATH}`) : "ig-sales diagnosis: Instagram VAYRO is not configured (Integrations)");
  if (!parts.length) return false;
  await saveDiagnosis(parts.join("\n\n==========\n\n"));
  return true;
}
