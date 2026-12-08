"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { ActionState } from "@/lib/action";

const months = z.coerce.number().int().refine((m) => [1, 6, 12].includes(m));

/** Records an assistant payment (cash, transfer…): activates or extends the merchant's assistant. */
export async function recordAssistantPayment(merchantId: string, _: ActionState, form: FormData): Promise<ActionState> {
  await requirePlatformAdmin();
  const parsed = z.object({
    months, amount: z.coerce.number().min(0).max(1_000_000),
    method: z.enum(["cash", "bank_transfer", "card", "cheque", "other"]), reference: z.string().trim().max(80).optional(),
    invoice_id: z.uuid().optional().or(z.literal("")),
  }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "validation" };
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_record_assistant_payment", {
    p_merchant_id: z.uuid().parse(merchantId), p_months: v.months, p_amount_millimes: Math.round(v.amount * 1000), p_method: v.method,
    p_reference: v.reference || undefined, p_invoice_id: v.invoice_id || undefined,
  });
  if (error) return { error: error.message.includes("invoice_already_paid") ? "invoice_already_paid" : error.code === "42501" ? "forbidden" : "generic" };
  revalidatePath(`/admin/merchants/${merchantId}`);
  revalidatePath("/admin", "layout");
  return { ok: true, data: data as Record<string, unknown> };
}

/** Assistant prices (TTC) and monthly reply cap per duration. */
export async function updateAssistantPrices(_: ActionState, form: FormData): Promise<ActionState> {
  await requirePlatformAdmin();
  const supabase = await createClient();
  for (const m of [1, 6, 12]) {
    const p = z.object({ amount: z.coerce.number().positive().max(1_000_000), cap: z.coerce.number().int().min(1).max(100_000) })
      .safeParse({ amount: form.get(`amount:${m}`), cap: form.get(`cap:${m}`) });
    if (!p.success) return { error: "validation" };
    const { error } = await supabase.from("assistant_prices").update({ amount_millimes: Math.round(p.data.amount * 1000), reply_cap: p.data.cap, updated_at: new Date().toISOString() }).eq("months", m);
    if (error) return { error: "generic" };
  }
  revalidatePath("/admin/plans");
  return { ok: true };
}
