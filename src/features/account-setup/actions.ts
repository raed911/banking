"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { BRAND_BUCKET } from "@/lib/storage";
import type { ActionState } from "@/lib/action";
import type { IgMessage, ThreadMedia } from "@/lib/ig-sales/core";
import { BUSINESS_TYPES, MAX_LOGO_BYTES, PHOTOS_MAX, TONES } from "@/lib/account-setup/core";
import { applyRun, conversationBrief, queueRun, sendConciergeDm, sendTestPush } from "@/lib/account-setup/server";

const uuid = z.uuid();
const SETUP = "/admin/ig-sales/setup";

function refresh(threadId?: string | null) {
  revalidatePath(SETUP);
  if (threadId) revalidatePath(`/admin/ig-sales/${threadId}`);
}

/** «ابعث للمصمّم»: queues a set-up by hand (the cron queues the conversations by itself). */
export async function queueSetup(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requirePlatformAdmin();
  const p = z.object({
    merchant_id: uuid, thread_id: uuid.optional().or(z.literal("")), media_path: z.string().max(300).optional().or(z.literal("")),
    business_type: z.enum(BUSINESS_TYPES).or(z.literal("")), tone: z.enum(TONES).or(z.literal("")),
    colour_hint: z.string().trim().max(120), maps_url: z.string().trim().max(1000), review_url: z.string().trim().max(500), notes: z.string().trim().max(2000),
  }).safeParse(Object.fromEntries([...form].filter(([, v]) => typeof v === "string")));
  if (!p.success) return { error: "validation" };
  const db = createAdminClient();
  const { data: merchant } = await db.from("merchants").select("id").eq("id", p.data.merchant_id).maybeSingle();
  if (!merchant) return { error: "not_found" };

  let logo: Buffer | null = null;
  let logoSource: string | null = null;
  const photos: Buffer[] = [];
  let transcript = "";
  const file = form.get("logo");
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_LOGO_BYTES || !["image/png", "image/jpeg", "image/webp"].includes(file.type)) return { error: "bad_logo" };
    logo = Buffer.from(await file.arrayBuffer());
  }
  if (p.data.thread_id) {
    // only a conversation tied to this very merchant
    const { data: thread } = await db.from("ig_sales_threads").select("media, messages").eq("id", p.data.thread_id).eq("merchant_id", merchant.id).maybeSingle();
    if (!thread) return { error: "not_found" };
    const media = (Array.isArray(thread.media) ? thread.media : []) as unknown as ThreadMedia[];
    for (const m of media.slice(-PHOTOS_MAX)) {
      const { data } = await db.storage.from(BRAND_BUCKET).download(m.path);
      if (!data) continue;
      const buf = Buffer.from(await data.arrayBuffer());
      photos.push(buf);
      // a picture of the conversation: only one this thread really holds
      if (!logo && m.path === p.data.media_path) { logo = buf; logoSource = m.path; }
    }
    transcript = conversationBrief((Array.isArray(thread.messages) ? thread.messages : []) as unknown as IgMessage[]);
  }
  if (!logo) return { error: "logo_required" };
  const r = await queueRun({
    merchantId: merchant.id, threadId: p.data.thread_id || null, source: "admin", logoFile: logo, logoSource, photos, userId: user.id,
    inputs: { business_type: p.data.business_type, tone: p.data.tone, colour_hint: p.data.colour_hint, maps_url: p.data.maps_url, review_url: p.data.review_url, notes: p.data.notes, transcript },
  });
  if (!r.ok) return { error: r.error };
  refresh(p.data.thread_id || null);
  redirect(`${SETUP}?run=${r.runId}`);
}

/** «أعد التصميم»: back to the designer, with what to change. */
export async function requeueSetup(runId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const user = await requirePlatformAdmin();
  const id = uuid.parse(runId);
  const instruction = z.string().trim().max(1000).safeParse(form.get("instruction") ?? "");
  if (!instruction.success) return { error: "validation" };
  const db = createAdminClient();
  const { data: run } = await db.from("account_setup_runs").select("revision, status, merchant_id, thread_id").eq("id", id).maybeSingle();
  if (!run) return { error: "not_found" };
  if (!["designed", "applied", "rejected"].includes(run.status)) return { error: run.status === "queued" ? "already_queued" : "busy" };
  const { data } = await db.from("account_setup_runs").update({ status: "queued", revision: run.revision + 1, instruction: instruction.data || null, auto: null, error: null })
    .eq("id", id).eq("status", run.status).select("id").maybeSingle();
  if (!data) return { error: "busy" };
  await db.from("audit_logs").insert({ merchant_id: run.merchant_id, actor_id: user.id, actor_type: "admin", action: "account_setup.requeued", entity_type: "account_setup_run", entity_id: id, details: { revision: run.revision + 1 } });
  refresh(run.thread_id);
  return { ok: true };
}

/** «ارفض»: the run stops here (the designer no longer sees it). */
export async function rejectSetup(runId: string) {
  const user = await requirePlatformAdmin();
  const db = createAdminClient();
  const { data } = await db.from("account_setup_runs").update({ status: "rejected" }).eq("id", uuid.parse(runId)).in("status", ["queued", "designed"]).select("id, merchant_id, thread_id").maybeSingle();
  if (data) await db.from("audit_logs").insert({ merchant_id: data.merchant_id, actor_id: user.id, actor_type: "admin", action: "account_setup.rejected", entity_type: "account_setup_run", entity_id: data.id, details: {} });
  refresh(data?.thread_id);
}

/**
 * «طبّق»: writes the (possibly edited) design into the merchant's account, then writes the merchant's message (their own
 * enrolment link) as a draft of the conversation: the admin sends it from there.
 */
export async function applySetup(runId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const user = await requirePlatformAdmin();
  const id = uuid.parse(runId);
  let design: unknown;
  try { design = JSON.parse(String(form.get("design") ?? "")); } catch { return { error: "invalid_design" }; }
  const s = (k: string) => String(form.get(k) ?? "").trim();
  const r = await applyRun(id, {
    design, location: { lat: s("lat"), lng: s("lng"), radius_m: s("radius_m") }, reviewUrl: s("review_url"), programId: s("program_id") || undefined,
    force: form.get("force") === "on", actor: { id: user.id, type: "admin" },
  });
  if (!r.ok) return { error: r.error, message: r.details?.join(", ") };
  const dm = await sendConciergeDm(id, { auto: false }).catch(() => null);
  const { data: run } = await createAdminClient().from("account_setup_runs").select("thread_id").eq("id", id).maybeSingle();
  refresh(run?.thread_id);
  return { ok: true, message: [...r.skipped, ...r.kept.map((k) => `kept:${k}`), ...(dm?.state === "error" ? [`message:${dm.reason}`] : [])].join(", ") };
}

/** «جرّب الإشعار مرّة أخرى»: the test notification again, on the merchant's own card only, after a failure or a skip. */
export async function testPush(runId: string): Promise<ActionState> {
  const user = await requirePlatformAdmin();
  const id = uuid.parse(runId);
  const r = await sendTestPush(id, { actor: { id: user.id, type: "admin" }, manual: true });
  refresh();
  return r.state === "sent" ? { ok: true } : { error: "push_failed", message: r.reason ?? r.state };
}
