// Which token a channel goes through. By default its own page token (the merchant connected the page through VAYRO's
// merchant Meta app). For an Instagram channel the platform owner may set token_source = 'vayro_system' in SQL: the
// channel then goes through VAYRO's system user token (vayro-bot of the «Vayro studio» app, Integrations
// 'instagram_vayro'), on the Instagram account itself, for DMs and for comments. Pure, no I/O.

import { CONVERSATION_FIELDS, parseSubscribedApps, type SubscribedApps } from "./poll-core";

export const TOKEN_SOURCES = ["page", "vayro_system"] as const;
export type TokenSource = (typeof TOKEN_SOURCES)[number];

type Channel = { platform: string; token_source?: string | null };
type ChannelIds = Channel & { external_id: string; page_id: string };

/** The token a channel's messages and comments go through. vayro_system counts for Instagram channels only. */
export function tokenSourceOf(ch: Channel): TokenSource {
  return ch.platform === "instagram" && ch.token_source === "vayro_system" ? "vayro_system" : "page";
}

export const usesSystemToken = (ch: Channel) => tokenSourceOf(ch) === "vayro_system";

/** The poller can read a channel with a page token, or an Instagram channel on VAYRO's system token (its page token is not needed). */
export function pollableChannel(ch: Channel & { token_ciphertext?: string | null }): boolean {
  return usesSystemToken(ch) || !!ch.token_ciphertext;
}

/** The ids that are the business itself in Graph payloads: the page and its Instagram account; on the system token, the Instagram account only. */
export function ourAccountIds(ch: ChannelIds): string[] {
  return usesSystemToken(ch) ? [ch.external_id] : [ch.external_id, ch.page_id];
}

/** The fields ig-sales listConversations asks the Instagram account for (the conversation id always comes back). */
export const SYSTEM_CONVERSATION_FIELDS = "updated_time,participants";

/**
 * One page of the conversation list: through the Facebook Page with the page token, or (system token) through the
 * Instagram account itself, exactly as ig-sales listConversations reads VAYRO's own account.
 */
export function conversationListRequest(ch: ChannelIds, after: string | null): { path: string; params: Record<string, string> } {
  const next: Record<string, string> = after ? { after } : {};
  if (usesSystemToken(ch)) return { path: `${ch.external_id}/conversations`, params: { platform: "instagram", fields: SYSTEM_CONVERSATION_FIELDS, limit: "25", ...next } };
  return { path: `${ch.page_id}/conversations`, params: { platform: ch.platform === "instagram" ? "instagram" : "messenger", fields: CONVERSATION_FIELDS, limit: "25", ...next } };
}

/**
 * Where the app's subscription for messages is checked and made: the Facebook Page (page token; the fields of the
 * connect flow), or the Instagram account (system token; `messages`, like subscribeIgWebhook). `key` groups the
 * channels sharing one subscription within a run.
 */
export function subscriptionTarget(ch: ChannelIds): { path: string; key: string; fields: string } {
  return usesSystemToken(ch)
    ? { path: `${ch.external_id}/subscribed_apps`, key: `ig:${ch.external_id}`, fields: "messages" }
    : { path: `${ch.page_id}/subscribed_apps`, key: ch.page_id, fields: "messages,messaging_postbacks,message_echoes" };
}

/**
 * `GET /{ig-user-id}/subscribed_apps` with the system token. The app is found by its id; when the listing names no
 * app at all, it describes the calling app's own subscription.
 */
export function parseAccountSubscribedApps(payload: unknown, appId: string | null | undefined): SubscribedApps {
  const parsed = parseSubscribedApps(payload, appId ?? "");
  if (parsed.ours || parsed.apps.some((a) => a.id)) return parsed;
  const own = parsed.apps[0];
  return own ? { ours: true, messages: own.fields.includes("messages"), fields: own.fields, apps: parsed.apps } : parsed;
}
