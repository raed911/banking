"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "@/lib/auth/owner";
import { createClient } from "@/lib/supabase/server";
import type { ActionState } from "@/lib/action";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, METHODS } from "./constants";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const tnd = z.string().trim().transform((s) => Number(s.replace(/\s/g, "").replace(",", "."))).pipe(z.number().positive().max(100_000_000));
const opt = (max: number) => z.string().trim().max(max).optional().or(z.literal(""));

export async function saveEntry(entryId: string | null, _: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId, user } = await requireOwner();
  const kind = z.enum(["income", "expense"]).safeParse(form.get("kind"));
  if (!kind.success) return { error: "validation" };
  const p = z.object({
    category: z.enum(kind.data === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES), amount: tnd, occurred_on: day,
    label: opt(120), note: opt(500), method: z.enum(METHODS).optional().or(z.literal("")),
    unpaid: z.string().optional(), due_on: day.optional().or(z.literal("")), attachment_path: opt(300),
  }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues.some((i) => i.path[0] === "amount") ? "invalid_amount" : "validation" };
  const v = p.data;
  if (v.attachment_path && !v.attachment_path.startsWith(`${merchantId}/`)) return { error: "validation" };
  const unpaid = kind.data === "expense" && v.unpaid === "on";
  const row = {
    category: v.category, amount_millimes: Math.round(v.amount * 1000), occurred_on: v.occurred_on, label: v.label || null, note: v.note || null,
    method: v.method || null, status: unpaid ? "unpaid" : "paid", due_on: unpaid ? v.due_on || null : null, paid_on: unpaid ? null : v.occurred_on,
    attachment_path: v.attachment_path || null,
  };
  const supabase = await createClient();
  const { error } = entryId
    ? await supabase.from("finance_entries").update(row).eq("id", z.uuid().parse(entryId))
    : await supabase.from("finance_entries").insert({ ...row, merchant_id: merchantId, kind: kind.data, created_by: user.id });
  if (error) return { error: "generic" };
  revalidatePath("/dashboard/finance");
  return { ok: true };
}

export async function markPaid(entryId: string, paidOn: string) {
  await requireOwner();
  const supabase = await createClient();
  await supabase.from("finance_entries").update({ status: "paid", paid_on: day.parse(paidOn) }).eq("id", z.uuid().parse(entryId));
  revalidatePath("/dashboard/finance");
}

export async function deleteEntry(entryId: string) {
  await requireOwner();
  const supabase = await createClient();
  const { data } = await supabase.from("finance_entries").select("attachment_path").eq("id", z.uuid().parse(entryId)).maybeSingle();
  const { error } = await supabase.from("finance_entries").delete().eq("id", entryId);
  if (!error && data?.attachment_path) await supabase.storage.from("finance-docs").remove([data.attachment_path]);
  revalidatePath("/dashboard/finance");
}

/** Short-lived link to view an invoice photo (private bucket). */
export async function attachmentUrl(path: string) {
  const { merchantId } = await requireOwner();
  if (!path.startsWith(`${merchantId}/`)) return null;
  const supabase = await createClient();
  const { data } = await supabase.storage.from("finance-docs").createSignedUrl(path, 120);
  return data?.signedUrl ?? null;
}

export async function saveRecurring(_: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId } = await requireOwner();
  const p = z.object({ label: z.string().trim().min(1).max(120), category: z.enum(EXPENSE_CATEGORIES), amount: tnd, day_of_month: z.coerce.number().int().min(1).max(28) }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.from("finance_recurring").insert({ merchant_id: merchantId, label: p.data.label, category: p.data.category, amount_millimes: Math.round(p.data.amount * 1000), day_of_month: p.data.day_of_month });
  if (error) return { error: "generic" };
  revalidatePath("/dashboard/finance");
  return { ok: true };
}

export async function setRecurringActive(id: string, active: boolean) {
  await requireOwner();
  const supabase = await createClient();
  await supabase.from("finance_recurring").update({ active }).eq("id", z.uuid().parse(id));
  revalidatePath("/dashboard/finance");
}

