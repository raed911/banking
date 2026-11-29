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
