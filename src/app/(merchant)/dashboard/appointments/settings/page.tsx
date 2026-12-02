import { baseUrlForMerchant } from "@/lib/brand";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/ui/page-header";
import { requireMerchant } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { Hours } from "@/lib/appointments/time";
import { BookingSettingsForm } from "./settings-form";

export default async function BookingSettingsPage() {
  const { merchantId } = await requireMerchant("settings.manage");
  const publicBase = await baseUrlForMerchant(merchantId);
  const t = await getTranslations("appt.settings");
  const supabase = await createClient();
  const [{ data: s }, { data: programs }] = await Promise.all([
    supabase.from("booking_settings").select("*").eq("merchant_id", merchantId).maybeSingle(),
    supabase.from("loyalty_programs").select("id, name").eq("merchant_id", merchantId).eq("status", "active").order("created_at"),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("subtitle")} />
      <BookingSettingsForm appUrl={publicBase} programs={programs ?? []} settings={s ? {
        enabled: s.enabled, code: s.code, program_id: s.program_id, hours: s.hours as Hours, slot_minutes: s.slot_minutes, step_minutes: s.step_minutes, capacity: s.capacity,
        min_notice_minutes: s.min_notice_minutes, max_days_ahead: s.max_days_ahead, cancel_limit_minutes: s.cancel_limit_minutes, packs: s.packs, welcome_text: s.welcome_text,
      } : null} defaultProgram={programs?.[0]?.id ?? null} />
    </div>
  );
}
