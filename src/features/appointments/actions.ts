"use server";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { requireMerchant } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { clientIp, rateLimit } from "@/lib/request";
import { normalizePhone } from "@/lib/phone";
import { runDueJobs } from "@/lib/jobs";
import { DAY, HHMM, localToUtc, validHours } from "@/lib/appointments/time";
import type { ActionState } from "@/lib/action";

const uuid = z.uuid();
const code = z.string().regex(/^[a-z0-9]{6,16}$/);
const token = z.string().regex(/^[A-Za-z0-9_-]{24,64}$/);
type Res = { ok: true; data?: Record<string, unknown> } | { ok: false; error: string };

/** Deliver the Wallet notification right after responding (the cron worker is the fallback). */
// Wallet card updates are queued with a 2-second delay (to merge rapid changes): wait for them before running the queue.
const kick = () => after(() => new Promise((r) => setTimeout(r, 2500)).then(() => runDueJobs(10, 20_000)).then(() => undefined).catch(() => undefined));

// ───────── public booking page ─────────
export async function getSlots(bookingCode: string, day: string): Promise<string[]> {
  if (!code.safeParse(bookingCode).success || !DAY.test(day)) return [];
  if (!(await rateLimit(`slots:${await clientIp()}`, 120, 600))) return [];
  const { data } = await createAdminClient().rpc("booking_availability", { p_code: bookingCode, p_day: day });
  const r = data as { ok: boolean; slots?: string[] } | null;
  return r?.ok ? r.slots ?? [] : [];
}

const bookSchema = z.object({
  day: z.string().regex(DAY), time: z.string().regex(HHMM), note: z.string().trim().min(2).max(500),
  first_name: z.string().trim().max(60).optional().or(z.literal("")), last_name: z.string().trim().max(60).optional().or(z.literal("")),
  phone: z.string().trim().max(30).optional().or(z.literal("")), card: z.string().optional().or(z.literal("")),
  website: z.string().max(0).optional().or(z.literal("")), // honeypot
});

export async function bookAppointment(bookingCode: string, _: ActionState, form: FormData): Promise<ActionState> {
  if (!code.safeParse(bookingCode).success) return { error: "unavailable" };
  const p = bookSchema.safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues.some((i) => i.path[0] === "note") ? "note_required" : p.error.issues.some((i) => i.path[0] === "time") ? "pick_slot" : "required" };
  const v = p.data;
  const ip = await clientIp();
  if (!(await rateLimit(`book:${ip}`, 6, 600)) || !(await rateLimit(`book-code:${bookingCode}`, 200, 3600))) return { error: "rate_limited" };
  const cardToken = v.card && token.safeParse(v.card).success ? v.card : null;
  const phone = v.phone ? normalizePhone(v.phone) : null;
  if (!cardToken) {
    if (!v.first_name) return { error: "name_required", fieldErrors: { first_name: "required" } };
    if (!phone) return { error: "invalid_phone", fieldErrors: { phone: "invalid" } };
  }
  const { data, error } = await createAdminClient().rpc("book_appointment", {
    p_code: bookingCode, p_day: v.day, p_time: v.time, p_first_name: (v.first_name || null) as string, p_last_name: (v.last_name || null) as string,
    p_phone: phone as string, p_note: v.note, p_locale: await getLocale(), p_card_token: cardToken as string,
  });
  if (error) return { error: "generic" };
  const r = data as { ok: boolean; error?: string; card_token?: string; starts_at?: string };
  if (!r.ok) return { error: r.error ?? "generic" };
  kick();
  return { ok: true, data: { cardToken: r.card_token ?? null, startsAt: r.starts_at } };
}

export async function cancelMyAppointment(cardToken: string, appointmentId: string): Promise<Res> {
  if (!token.safeParse(cardToken).success || !uuid.safeParse(appointmentId).success) return { ok: false, error: "not_found" };
  if (!(await rateLimit(`cancel:${await clientIp()}`, 20, 600))) return { ok: false, error: "rate_limited" };
  const { data, error } = await createAdminClient().rpc("cancel_my_appointment", { p_card_token: cardToken, p_appointment_id: appointmentId });
  if (error) return { ok: false, error: "generic" };
  const r = data as { ok: boolean; error?: string };
  if (!r.ok) return { ok: false, error: r.error ?? "generic" };
  kick();
  revalidatePath(`/c/${cardToken}`);
  return { ok: true };
}

// ───────── merchant: settings ─────────
export async function saveBookingSettings(_: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId } = await requireMerchant("settings.manage");
  let hours: unknown;
  try { hours = JSON.parse(String(form.get("hours") ?? "")); } catch { return { error: "invalid_hours" }; }
  if (!validHours(hours)) return { error: "invalid_hours" };
  const p = z.object({
    enabled: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
    program_id: uuid.optional().or(z.literal("")),
    slot_minutes: z.coerce.number().int().min(10).max(600), step_minutes: z.coerce.number().int().min(5).max(240),
    capacity: z.coerce.number().int().min(1).max(50), min_notice_minutes: z.coerce.number().int().min(0).max(10080),
    max_days_ahead: z.coerce.number().int().min(1).max(365), cancel_limit_minutes: z.coerce.number().int().min(0).max(10080),
    packs: z.string().max(2000).optional().or(z.literal("")), welcome_text: z.string().trim().max(300).optional().or(z.literal("")),
  }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "validation" };
  const v = p.data;
  const packs = (v.packs ?? "").split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 20).map((x) => x.slice(0, 80));
  const row = { enabled: v.enabled, program_id: v.program_id || null, hours, slot_minutes: v.slot_minutes, step_minutes: v.step_minutes, capacity: v.capacity,
    min_notice_minutes: v.min_notice_minutes, max_days_ahead: v.max_days_ahead, cancel_limit_minutes: v.cancel_limit_minutes, packs, welcome_text: v.welcome_text || null };
  const supabase = await createClient();
  const { data: existing } = await supabase.from("booking_settings").select("merchant_id").eq("merchant_id", merchantId).maybeSingle();
  const { error } = existing
    ? await supabase.from("booking_settings").update(row).eq("merchant_id", merchantId)
    : await supabase.from("booking_settings").insert({ ...row, merchant_id: merchantId });
  if (error) return { error: "generic" };
  revalidatePath("/dashboard/appointments", "layout");
  return { ok: true };
}

