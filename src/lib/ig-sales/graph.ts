import "server-only";
import { loadCredentials } from "@/lib/integrations";
import { IG_GRAPH_VERSION, VAYRO_IG_USER_ID } from "./core";
import { VAYRO_IG_APP_ID } from "./webhook";

// The «Vayro studio» app's system user token (vayro-bot), with nothing else: no database, no image library, so the
// merchant assistant (poller, webhook) can use it without loading the sales assistant. server.ts re-exports all of it.

/** `igUserId`: the Instagram account the calls are made for. `appId`: the app the token belongs to («Vayro studio»). */
export type IgCreds = { igUserId: string; token: string; appId?: string };

/** The «Vayro studio» Instagram token (Integrations). SERVER ONLY — never log or return it. */
export async function igCreds(): Promise<IgCreds | null> {
  const c = await loadCredentials("instagram_vayro", null);
  if (!c?.secrets.accessToken) return null;
  return { igUserId: c.config.igUserId || VAYRO_IG_USER_ID, token: c.secrets.accessToken, appId: c.config.appId || VAYRO_IG_APP_ID };
}

export class IgGraphError extends Error {
  constructor(message: string, public code?: number, public status?: number, public subcode?: number) { super(message); }
  /** The message with Instagram's raw error code and subcode, as kept on a draft that could not be sent. */
  get detail() {
    return `${this.message} [code ${this.code ?? "?"}, subcode ${this.subcode ?? "none"}, http ${this.status ?? "?"}]`.slice(0, 500);
  }
}

/**
 * One Graph call with the Instagram token (the token goes in the Authorization header, never in a logged URL).
 * `timeoutMs`: how long to wait for Meta's answer (15 s by default).
 */
export async function igGraph<T = Record<string, unknown>>(creds: IgCreds, path: string, opts: { method?: "GET" | "POST"; params?: Record<string, string>; body?: unknown; timeoutMs?: number } = {}): Promise<T> {
  const url = new URL(`https://graph.facebook.com/${IG_GRAPH_VERSION}/${path.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(opts.params ?? {})) url.searchParams.set(k, v);
  const res = await fetch(url, {
    method: opts.method ?? "GET",
    headers: { Authorization: `Bearer ${creds.token}`, ...(opts.body ? { "Content-Type": "application/json" } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; code?: number; error_subcode?: number } };
  if (!res.ok || json.error) throw new IgGraphError((json.error?.message ?? `graph_${res.status}`).slice(0, 300), json.error?.code, res.status, json.error?.error_subcode);
  return json;
}

/** Sends one text to a person on the Instagram account `creds.igUserId` (within 24 h of their last message). */
export async function sendIgText(creds: IgCreds, recipientId: string, text: string) {
  const r = await igGraph<{ message_id?: string }>(creds, `${creds.igUserId}/messages`, { method: "POST", body: { recipient: { id: recipientId }, message: { text: text.slice(0, 1000) } } });
  return r.message_id ?? null;
}
