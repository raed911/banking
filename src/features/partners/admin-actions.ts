"use server";
import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { ActionState } from "@/lib/action";

const domainRe = /^[a-z0-9.-]+\.[a-z]{2,}$/;

/** Adds an existing account to a partner (the person first signs up on the sign-up page, confirmed by email code). */
async function addMember(partnerId: string, email: string) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("admin_add_partner_member", { p_partner_id: partnerId, p_email: email });
  const r = data as { ok?: boolean; error?: string } | null;
  return r?.ok ? { ok: true as const } : { ok: false as const, error: r?.error === "user_not_found" ? "user_not_found" : "generic" };
}

export async function createPartner(_: ActionState, form: FormData): Promise<ActionState> {
  await requirePlatformAdmin();
  const p = z.object({
    name: z.string().trim().min(2).max(80), slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,40}$/),
    domain: z.string().trim().toLowerCase().regex(domainRe).optional().or(z.literal("")),
    credit: z.coerce.number().min(0).max(10_000_000), share: z.coerce.number().min(0).max(100), trial: z.coerce.number().int().min(0).max(60),
    owner: z.email().optional().or(z.literal("")),
  }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "validation" };
  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("admin_create_partner", {
    p_name: p.data.name, p_slug: p.data.slug, p_domain: p.data.domain || undefined, p_credit_millimes: Math.round(p.data.credit * 1000), p_share: p.data.share, p_trial_days: p.data.trial,
  });
  if (error || !id) return { error: error?.code === "23505" ? "duplicate" : "generic" };
  if (p.data.owner) await addMember(id as string, p.data.owner); // no account yet → add it later from the partner page
  revalidateTag("partners", "max");
  redirect(`/admin/partners/${id}`);
}

export async function updatePartner(partnerId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const user = await requirePlatformAdmin();
  const p = z.object({
    name: z.string().trim().min(2).max(80), domain: z.string().trim().toLowerCase().regex(domainRe).optional().or(z.literal("")),
    credit: z.coerce.number().min(0).max(10_000_000), share: z.coerce.number().min(0).max(100), trial: z.coerce.number().int().min(0).max(60),
  }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "validation" };
  const db = createAdminClient();
  const row = { name: p.data.name, domain: p.data.domain || null, credit_limit_millimes: Math.round(p.data.credit * 1000), share_percent: p.data.share, trial_days: p.data.trial };
  const { error } = await db.from("partners").update(row).eq("id", z.uuid().parse(partnerId));
  if (error) return { error: error.code === "23505" ? "duplicate" : "generic" };
  await db.from("audit_logs").insert({ actor_id: user.id, actor_type: "admin", action: "partner.updated", entity_type: "partner", entity_id: partnerId, details: row });
  revalidateTag("partners", "max");
  revalidatePath(`/admin/partners/${partnerId}`);
  return { ok: true };
}

export async function addPartnerMember(partnerId: string, email: string) {
  await requirePlatformAdmin();
  const r = await addMember(z.uuid().parse(partnerId), z.email().parse(email.trim().toLowerCase()));
  revalidatePath(`/admin/partners/${partnerId}`);
  return r;
}

export async function decidePartnerPrice(activationId: string, approve: boolean) {
  await requirePlatformAdmin();
  const { data } = await (await createClient()).rpc("admin_decide_partner_price", { p_activation_id: z.uuid().parse(activationId), p_approve: approve });
  revalidatePath("/admin/partners", "layout");
  return data as { ok: boolean; error?: string };
}

export async function closePartnerStatement(partnerId: string) {
  await requirePlatformAdmin();
  const { data } = await (await createClient()).rpc("admin_close_partner_statement", { p_partner_id: z.uuid().parse(partnerId) });
  revalidatePath(`/admin/partners/${partnerId}`);
  return data as { ok: boolean; error?: string };
}

export async function markPartnerPaid(partnerId: string, settlementId: string, reference: string) {
  await requirePlatformAdmin();
  const { data } = await (await createClient()).rpc("admin_mark_partner_paid", { p_settlement_id: z.uuid().parse(settlementId), p_reference: reference.slice(0, 80) || undefined });
  revalidatePath(`/admin/partners/${partnerId}`);
  return data as { ok: boolean; error?: string };
}

export async function setPartnerActive(partnerId: string, active: boolean) {
  await requirePlatformAdmin();
  await (await createClient()).rpc("admin_set_partner_status", { p_partner_id: z.uuid().parse(partnerId), p_active: active });
  revalidateTag("partners", "max");
  revalidatePath(`/admin/partners/${partnerId}`);
}