// ───────── merchant: day-to-day ─────────
async function merchantTz(merchantId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("merchants").select("timezone").eq("id", merchantId).single();
  return data?.timezone ?? "Africa/Tunis";
}

function done(data: unknown, error: unknown): Res {
  if (error) return { ok: false, error: "generic" };
  const r = data as { ok: boolean; error?: string } & Record<string, unknown>;
  if (!r?.ok) return { ok: false, error: r?.error ?? "generic" };
  revalidatePath("/dashboard/appointments");
  kick();
  return { ok: true, data: r };
}

export async function decideAppointment(id: string, confirm: boolean, opts: { day?: string; time?: string; minutes?: number; message?: string; force?: boolean } = {}): Promise<Res> {
  const { merchantId } = await requireMerchant("cards.earn");
  let startsAt: string | undefined;
  if (opts.day || opts.time) {
    if (!opts.day || !opts.time || !DAY.test(opts.day) || !HHMM.test(opts.time)) return { ok: false, error: "validation" };
    startsAt = localToUtc(opts.day, opts.time, await merchantTz(merchantId)).toISOString();
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("decide_appointment", {
    p_id: uuid.parse(id), p_confirm: confirm, p_starts_at: startsAt, p_minutes: opts.minutes ? z.number().int().min(5).max(720).parse(opts.minutes) : undefined,
    p_message: opts.message ? z.string().trim().max(300).parse(opts.message) : undefined, p_force: !!opts.force,
  });
  return done(data, error);
}

export async function completeAppointment(id: string, amountTnd?: number | null): Promise<Res> {
  await requireMerchant("cards.earn");
  const amount = amountTnd ? Math.round(z.number().positive().max(1_000_000).parse(amountTnd) * 1000) : undefined;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("complete_appointment", { p_id: uuid.parse(id), p_amount_millimes: amount });
  return done(data, error);
}

export async function setAppointmentStatus(id: string, status: "no_show" | "canceled"): Promise<Res> {
  await requireMerchant("cards.earn");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("set_appointment_status", { p_id: uuid.parse(id), p_status: z.enum(["no_show", "canceled"]).parse(status) });
  return done(data, error);
}

export async function createManualAppointment(_: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId, permissions } = await requireMerchant("cards.earn");
  const p = z.object({
    day: z.string().regex(DAY), time: z.string().regex(HHMM), minutes: z.coerce.number().int().min(5).max(720),
    phone: z.string().trim().min(6).max(30), first_name: z.string().trim().max(60).optional().or(z.literal("")),
    note: z.string().trim().max(500).optional().or(z.literal("")), force: z.string().optional(),
  }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "validation" };
  const v = p.data;
  const phone = normalizePhone(v.phone);
  if (!phone) return { error: "invalid_phone", fieldErrors: { phone: "invalid" } };
  const supabase = await createClient();
  let { data: cust } = await supabase.from("customers").select("id").eq("merchant_id", merchantId).eq("phone", phone).is("deleted_at", null).maybeSingle();
  if (!cust) {
    if (!v.first_name) return { error: "name_required", fieldErrors: { first_name: "required" } };
    if (!(permissions.includes("*") || permissions.includes("customers.manage"))) return { error: "forbidden" };
    const ins = await supabase.from("customers").insert({ merchant_id: merchantId, first_name: v.first_name, phone, source: "dashboard" }).select("id").single();
    if (ins.error || !ins.data) return { error: "generic" };
    cust = ins.data;
  }
  const startsAt = localToUtc(v.day, v.time, await merchantTz(merchantId)).toISOString();
  const { data, error } = await supabase.rpc("create_appointment", { p_merchant_id: merchantId, p_customer_id: cust.id, p_starts_at: startsAt, p_minutes: v.minutes, p_note: v.note || undefined, p_force: v.force === "on" });
  const r = done(data, error);
  return r.ok ? { ok: true } : { error: r.error };
}

export async function addTimeBlock(_: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId, user } = await requireMerchant("cards.earn");
  const p = z.object({ day: z.string().regex(DAY), from: z.string().regex(HHMM), to: z.string().regex(HHMM), reason: z.string().trim().max(120).optional().or(z.literal("")) }).safeParse(Object.fromEntries(form));
  if (!p.success || p.data.from >= p.data.to) return { error: "validation" };
  const tz = await merchantTz(merchantId);
  const supabase = await createClient();
  const { error } = await supabase.from("time_blocks").insert({
    merchant_id: merchantId, starts_at: localToUtc(p.data.day, p.data.from, tz).toISOString(), ends_at: localToUtc(p.data.day, p.data.to, tz).toISOString(),
    reason: p.data.reason || null, created_by: user.id,
  });
  if (error) return { error: "generic" };
  revalidatePath("/dashboard/appointments");
  return { ok: true };
}

export async function deleteTimeBlock(id: string) {
  await requireMerchant("cards.earn");
  const supabase = await createClient();
  await supabase.from("time_blocks").delete().eq("id", uuid.parse(id));
  revalidatePath("/dashboard/appointments");
}
