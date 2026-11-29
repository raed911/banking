import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/ui/page-header";
import { requireOwner } from "@/lib/auth/owner";
import { createClient } from "@/lib/supabase/server";
import { localDay } from "@/lib/appointments/time";
import { FinanceBoard, type Entry } from "./finance-board";
import { FinanceTabs } from "./finance-tabs";

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { merchantId } = await requireOwner();
  const t = await getTranslations("fin");
  const supabase = await createClient();
  const { data: mer } = await supabase.from("merchants").select("timezone").eq("id", merchantId).single();
  const today = localDay(new Date(), mer?.timezone ?? "Africa/Tunis");
  const sp = await searchParams;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.m ?? "") ? sp.m! : today.slice(0, 7);
  const [y, mo] = month.split("-").map(Number) as [number, number];
  const from = `${month}-01`, to = new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
  const cols = "id, kind, category, amount_millimes, occurred_on, label, note, method, status, due_on, attachment_path, source, customer:customers(id, first_name, last_name)";
  const [{ data: summary }, { data: entries }, { data: unpaid }, { data: recurring }] = await Promise.all([
    supabase.rpc("finance_summary", { p_merchant_id: merchantId, p_from: from, p_to: to }),
    supabase.from("finance_entries").select(cols).eq("merchant_id", merchantId).gte("occurred_on", from).lte("occurred_on", to).order("occurred_on", { ascending: false }).order("created_at", { ascending: false }).limit(1000),
    supabase.from("finance_entries").select(cols).eq("merchant_id", merchantId).eq("status", "unpaid").order("due_on", { nullsFirst: false }).limit(100),
    supabase.from("finance_recurring").select("id, label, category, amount_millimes, day_of_month, active").eq("merchant_id", merchantId).order("created_at"),
  ]);
  const toEntry = (e: NonNullable<typeof entries>[number]): Entry => ({ ...e, kind: e.kind as Entry["kind"], status: e.status as Entry["status"],
    customer: e.customer ? { id: e.customer.id, name: `${e.customer.first_name} ${e.customer.last_name ?? ""}`.trim() } : null });
  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("subtitle")} />
      <FinanceTabs active="overview" />
      <FinanceBoard merchantId={merchantId} month={month} today={today} summary={summary as never} entries={(entries ?? []).map(toEntry)} unpaid={(unpaid ?? []).map(toEntry)} recurring={recurring ?? []} />
    </div>
  );
}
