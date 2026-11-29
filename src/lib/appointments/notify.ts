import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { addObjectMessage } from "@/lib/wallet/google";
import { googleCredsFor } from "@/lib/wallet/google-sync";
import { notifyApplePasses } from "@/lib/wallet/apple-sync";

export type AppointmentEvent = "confirmed" | "declined" | "canceled" | "reminder_day" | "reminder_hour";
type L = "fr" | "ar" | "en";
const lang = (l: string | null | undefined): L => (l === "ar" || l === "en" ? l : "fr");

const LOCALE: Record<L, string> = { fr: "fr-FR", ar: "ar-TN", en: "en-GB" };
export function whenText(starts: Date, tz: string, locale: string | null | undefined) {
  return new Intl.DateTimeFormat(LOCALE[lang(locale)], { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(starts);
}
export function timeText(starts: Date, tz: string, locale: string | null | undefined) {
  return new Intl.DateTimeFormat(LOCALE[lang(locale)], { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(starts);
}

const T: Record<string, Record<L, string>> = {
  pending: { fr: "⏳ Demande envoyée : {when}", ar: "⏳ تم إرسال طلبك: {when}", en: "⏳ Request sent: {when}" },
  confirmed: { fr: "✅ Rendez-vous confirmé : {when}", ar: "✅ تم تأكيد موعدك: {when}", en: "✅ Appointment confirmed: {when}" },
  declined: { fr: "❌ Créneau indisponible : {when}", ar: "❌ الموعد غير متاح: {when}", en: "❌ Slot unavailable: {when}" },
  canceled: { fr: "❌ Rendez-vous annulé : {when}", ar: "❌ تم إلغاء الموعد: {when}", en: "❌ Appointment canceled: {when}" },
  reminder_day: { fr: "⏰ Rappel : demain à {time}", ar: "⏰ تذكير: غدًا الساعة {time}", en: "⏰ Reminder: tomorrow at {time}" },
  reminder_hour: { fr: "⏰ Rappel : aujourd'hui à {time}", ar: "⏰ تذكير: اليوم الساعة {time}", en: "⏰ Reminder: today at {time}" },
};

export function appointmentLine(kind: keyof typeof T, a: { starts_at: string; merchant_note?: string | null }, tz: string, locale: string | null | undefined) {
  const starts = new Date(a.starts_at);
  const text = T[kind]![lang(locale)].replace("{when}", whenText(starts, tz, locale)).replace("{time}", timeText(starts, tz, locale));
  return a.merchant_note && (kind === "declined" || kind === "confirmed") ? `${text} — ${a.merchant_note}` : text;
}

/** The line shown on the customer's Apple pass for their next/most recent appointment (null when nothing relevant). */
export async function passAppointment(customerId: string, tz: string, locale: string | null | undefined) {
  const db = createAdminClient();
  const { data } = await db.from("appointments").select("id, status, starts_at, ends_at, merchant_note, reminded_day_at, reminded_hour_at, canceled_by, updated_at")
    .eq("customer_id", customerId).gte("ends_at", new Date(Date.now() - 3600_000).toISOString()).order("starts_at").limit(10);
  const rows = data ?? [];
  const next = rows.find((a) => a.status === "confirmed" || a.status === "pending");
  if (next) {
    const kind = next.status === "pending" ? "pending" : next.reminded_hour_at ? "reminder_hour" : next.reminded_day_at ? "reminder_day" : "confirmed";
    return { text: appointmentLine(kind, next, tz, locale), relevantDate: next.status === "confirmed" ? next.starts_at : null };
  }
  const recent = rows.filter((a) => (a.status === "declined" || (a.status === "canceled" && a.canceled_by === "merchant")) && Date.parse(a.updated_at) > Date.now() - 86400_000)
    .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))[0];
  return recent ? { text: appointmentLine(recent.status === "declined" ? "declined" : "canceled", recent, tz, locale), relevantDate: null } : null;
}

/** Tells the customer about their appointment on every Wallet card they hold at this merchant (transactional: no marketing consent needed). */
export async function notifyAppointment(appointmentId: string, event: AppointmentEvent) {
  const db = createAdminClient();
  const { data: a } = await db.from("appointments").select("id, merchant_id, customer_id, status, starts_at, ends_at, merchant_note, merchant:merchants(name, timezone, locale), customer:customers(locale)").eq("id", appointmentId).maybeSingle();
  if (!a || !a.merchant) return { skipped: "not_found" };
  const stillRelevant = event === "declined" ? a.status === "declined" : event === "canceled" ? a.status === "canceled" : a.status === "confirmed";
  if (!stillRelevant) return { skipped: "status_changed" };
  const locale = a.customer?.locale ?? a.merchant.locale;
  const body = appointmentLine(event, a, a.merchant.timezone, locale);
  const { data: passes } = await db.from("wallet_passes").select("id, platform, google_object_id, card:loyalty_cards!inner(customer_id)").eq("card.customer_id", a.customer_id).eq("merchant_id", a.merchant_id).is("removed_at", null);
  const google = (passes ?? []).filter((p) => p.platform === "google" && p.google_object_id);
  const apple = (passes ?? []).filter((p) => p.platform === "apple");
  if (google.length) {
    const creds = await googleCredsFor(a.merchant_id);
    if (creds) for (const p of google) {
      await addObjectMessage(creds, p.google_object_id!, { id: `appt-${a.id}-${event}`, header: a.merchant.name, body, notify: true, start: new Date(), end: new Date(Math.max(Date.parse(a.ends_at), Date.now() + 86400_000)) });
    }
  }
  if (apple.length) await notifyApplePasses(apple.map((p) => p.id)); // the rebuilt pass carries the new line → lock-screen notification
  return { google: google.length, apple: apple.length };
}
