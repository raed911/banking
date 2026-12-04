"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { ActionState } from "@/lib/action";

/** SQL null for a nullable RPC argument (the generated types mark every argument as required). */
const NULL = null as unknown as string;

const RepSchema = z.object({
  full_name: z.string().trim().min(2).max(80),
  email: z.email().max(120),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  code: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{2,29}$/),
  salary: z.coerce.number().min(0).max(100000),
  first_rate: z.coerce.number().min(0).max(100),
  renewal_rate: z.coerce.number().min(0).max(100),
  target: z.coerce.number().int().min(0).max(1000),
  bonus: z.coerce.number().min(0).max(100000),
  start: z.iso.date(),
  end: z.iso.date().optional().or(z.literal("")),
});

/** Create (no id) or update a sales rep: salary, commission rates, monthly target and bonus. */
export async function saveSalesRep(id: string | null, _: ActionState, form: FormData): Promise<ActionState> {
  await requirePlatformAdmin();
  const p = RepSchema.safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "validation" };
  const d = p.data;
  const { data, error } = await (await createClient()).rpc("admin_save_sales_rep", {
    p_id: id ? z.uuid().parse(id) : NULL,
    p_full_name: d.full_name, p_email: d.email.toLowerCase(), p_phone: d.phone || NULL, p_code: d.code,
    p_salary_millimes: Math.round(d.salary * 1000), p_first_rate: d.first_rate, p_renewal_rate: d.renewal_rate,
    p_target: d.target, p_bonus_millimes: Math.round(d.bonus * 1000), p_start: d.start, p_end: d.end || NULL,
  });
  if (error) return { error: error.code === "23505" ? "code_taken" : "generic" };
  revalidatePath("/admin/sales", "layout");
  if (!id) redirect(`/admin/sales/${data}`);
  return { ok: true };
}

/** Credit a business to a rep (or remove it with rep = null). */
export async function setMerchantSalesRep(merchantId: string, repId: string | null, pagePath: string) {
  await requirePlatformAdmin();
  const { error } = await (await createClient()).rpc("admin_set_merchant_sales_rep", { p_merchant_id: z.uuid().parse(merchantId), p_rep: repId ? z.uuid().parse(repId) : NULL });
  revalidatePath(pagePath);
  return { ok: !error };
}

/** Mark a rep's month as paid; the amounts are frozen from then on. */
export async function paySalesMonth(repId: string, month: string) {
  await requirePlatformAdmin();
  const { error } = await (await createClient()).rpc("admin_pay_sales_month", { p_rep: z.uuid().parse(repId), p_month: z.iso.date().parse(month) });
  revalidatePath(`/admin/sales/${repId}`);
  revalidatePath("/admin/sales");
  if (error) return { ok: false as const, error: error.message.includes("already_paid") ? "already_paid" : "generic" };
  return { ok: true as const };
}

/** The rep opens their demo business (created on first use) to show prospects how it works. */
export async function openSalesDemo() {
  const { error } = await (await createClient()).rpc("sales_rep_demo");
  if (error) redirect("/sales?demo=error");
  revalidatePath("/", "layout");
  redirect("/dashboard");
}
