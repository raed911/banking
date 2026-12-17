import "server-only";
import { createHmac } from "node:crypto";
import { loadCredentials } from "@/lib/integrations";

export const META_DEFAULT_VERSION = "v26.0";
/** Facebook Login permissions for Page + Instagram messaging. */
export const META_SCOPES = ["pages_show_list", "pages_messaging", "pages_manage_metadata", "pages_read_engagement", "instagram_basic", "instagram_manage_messages", "business_management"];

export type MetaCreds = { appId: string; appSecret: string; version: string; verifyToken: string };

/** VAYRO's Meta app (saved by the admin in Integrations). Server only — never send to a client or log. */
export async function metaCreds(): Promise<MetaCreds | null> {
  const c = await loadCredentials("meta", null);
  if (!c?.secrets.appSecret || !c.config.appId) return null;
  return { appId: c.config.appId, appSecret: c.secrets.appSecret, version: c.config.graphVersion || META_DEFAULT_VERSION, verifyToken: c.config.verifyToken ?? "" };
}

export class GraphError extends Error {
  constructor(message: string, public code?: number, public status?: number, public subcode?: number) { super(message); }
}

/** One Graph API call. appsecret_proof ties every token call to our app secret. */
export async function graph<T = Record<string, unknown>>(creds: MetaCreds, path: string, opts: { token?: string; method?: "GET" | "POST" | "DELETE"; params?: Record<string, string>; body?: unknown } = {}): Promise<T> {
  const url = new URL(`https://graph.facebook.com/${creds.version}/${path.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(opts.params ?? {})) url.searchParams.set(k, v);
  if (opts.token) {
    url.searchParams.set("access_token", opts.token);
    url.searchParams.set("appsecret_proof", createHmac("sha256", creds.appSecret).update(opts.token).digest("hex"));
  }
  const res = await fetch(url, {
    method: opts.method ?? "GET",
    headers: opts.body ? { "Content-Type": "application/json" } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; code?: number; error_subcode?: number } };
  if (!res.ok || json.error) throw new GraphError(json.error?.message ?? `graph_${res.status}`, json.error?.code, res.status, json.error?.error_subcode);
  return json;
}

export function oauthUrl(creds: MetaCreds, redirectUri: string, state: string) {
  const u = new URL(`https://www.facebook.com/${creds.version}/dialog/oauth`);
  u.searchParams.set("client_id", creds.appId);
  u.searchParams.set("redirect_uri", redirectUri);
  u.searchParams.set("state", state);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", META_SCOPES.join(","));
  return u.toString();
}

/** Code → long-lived user token (about 60 days; the page tokens obtained from it do not expire). */
export async function exchangeCode(creds: MetaCreds, code: string, redirectUri: string) {
  const short = await graph<{ access_token: string }>(creds, "oauth/access_token", { params: { client_id: creds.appId, client_secret: creds.appSecret, redirect_uri: redirectUri, code } });
  const long = await graph<{ access_token: string }>(creds, "oauth/access_token", { params: { grant_type: "fb_exchange_token", client_id: creds.appId, client_secret: creds.appSecret, fb_exchange_token: short.access_token } });
  return long.access_token;
}

export type MetaPage = { id: string; name: string; access_token: string; instagram_business_account?: { id: string; username?: string; name?: string } };

export async function listPages(creds: MetaCreds, userToken: string) {
  const r = await graph<{ data: MetaPage[] }>(creds, "me/accounts", { token: userToken, params: { fields: "id,name,access_token,instagram_business_account{id,username,name}", limit: "100" } });
  return r.data ?? [];
}

/** Receive this page's (and its Instagram account's) messages on our webhook. */
export async function subscribePage(creds: MetaCreds, pageId: string, pageToken: string) {
  await graph(creds, `${pageId}/subscribed_apps`, { token: pageToken, method: "POST", params: { subscribed_fields: "messages,messaging_postbacks,message_echoes" } });
}

export async function unsubscribePage(creds: MetaCreds, pageId: string, pageToken: string) {
  await graph(creds, `${pageId}/subscribed_apps`, { token: pageToken, method: "DELETE" }).catch(() => undefined);
}

/** A text reply in Messenger or Instagram (both through the page token). Meta allows it within 24 h of the person's last message. */
export async function sendText(creds: MetaCreds, pageToken: string, recipientId: string, text: string) {
  const r = await graph<{ message_id?: string }>(creds, "me/messages", { token: pageToken, method: "POST", body: { recipient: { id: recipientId }, messaging_type: "RESPONSE", message: { text: text.slice(0, 1900) } } });
  return r.message_id ?? null;
}

/** Display name of the person who wrote (best effort). */
export async function contactName(creds: MetaCreds, platform: "facebook" | "instagram", userId: string, pageToken: string) {
  try {
    if (platform === "facebook") {
      const r = await graph<{ first_name?: string; last_name?: string }>(creds, userId, { token: pageToken, params: { fields: "first_name,last_name" } });
      return [r.first_name, r.last_name].filter(Boolean).join(" ") || null;
    }
    const r = await graph<{ name?: string; username?: string }>(creds, userId, { token: pageToken, params: { fields: "name,username" } });
    return r.name || (r.username ? `@${r.username}` : null);
  } catch {
    return null;
  }
}

/** App-level webhook subscriptions (Messenger "page" + Instagram), so page events reach callbackUrl. Meta calls the webhook's GET to verify it. */
export async function subscribeAppWebhooks(creds: MetaCreds, callbackUrl: string) {
  const appToken = `${creds.appId}|${creds.appSecret}`;
  const objects: [string, string][] = [["page", "messages,messaging_postbacks,message_echoes"], ["instagram", "messages,messaging_postbacks"]];
  for (const [object, fields] of objects) {
    await graph(creds, `${creds.appId}/subscriptions`, { method: "POST", params: { access_token: appToken, object, callback_url: callbackUrl, verify_token: creds.verifyToken, fields, include_values: "true" } });
  }
}

/** Checks the App ID + App Secret pair with an app access token. */
export async function verifyApp(creds: MetaCreds) {
  const r = await graph<{ id: string; name?: string }>(creds, creds.appId, { params: { fields: "id,name", access_token: `${creds.appId}|${creds.appSecret}` } });
  return r.name ?? r.id;
}
