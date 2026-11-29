import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/ui/page-header";
import { requireOwner } from "@/lib/auth/owner";
import { createClient } from "@/lib/supabase/server";
import { localDay } from "@/lib/appointments/time";
import { FinanceTabs } from "../finance-tabs";
import { StaffBoard, type StaffRow } from "./staff-board";

export default async function StaffPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { merchantId } = await requireOwner();
  const t = await getTranslations("fin");
  const supabase = await createClient();
  const { data: mer } = await supabase.from("merchants").select("timezone").eq("id", merchantId).single();
  const today = localDay(new Date(), mer?.timezone ?? "Africa/Tunis");
  const sp = await searchParams;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.m ?? "") ? sp.m! : today.slice(0, 7);
  const { data: staff } = await supabase.from("finance_staff").select("*").eq("merchant_id", merchantId).order("start_date");
  const { data: moves } = await supabase.from("finance_entries").select("id, staff_id, salary_kind, amount_millimes, occurred_on, note").eq("merchant_id", merchantId).eq("salary_month", `${month}-01`).not("staff_id", "is", null).order("occurred_on");
  const rows: StaffRow[] = await Promise.all((staff ?? []).map(async (s) => {
    const { data } = await supabase.rpc("salary_due", { p_staff_id: s.id, p_month: `${month}-01` });
    const due = data as { base: number; advances: number; due: number; paid: number | null; worked_days: number; month_days: number };
    return { ...s, due, moves: (moves ?? []).filter((x) => x.staff_id === s.id).map((x) => ({ id: x.id, kind: x.salary_kind as "advance" | "salary", amount: x.amount_millimes, on: x.occurred_on, note: x.note })) };
  }));
  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("staff.subtitle")} />
      <FinanceTabs active="staff" />
      <StaffBoard month={month} today={today} rows={rows} />
    </div>
  );
}
