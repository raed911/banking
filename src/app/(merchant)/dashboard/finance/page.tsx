import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/ui/page-header";
import { requireOwner } from "@/lib/auth/owner";
import { createClient } from "@/lib/supabase/server";
import { addDays, localDay } from "@/lib/appointments/time";
import { daysBetween, resolvePeriod } from "@/lib/period";
import { FinanceBoard, type Entry } from "./finance-board";
import { FinanceTabs } from "./finance-tabs";

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ m?: string; p?: string; d?: string; from?: string; to?: string }> }) {
  const { merchantId } = await requireOwner();
  const t = await getTranslations("fin");
  const supabase = await createClient();
  const { data: mer } = await supabase.from("merchants").select("timezone").eq("id", merchantId).single();
  const today = localDay(new Date(), mer?.timezone ?? "Africa/Tunis");
  const sp = await searchParams;
  const per = resolvePeriod(sp, today, "month");
  const { period, anchor, from, to } = per;
  const cols = "id, kind, category, amount_millimes, occurred_on, label, note, method, status, due_on, attachment_path, source, customer:customers(id, first_name, last_name)";
  // chart: months for the month view, days for the week view, the 7 days up to the selected day for the day view
  const chartFrom = period === "day" ? addDays(anchor, -6) : from;
  const [{ data: summary }, { data: entries }, { data: unpaid }, { data: recurring }, { data: daily }] = await Promise.all([
    supabase.rpc("finance_summary", { p_merchant_id: merchantId, p_from: from, p_to: to }),
    supabase.from("finance_entries").select(cols).eq("merchant_id", merchantId).gte("occurred_on", from).lte("occurred_on", to).order("occurred_on", { ascending: false }).order("created_at", { ascending: false }).limit(1000),
    supabase.from("finance_entries").select(cols).eq("merchant_id", merchantId).eq("status", "unpaid").order("due_on", { nullsFirst: false }).limit(100),
    supabase.from("finance_recurring").select("id, label, category, amount_millimes, day_of_month, active").eq("merchant_id", merchantId).order("created_at"),
    period === "month" ? Promise.resolve({ data: null }) : supabase.from("finance_entries").select("occurred_on, kind, amount_millimes").eq("merchant_id", merchantId).gte("occurred_on", chartFrom).lte("occurred_on", to).limit(5000),
  ]);
  const sum = summary as { by_month: { month: string; income: number | null; expense: number | null }[] };
  const chart = period === "month"
    ? sum.by_month.map((m) => ({ key: `${m.month}-15`, income: m.income ?? 0, expense: m.expense ?? 0 }))
    : Array.from({ length: daysBetween(chartFrom, to) + 1 }, (_, i) => addDays(chartFrom, i)).map((d) => ({ key: d,
        income: (daily ?? []).filter((e) => e.occurred_on === d && e.kind === "income").reduce((a, e) => a + e.amount_millimes, 0),
        expense: (daily ?? []).filter((e) => e.occurred_on === d && e.kind === "expense").reduce((a, e) => a + e.amount_millimes, 0) }));
  const toEntry = (e: NonNullable<typeof entries>[number]): Entry => ({ ...e, kind: e.kind as Entry["kind"], status: e.status as Entry["status"],
    customer: e.customer ? { id: e.customer.id, name: `${e.customer.first_name} ${e.customer.last_name ?? ""}`.trim() } : null });
  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("subtitle")} />
      <FinanceTabs active="overview" />
      <FinanceBoard merchantId={merchantId} per={per} chart={chart} today={today} summary={summary as never} entries={(entries ?? []).map(toEntry)} unpaid={(unpaid ?? []).map(toEntry)} recurring={recurring ?? []} />
    </div>
  );
}