export async function deleteRecurring(id: string) {
  await requireOwner();
  const supabase = await createClient();
  await supabase.from("finance_recurring").delete().eq("id", z.uuid().parse(id));
  revalidatePath("/dashboard/finance");
}

// ───────── staff & salaries ─────────
const staffSchema = z.object({
  full_name: z.string().trim().min(1).max(120), job_title: opt(80), phone: opt(30), salary: tnd.or(z.literal("0").transform(() => 0)),
  pay_day: z.coerce.number().int().min(1).max(28), start_date: day, end_date: day.optional().or(z.literal("")), notes: opt(500),
});

export async function saveStaff(staffId: string | null, _: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId } = await requireOwner();
  const p = staffSchema.safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues.some((i) => i.path[0] === "salary") ? "invalid_amount" : "validation" };
  const v = p.data;
  if (v.end_date && v.end_date < v.start_date) return { error: "invalid_dates" };
  const row = { full_name: v.full_name, job_title: v.job_title || null, phone: v.phone || null, monthly_salary_millimes: Math.round(v.salary * 1000), pay_day: v.pay_day,
    start_date: v.start_date, end_date: v.end_date || null, notes: v.notes || null };
  const supabase = await createClient();
  const { error } = staffId
    ? await supabase.from("finance_staff").update(row).eq("id", z.uuid().parse(staffId))
    : await supabase.from("finance_staff").insert({ ...row, merchant_id: merchantId });
  if (error) return { error: "generic" };
  revalidatePath("/dashboard/finance/staff");
  return { ok: true };
}

export async function deleteStaff(staffId: string) {
  await requireOwner();
  const supabase = await createClient();
  await supabase.from("finance_staff").delete().eq("id", z.uuid().parse(staffId)); // past salary entries stay in the books
  revalidatePath("/dashboard/finance/staff");
}

export async function giveAdvance(staffId: string, month: string, _: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId, user } = await requireOwner();
  const p = z.object({ amount: tnd, given_on: day, method: z.enum(METHODS).optional().or(z.literal("")), note: opt(200) }).safeParse(Object.fromEntries(form));
  if (!p.success || !/^\d{4}-\d{2}$/.test(month)) return { error: "invalid_amount" };
  const supabase = await createClient();
  const { data: s } = await supabase.from("finance_staff").select("full_name").eq("id", z.uuid().parse(staffId)).single();
  if (!s) return { error: "generic" };
  const { error } = await supabase.from("finance_entries").insert({
    merchant_id: merchantId, kind: "expense", category: "salaries", amount_millimes: Math.round(p.data.amount * 1000), occurred_on: p.data.given_on, paid_on: p.data.given_on,
    label: `Avance · ${s.full_name}`, note: p.data.note || null, method: p.data.method || "cash", staff_id: staffId, salary_month: `${month}-01`, salary_kind: "advance", created_by: user.id,
  });
  if (error) return { error: "generic" };
  revalidatePath("/dashboard/finance", "layout");
  return { ok: true };
}

export async function paySalary(staffId: string, month: string, _: ActionState, form: FormData): Promise<ActionState> {
  await requireOwner();
  const p = z.object({ amount: tnd, paid_on: day, method: z.enum(METHODS) }).safeParse(Object.fromEntries(form));
  if (!p.success || !/^\d{4}-\d{2}$/.test(month)) return { error: "invalid_amount" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("pay_salary", { p_staff_id: z.uuid().parse(staffId), p_month: `${month}-01`, p_amount_millimes: Math.round(p.data.amount * 1000), p_method: p.data.method, p_paid_on: p.data.paid_on });
  if (error) return { error: "generic" };
  const r = data as { ok: boolean; error?: string };
  if (!r.ok) return { error: r.error ?? "generic" };
  revalidatePath("/dashboard/finance", "layout");
  return { ok: true };
}
