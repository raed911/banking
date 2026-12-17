"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { IG_SALES_MODELS, THREAD_STATUSES, windowRemainingMs } from "@/lib/ig-sales/core";
import { IgGraphError, igCreds, pollIgSales, sendIgText } from "@/lib/ig-sales/server";
import type { ActionState } from "@/lib/action";

const uuid = z.uuid();
const text = z.string().trim().min(1).max(1000);

function refresh(threadId?: string) {
  revalidatePath("/admin/ig-sales");
  revalidatePath("/admin/ig-sales/setup");
  if (threadId) revalidatePath(`/admin/ig-sales/${threadId}`);
}

/**
 * Sends a draft to the customer on Instagram: as written («إرسال») or after editing («تعديل وإرسال»).
 * Refused outside Instagram's 24 h window. The draft is claimed first, so a double click never sends twice.
 */
export async function sendDraft(draftId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const user = await requirePlatformAdmin();
  const id = uuid.parse(draftId);
  const db = createAdminClient();
  const { data: draft } = await db.from("ig_sales_drafts").select("id, status, draft_text, thread:ig_sales_threads!inner(id, customer_igsid, last_customer_message_at, messages)").eq("id", id).maybeSingle();
  if (!draft) return { error: "not_found" };
  if (draft.status !== "pending") return { error: "already_handled" };
  const edited = form.get("text");
  const parsed = text.safeParse(typeof edited === "string" ? edited : draft.draft_text);
  if (!parsed.success) return { error: "validation" };
  const body = parsed.data;
  const isEdited = body !== draft.draft_text.trim();
  const thread = draft.thread;
  if (windowRemainingMs(thread.last_customer_message_at) <= 0) return { error: "window_closed" };
  const creds = await igCreds();
  if (!creds) return { error: "not_configured" };

  const now = new Date().toISOString();
  const { data: claimed } = await db.from("ig_sales_drafts").update({ status: isEdited ? "edited_sent" : "sent", sent_text: body, sent_by: user.id, sent_at: now, error: null })
    .eq("id", id).eq("status", "pending").select("id").maybeSingle();
  if (!claimed) return { error: "already_handled" };
  try {
    const mid = await sendIgText(creds, thread.customer_igsid, body);
    await db.from("ig_sales_drafts").update({ sent_message_id: mid }).eq("id", id);
    // show it in the thread right away (the next poll replaces the list with Instagram's)
    const messages = Array.isArray(thread.messages) ? thread.messages : [];
    await db.from("ig_sales_threads").update({ messages: [...messages, { id: mid ?? `local-${id}`, text: body, fromId: creds.igUserId, fromUs: true, at: now }], last_message_id: mid, last_message_at: now }).eq("id", thread.id);
    await db.from("audit_logs").insert({ merchant_id: null, actor_id: user.id, actor_type: "admin", action: "ig_sales.sent", entity_type: "ig_sales_draft", entity_id: id, details: { edited: isEdited } });
  } catch (e) {
    await db.from("ig_sales_drafts").update({ status: "pending", sent_text: null, sent_by: null, sent_at: null, error: e instanceof IgGraphError ? e.detail : "send_failed" }).eq("id", id);
    refresh(thread.id);
    return { error: "send_failed" };
  }
  refresh(thread.id);
  return { ok: true };
}

export async function dismissDraft(draftId: string) {
  await requirePlatformAdmin();
  const db = createAdminClient();
  const { data } = await db.from("ig_sales_drafts").update({ status: "dismissed" }).eq("id", uuid.parse(draftId)).eq("status", "pending").select("thread_id").maybeSingle();
  refresh(data?.thread_id);
}

export async function setThreadStatus(threadId: string, status: string) {
  await requirePlatformAdmin();
  const s = z.enum(THREAD_STATUSES).parse(status);
  const id = uuid.parse(threadId);
  await createAdminClient().from("ig_sales_threads").update({ status: s, ...(s === "bot" ? { handoff_reason: null } : {}) }).eq("id", id);
  refresh(id);
}

export async function saveIgSalesSettings(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requirePlatformAdmin();
  const p = z.object({
    enabled: z.boolean(),
    hourly_cap: z.coerce.number().int().min(0).max(1000),
    daily_cap: z.coerce.number().int().min(0).max(10000),
    model: z.enum(IG_SALES_MODELS),
    mode: z.enum(["draft", "auto"]),
    concierge_auto: z.boolean(),
  }).safeParse({ concierge_auto: form.get("concierge_auto") === "on", enabled: form.get("enabled") === "on", hourly_cap: form.get("hourly_cap"), daily_cap: form.get("daily_cap"), model: form.get("model"), mode: form.get("mode") ?? "draft" });
  if (!p.success) return { error: "validation" };
  // 'auto' = the cron sends the drafts by itself (the database notes when it was switched on: older drafts stay for a person)
  const db = createAdminClient();
  const { data: before } = await db.from("ig_sales_settings").select("mode, concierge_auto").eq("id", true).maybeSingle();
  const { error } = await db.from("ig_sales_settings").update({ ...p.data, updated_by: user.id, ...(p.data.mode === "auto" && before?.mode !== "auto" ? { last_poll_error: null } : {}) }).eq("id", true);
  if (error) return { error: "generic" };
  if (before?.mode !== p.data.mode) await db.from("audit_logs").insert({ merchant_id: null, actor_id: user.id, actor_type: "admin", action: "ig_sales.mode_changed", entity_type: "ig_sales_settings", entity_id: "settings", details: { from: before?.mode ?? null, to: p.data.mode } });
  if (before && before.concierge_auto !== p.data.concierge_auto) await db.from("audit_logs").insert({ merchant_id: null, actor_id: user.id, actor_type: "admin", action: "account_setup.auto_changed", entity_type: "ig_sales_settings", entity_id: "settings", details: { to: p.data.concierge_auto } });
  refresh();
  return { ok: true };
}

/** «تحديث الآن»: runs the poller once (drafts only, nothing is sent). */
export async function pollNow(): Promise<{ ok: boolean; drafts?: number; skipped?: string }> {
  await requirePlatformAdmin();
  const r = await pollIgSales();
  refresh();
  return { ok: r.ok, drafts: r.drafts, skipped: r.skipped };
}
