import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptSecret } from "@/lib/crypto/vault";
import { loadCredentials } from "@/lib/integrations";
import { GraphError, contactName, sendText, type MetaCreds } from "@/lib/meta/graph";
import { IgGraphError, igCreds, igGraph, sendIgText, type IgCreds } from "@/lib/ig-sales/graph";
import { VAYRO_IG_APP_ID } from "@/lib/ig-sales/webhook";
import { ASSISTANT_DEFAULT_MODEL } from "./loop";
import type { GraphFailure } from "./poll-core";
import { usesSystemToken } from "./token-source";

// How the assistant reaches one channel: its page token (the merchant's Meta app), or VAYRO's system user token for an
// Instagram channel set to token_source = 'vayro_system'. SERVER ONLY: tokens never leave these functions' callers.

export const channelTokenAad = (channelId: string) => `social_channel:${channelId}`;

/** The platform's Claude key and model (Integrations): the same for DM replies and comment replies. */
export async function anthropicCreds() {
  const c = await loadCredentials("anthropic", null);
  return c?.secrets.apiKey ? { apiKey: c.secrets.apiKey, model: c.config.model || ASSISTANT_DEFAULT_MODEL } : null;
}

/** The system token, for calls made on one Instagram account. */
export const systemCredsFor = (sys: IgCreds, igUserId: string): IgCreds => ({ ...sys, igUserId });

export type ChannelAccess = { source: "page"; token: string } | { source: "vayro_system"; creds: IgCreds };

/**
 * The token a channel's messages go through: the page token (decrypted; throws if it cannot be), or VAYRO's system
 * token on the channel's Instagram account (no page token needed). Null when the needed token is missing.
 */
export async function channelAccess(channelId: string): Promise<ChannelAccess | null> {
  const { data: ch } = await createAdminClient().from("social_channels").select("platform, external_id, token_source, token_ciphertext").eq("id", channelId).maybeSingle();
  if (!ch) return null;
  if (usesSystemToken(ch)) {
    const sys = await igCreds();
    return sys ? { source: "vayro_system", creds: systemCredsFor(sys, ch.external_id) } : null;
  }
  return ch.token_ciphertext ? { source: "page", token: decryptSecret(ch.token_ciphertext, channelTokenAad(channelId)) } : null;
}

/**
 * Sends one text to the person within Meta's 24 h window and returns Meta's message id: through the page token
 * (`me/messages`), or through the system token (`POST /{ig-user-id}/messages`, like sendIgText).
 */
export async function sendChannelText(access: ChannelAccess, meta: MetaCreds | null, recipientId: string, text: string): Promise<string | null> {
  if (access.source === "vayro_system") return sendIgText(access.creds, recipientId, text);
  if (!meta) throw new Error("meta_not_configured");
  return sendText(meta, access.token, recipientId, text);
}

/** Display name of the person who wrote (best effort, null when Meta does not say). */
export async function channelContactName(access: ChannelAccess, meta: MetaCreds | null, platform: "facebook" | "instagram", userId: string): Promise<string | null> {
  if (access.source === "page") return meta ? contactName(meta, platform, userId, access.token) : null;
  try {
    const r = await igGraph<{ name?: string; username?: string }>(access.creds, userId, { params: { fields: "name,username" } });
    return r.name || (r.username ? `@${r.username}` : null);
  } catch {
    return null;
  }
}

/** An echo sent by «Vayro studio» is one of our own replies on the system token (already stored with its id). */
export async function isVayroStudioEcho(appId: string | undefined): Promise<boolean> {
  if (!appId) return false;
  if (appId === VAYRO_IG_APP_ID) return true;
  return appId === (await igCreds().catch(() => null))?.appId;
}

/** A refusal from Meta (either Graph client) in the poller's failure shape; null = no answer (network, timeout) or another error. */
export function failureOf(e: unknown): GraphFailure {
  return e instanceof GraphError || e instanceof IgGraphError ? { code: e.code ?? null, subcode: e.subcode ?? null, status: e.status ?? null, message: e.message } : null;
}
