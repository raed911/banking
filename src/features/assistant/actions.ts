"use server";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMerchant } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptSecret, encryptSecret } from "@/lib/crypto/vault";
import { GraphError, listPages, metaCreds, subscribePage, unsubscribePage } from "@/lib/meta/graph";
import { channelTokenAad, sendStaffReply } from "@/lib/assistant/respond";
import type { ActionState } from "@/lib/action";
import { META_USER_COOKIE, metaUserAad } from "./meta-cookie";

const uuid = z.uuid();

async function userToken(merchantId: string) {
  const c = (await cookies()).get(META_USER_COOKIE)?.value;
  if (!c) return null;
  try { return decryptSecret(c, metaUserAad(merchantId)); } catch { return null; }
}

/** Pages the merchant just authorised on Facebook (names only, never tokens). */
export async function pickablePages() {
  const { merchantId } = await requireMerchant("settings.manage");
  const [creds, token] = await Promise.all([metaCreds(), userToken(merchantId)]);
  if (!creds || !token) return null;
  try {
    const pages = await listPages(creds, token);
    return pages.map((p) => ({ id: p.id, name: p.name, instagram: p.instagram_business_account?.username ?? (p.instagram_business_account ? p.instagram_business_account.name ?? "Instagram" : null) }));
  } catch {
    return null;
  }
}

/** Connects one Facebook page (and the Instagram account linked to it) to this business. */
export async function connectPage(pageId: string): Promise<{ ok: boolean; error?: string }> {
  const { merchantId, user } = await requireMerchant("settings.manage");
  const [creds, token] = await Promise.all([metaCreds(), userToken(merchantId)]);
  if (!creds) return { ok: false, error: "not_configured" };
  if (!token) return { ok: false, error: "expired" };
  const page = (await listPages(creds, token).catch(() => [])).find((p) => p.id === z.string().regex(/^\d+$/).parse(pageId));
  if (!page) return { ok: false, error: "page_not_found" };
  const db = createAdminClient();
  const targets = [
    { platform: "facebook" as const, external_id: page.id, name: page.name, username: null as string | null },
    ...(page.instagram_business_account ? [{ platform: "instagram" as const, external_id: page.instagram_business_account.id, name: page.instagram_business_account.name ?? page.name, username: page.instagram_business_account.username ?? null }] : []),
  ];
  const { data: taken } = await db.from("social_channels").select("merchant_id, status").in("external_id", targets.map((t) => t.external_id));
  if (taken?.some((t) => t.merchant_id !== merchantId && t.status !== "disconnected")) return { ok: false, error: "page_taken" };
  try {
    await subscribePage(creds, page.id, page.access_token);
  } catch (e) {
    return { ok: false, error: e instanceof GraphError ? "subscribe_failed" : "generic" };
  }
  for (const t of targets) {
    const { data: existing } = await db.from("social_channels").select("id").eq("platform", t.platform).eq("external_id", t.external_id).maybeSingle();
    const id = existing?.id ?? randomUUID();
    const row = { merchant_id: merchantId, page_id: page.id, name: t.name, username: t.username, token_ciphertext: encryptSecret(page.access_token, channelTokenAad(id)), status: "active", last_error: null, connected_by: user.id };
    const { error } = existing ? await db.from("social_channels").update(row).eq("id", id) : await db.from("social_channels").insert({ id, platform: t.platform, external_id: t.external_id, ...row });
    if (error) return { ok: false, error: "generic" };
  }
  await db.from("assistant_settings").upsert({ merchant_id: merchantId }, { onConflict: "merchant_id", ignoreDuplicates: true });
  await db.from("audit_logs").insert({ merchant_id: merchantId, actor_id: user.id, actor_type: "user", action: "assistant.page_connected", entity_type: "social_channel", entity_id: page.id, details: { name: page.name, instagram: !!page.instagram_business_account } });
  (await cookies()).delete(META_USER_COOKIE);
  revalidatePath("/dashboard/assistant");
  return { ok: true };
}

export async function disconnectChannel(channelId: string) {
  const { merchantId, user } = await requireMerchant("settings.manage");
  const db = createAdminClient();
  const { data: ch } = await db.from("social_channels").select("id, page_id, token_ciphertext").eq("id", uuid.parse(channelId)).eq("merchant_id", merchantId).maybeSingle();
  if (!ch) return;
  const creds = await metaCreds();
  const { count } = await db.from("social_channels").select("id", { count: "exact", head: true }).eq("page_id", ch.page_id).eq("status", "active").neq("id", ch.id);
  if (creds && ch.token_ciphertext && !count) {
    try { await unsubscribePage(creds, ch.page_id, decryptSecret(ch.token_ciphertext, channelTokenAad(ch.id))); } catch { /* the page may already be gone */ }
  }
  await db.from("social_channels").update({ status: "disconnected", token_ciphertext: null }).eq("id", ch.id);
  await db.from("audit_logs").insert({ merchant_id: merchantId, actor_id: user.id, actor_type: "user", action: "assistant.channel_disconnected", entity_type: "social_channel", entity_id: ch.id });
  revalidatePath("/dashboard/assistant");
}

const SettingsSchema = z.object({
  enabled: z.literal("on").optional(),
  booking_enabled: z.literal("on").optional(),
  business_info: z.string().max(8000),
  tone: z.string().max(500),
});

export async function saveAssistantSettings(_: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId } = await requireMerchant("settings.manage");
  const p = SettingsSchema.safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "validation" };
  if (p.data.enabled && p.data.business_info.trim().length < 20) return { error: "info_required" };
  const { error } = await createAdminClient().from("assistant_settings").upsert({
    merchant_id: merchantId, enabled: !!p.data.enabled, booking_enabled: !!p.data.booking_enabled, business_info: p.data.business_info.trim(), tone: p.data.tone.trim(),
  }, { onConflict: "merchant_id" });
  if (error) return { error: "generic" };
  revalidatePath("/dashboard/assistant");
  return { ok: true };
}

async function ownConversation(id: string, perm: "customers.manage") {
  const { merchantId } = await requireMerchant(perm);
  const { data } = await createAdminClient().from("conversations").select("id").eq("id", uuid.parse(id)).eq("merchant_id", merchantId).maybeSingle();
  if (!data) throw new Error("not_found");
  return data.id as string;
}

/** bot = the assistant answers; human = the team answers; closed = done. */
export async function setConversationStatus(id: string, status: "bot" | "human" | "closed") {
  const cid = await ownConversation(id, "customers.manage");
  await createAdminClient().from("conversations").update({ status: z.enum(["bot", "human", "closed"]).parse(status), ...(status === "bot" ? { handoff_reason: null } : {}) }).eq("id", cid);
  revalidatePath(`/dashboard/assistant/${cid}`);
  revalidatePath("/dashboard/assistant");
}

export async function replyToConversation(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  const cid = await ownConversation(id, "customers.manage");
  const text = z.string().trim().min(1).max(1900).safeParse(form.get("text"));
  if (!text.success) return { error: "validation" };
  const r = await sendStaffReply(cid, text.data);
  if (!r.ok) return { error: r.error };
  // a person answered: the assistant leaves this conversation to the team
  await createAdminClient().from("conversations").update({ status: "human" }).eq("id", cid).eq("status", "bot");
  revalidatePath(`/dashboard/assistant/${cid}`);
  return { ok: true };
}

export async function markConversationRead(id: string) {
  const cid = await ownConversation(id, "customers.manage");
  await createAdminClient().from("conversations").update({ unread: 0 }).eq("id", cid);
}
