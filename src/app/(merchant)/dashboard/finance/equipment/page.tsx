import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/ui/page-header";
import { requireOwner } from "@/lib/auth/owner";
import { createClient } from "@/lib/supabase/server";
import { localDay } from "@/lib/appointments/time";
import { FinanceTabs } from "../finance-tabs";
import { EquipmentBoard } from "./equipment-board";

export default async function EquipmentPage() {
  const { merchantId } = await requireOwner();
  const t = await getTranslations("fin");
  const supabase = await createClient();
  const [{ data: items }, { data: mer }] = await Promise.all([
    supabase.from("equipment").select("id, name, purchase_price_millimes, purchased_on, supplier, serial_number, warranty_until, status, notes, expense_entry_id").eq("merchant_id", merchantId).order("purchased_on", { ascending: false, nullsFirst: false }),
    supabase.from("merchants").select("timezone").eq("id", merchantId).single(),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("equipment.subtitle")} />
      <FinanceTabs active="equipment" />
      <EquipmentBoard items={items ?? []} today={localDay(new Date(), mer?.timezone ?? "Africa/Tunis")} />
    </div>
  );
}
