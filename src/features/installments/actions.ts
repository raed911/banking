"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMerchant } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { splitPlan } from "@/lib/installments/text";
import type { ActionState } from "@/lib/action";

const schema = z.object({
  title: z.string().trim().min(1).max(80),
  total: z.string().trim().regex(/^\d{1,7}([.,]\d{1,3})?$/),
  count: z.coerce.number().int().min(1).max(36),
  first_due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().trim().max(300).optional().or(z.literal("")),
});

export async function createInstallmentPlan(customerId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId, user } = await requireMerchant("customers.manage");
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "invalid" };
  const v = parsed.data;
  const total = Math.round(Number(v.total.replace(",", ".")) * 1000);
  if (total < v.count * 1000) return { error: "invalid" };
  const supabase = await createClient();
  const { data: c } = await supabase.from("customers").select("id").eq("id", z.uuid().parse(customerId)).eq("merchant_id", merchantId).is("deleted_at", null).maybeSingle();
  if (!c) return { error: "invalid" };
  const { data: plan, error } = await supabase.from("installment_plans").insert({ merchant_id: merchantId, customer_id: c.id, title: v.title, total_millimes: total, note: v.note || null, created_by: user.id }).select("id").single();
  if (error || !plan) return { error: "generic" };
  const rows = splitPlan(total, v.count, v.first_due).map((r) => ({ ...r, plan_id: plan.id, merchant_id: merchantId, customer_id: c.id }));
  const { error: e2 } = await supabase.from("installments").insert(rows);
  if (e2) { await supabase.from("installment_plans").delete().eq("id", plan.id); return { error: "generic" }; }
  revalidatePath(`/dashboard/customers/${c.id}`);
  return { ok: true };
}

export async function setInstallmentPaid(installmentId: string, paid: boolean) {
  await requireMerchant("customers.manage");
  const supabase = await createClient();
  const { data } = await supabase.from("installments").update({ paid_at: paid ? new Date().toISOString() : null }).eq("id", z.uuid().parse(installmentId)).select("customer_id").maybeSingle();
  if (data) revalidatePath(`/dashboard/customers/${data.customer_id}`);
}

export async function cancelInstallmentPlan(planId: string) {
  await requireMerchant("customers.manage");
  const supabase = await createClient();
  const { data } = await supabase.from("installment_plans").update({ status: "canceled" }).eq("id", z.uuid().parse(planId)).select("customer_id").maybeSingle();
  if (data) revalidatePath(`/dashboard/customers/${data.customer_id}`);
}
