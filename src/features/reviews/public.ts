"use server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActionState } from "@/lib/action";

const Schema = z.object({
  token: z.string().min(8).max(100).optional(),
  merchant: z.uuid().optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  message: z.string().trim().min(1).max(1000),
  contact: z.string().trim().max(120).optional(),
});

/** Private message from a customer to the business (no login; the RPC rate-limits). */
export async function submitFeedback(_: ActionState, form: FormData): Promise<ActionState> {
  const raw = Object.fromEntries([...form.entries()].filter(([, v]) => v !== ""));
  const p = Schema.safeParse(raw);
  if (!p.success || (!p.data.token && !p.data.merchant)) return { error: "validation" };
  const { data, error } = await createAdminClient().rpc("submit_feedback", {
    p_token: p.data.token ?? null, p_merchant: p.data.token ? null : p.data.merchant ?? null,
    p_rating: p.data.rating ?? null, p_message: p.data.message, p_contact: p.data.contact ?? null,
  } as never);
  if (error) return { error: "generic" };
  const r = data as { ok: boolean; error?: string };
  return r.ok ? { ok: true } : { error: r.error ?? "generic" };
}
