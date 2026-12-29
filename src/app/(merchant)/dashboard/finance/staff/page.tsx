import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/ui/page-header";
import { requireOwner } from "@/lib/auth/owner";
import { createClient } from "@/lib/supabase/server";
import { localDay, localTime } from "@/lib/appointments/time";
import { monthDays, pointage, shiftMinutes } from "@/lib/finance/pointage";
import { FinanceTabs } from "../finance-tabs";
import { StaffBoard, type StaffRow } from "./staff-board";

export default async function StaffPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { merchantId } = await requireOwner();
  const t = await getTranslations("fin");
  const supabase = await createClient();
  const { data: mer } = await supabase.from("merchants").select("timezone").eq("id", merchantId).single();
  const tz = mer?.timezone ?? "Africa/Tunis";
  const today = localDay(new Date(), tz);
  const sp = await searchParams;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.m ?? "") ? sp.m! : today.slice(0, 7);
  const { data: staff } = await supabase.from("finance_staff").select("*").eq("merchant_id", merchantId).order("start_date");
  const { data: moves } = await supabase.from("finance_entries").select("id, staff_id, salary_kind, amount_millimes, occurred_on, note").eq("merchant_id", merchantId).eq("salary_month", `${month}-01`).not("staff_id", "is", null).order("occurred_on");
  const lastDay = `${month}-${String(monthDays(month)).padStart(2, "0")}`;
  const { data: shifts } = await supabase.from("finance_attendance").select("id, staff_id, work_date, clock_in, clock_out").eq("merchant_id", merchantId).gte("work_date", `${month}-01`).lte("work_date", lastDay).order("clock_in");
  const { data: open } = await supabase.from("finance_attendance").select("staff_id, clock_in").eq("merchant_id", merchantId).is("clock_out", null);
  const hhmm = (iso: string) => localTime(new Date(iso), tz);
  const rows: StaffRow[] = await Promise.all((staff ?? []).map(async (s) => {
    const { data } = await supabase.rpc("salary_due", { p_staff_id: s.id, p_month: `${month}-01` });
    const due = data as { base: number; advances: number; due: number; paid: number | null; worked_days: number; month_days: number };
    const mine = (shifts ?? []).filter((x) => x.staff_id === s.id);
    const isOpen = (open ?? []).find((x) => x.staff_id === s.id);
    const att = s.pointage ? {
      ...pointage({ salaryMillimes: s.monthly_salary_millimes, dailyHours: Number(s.daily_hours), restWeekday: s.rest_weekday, month, startDate: s.start_date, endDate: s.end_date, upTo: today < lastDay ? today : lastDay, shifts: mine }),
      openSince: isOpen ? hhmm(isOpen.clock_in) : null, openDay: isOpen ? localDay(new Date(isOpen.clock_in), tz) : null,
      shifts: mine.map((x) => ({ id: x.id, day: x.work_date, in: hhmm(x.clock_in), out: x.clock_out ? hhmm(x.clock_out) : null, minutes: shiftMinutes(x) })),
    } : null;
    if (att) due.due = Math.max(0, att.earnedMillimes - due.advances);
    return { ...s, daily_hours: Number(s.daily_hours), att, due, moves: (moves ?? []).filter((x) => x.staff_id === s.id).map((x) => ({ id: x.id, kind: x.salary_kind as "advance" | "salary", amount: x.amount_millimes, on: x.occurred_on, note: x.note })) };
  }));
  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("staff.subtitle")} />
      <FinanceTabs active="staff" />
      <StaffBoard month={month} today={today} rows={rows} />
    </div>
  );
}
