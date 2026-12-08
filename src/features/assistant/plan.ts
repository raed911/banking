"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMerchant } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { ActionState } from "@/lib/action";

/** The merchant picks 1, 6 or 12 months of the assistant: an invoice to pay (activated by VAYRO once paid). */
export async function requestAssistantPlan(_: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId } = await requireMerchant("billing.manage");
  const parsed = z.object({ months: z.coerce.number().int().refine((m) => [1, 6, 12].includes(m)) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_assistant_invoice", { p_merchant_id: merchantId, p_months: parsed.data.months });
  if (error) return { error: error.code === "42501" ? "forbidden" : "generic" };
  revalidatePath("/dashboard/assistant");
  revalidatePath("/dashboard/billing");
  return { ok: true };
}
