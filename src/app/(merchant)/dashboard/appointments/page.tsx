import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { CalendarDays, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { requireMerchant } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { addDays, DAY, localDay, localTime, localToUtc } from "@/lib/appointments/time";
import { Agenda, type AgendaItem } from "./agenda";

export default async function AppointmentsPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { merchantId, permissions } = await requireMerchant("cards.earn");
  const t = await getTranslations("appt");
  const supabase = await createClient();
  const [{ data: m }, { data: s }] = await Promise.all([
    supabase.from("merchants").select("timezone").eq("id", merchantId).single(),
    supabase.from("booking_settings").select("enabled, slot_minutes").eq("merchant_id", merchantId).maybeSingle(),
  ]);
  const tz = m?.timezone ?? "Africa/Tunis";
  const settingsLink = can(permissions, "settings.manage") && <Button asChild variant="secondary"><Link href="/dashboard/appointments/settings"><Settings />{t("settingsLink")}</Link></Button>;
  if (!s) {
    return (
      <div className="space-y-6">
        <PageHeader title={t("title")} description={t("subtitle")} />
        <EmptyState icon={<CalendarDays />} title={t("setupTitle")} description={t("setupDesc")} action={settingsLink || undefined} />
      </div>
    );
  }
  const today = localDay(new Date(), tz);
  const from = DAY.test((await searchParams).from ?? "") ? (await searchParams).from! : today;
  const start = localToUtc(from, "00:00", tz).toISOString(), end = localToUtc(addDays(from, 7), "00:00", tz).toISOString();
  const cols = "id, status, starts_at, ends_at, note, merchant_note, source, amount_millimes, customer:customers(id, first_name, last_name, phone, no_show_count)";
  const [{ data: week }, { data: pending }, { data: blocks }] = await Promise.all([
    supabase.from("appointments").select(cols).eq("merchant_id", merchantId).gte("starts_at", start).lt("starts_at", end).not("status", "in", "(declined)").order("starts_at"),
    supabase.from("appointments").select(cols).eq("merchant_id", merchantId).eq("status", "pending").gte("ends_at", new Date().toISOString()).order("starts_at").limit(50),
    supabase.from("time_blocks").select("id, starts_at, ends_at, reason").eq("merchant_id", merchantId).lt("starts_at", end).gt("ends_at", start).order("starts_at"),
  ]);
  const toItem = (a: NonNullable<typeof week>[number]): AgendaItem => ({
    id: a.id, status: a.status, day: localDay(new Date(a.starts_at), tz), from: localTime(new Date(a.starts_at), tz), to: localTime(new Date(a.ends_at), tz),
    minutes: Math.round((Date.parse(a.ends_at) - Date.parse(a.starts_at)) / 60000), note: a.note, merchantNote: a.merchant_note, source: a.source,
    customer: a.customer ? { id: a.customer.id, name: `${a.customer.first_name} ${a.customer.last_name ?? ""}`.trim(), phone: a.customer.phone, noShows: a.customer.no_show_count } : null,
  });
  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={s.enabled ? t("subtitle") : t("disabledHint")} actions={settingsLink} />
      <Agenda from={from} today={today} days={Array.from({ length: 7 }, (_, i) => addDays(from, i))} items={(week ?? []).map(toItem)} pending={(pending ?? []).map(toItem)}
        blocks={(blocks ?? []).map((b) => ({ id: b.id, day: localDay(new Date(b.starts_at), tz), from: localTime(new Date(b.starts_at), tz), to: localTime(new Date(b.ends_at), tz), reason: b.reason }))}
        defaultMinutes={s.slot_minutes} canManageCustomers={can(permissions, "customers.view")} />
    </div>
  );
}
