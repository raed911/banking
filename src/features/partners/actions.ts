"use server";
import { revalidatePath, revalidateTag } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePartner, ADMIN_PARTNER_COOKIE } from "@/lib/auth/partner";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActionState } from "@/lib/action";

/** Activate or renew one of the partner's businesses with a fixed plan (price ≥ reference, or waits for VAYRO's approval). */
export async function activateMerchant(merchantId: string, planId: string, salePriceTnd: number | null, note?: string) {
  await requirePartner();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("partner_activate", {
    p_merchant_id: z.uuid().parse(merchantId), p_plan_id: z.uuid().parse(planId),
    p_sale_millimes: salePriceTnd == null ? undefined : Math.round(z.number().positive().max(100000).parse(salePriceTnd) * 1000),
    p_note: note?.slice(0, 300) || undefined,
  });
  const r = data as { ok: boolean; error?: string; pending?: boolean } | null;
  if (error || !r?.ok) return { ok: false as const, error: r?.error ?? "generic" };
  revalidatePath("/partner", "layout");
  return { ok: true as const, pending: !!r.pending };
}

/** The partner's look: logo, colours, contact shown to its businesses. */
export async function savePartnerBranding(_: ActionState, form: FormData): Promise<ActionState> {
  const { partner } = await requirePartner();
  const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
  const p = z.object({
    primary_color: hex, accent_color: hex,
    support_email: z.email().max(120).optional().or(z.literal("")), support_phone: z.string().trim().max(30).optional().or(z.literal("")),
    logo_path: z.string().max(300).optional().or(z.literal("")),
  }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "validation" };
  if (p.data.logo_path && !p.data.logo_path.startsWith(`partners/${partner.id}/`)) return { error: "forbidden" };
  const supabase = await createClient();
  const { error } = await supabase.from("partners").update({
    primary_color: p.data.primary_color, accent_color: p.data.accent_color,
    support_email: p.data.support_email || null, support_phone: p.data.support_phone || null, logo_path: p.data.logo_path || null,
  }).eq("id", partner.id);
  if (error) return { error: "generic" };
  revalidateTag("partners", "max");
  revalidatePath("/", "layout");
  return { ok: true };
}

/** VAYRO admin opens a partner's console (full rights, partner notified, 8 h). */
export async function enterPartner(partnerId: string) {
  await requirePlatformAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_enter_partner", { p_partner_id: z.uuid().parse(partnerId) });
  if (error) return { ok: false as const };
  (await cookies()).set(ADMIN_PARTNER_COOKIE, partnerId, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 8 * 3600 });
  redirect("/partner");
}

export async function leavePartner() {
  const jar = await cookies();
  const id = jar.get(ADMIN_PARTNER_COOKIE)?.value;
  jar.delete(ADMIN_PARTNER_COOKIE);
  redirect(id ? `/admin/partners/${id}` : "/admin");
}

/** Signed upload for the partner logo (partners/<id>/…) in the public brand bucket (the bucket's own policy is per merchant). */
export async function partnerLogoUploadUrl(ext: "png" | "jpeg" | "webp") {
  const { partner } = await requirePartner();
  const path = `partners/${partner.id}/logo-${crypto.randomUUID()}.${ext}`;
  const { data, error } = await createAdminClient().storage.from("brand-assets").createSignedUploadUrl(path);
  if (error || !data) return { ok: false as const };
  return { ok: true as const, path, token: data.token };
}

/** The partner enters one of ITS businesses as owner for a few hours (business notified, audited). */
export async function partnerEnterMerchant(merchantId: string, hours: number) {
  await requirePartner();
  const supabase = await createClient();
  const { data } = await supabase.rpc("partner_start_support", { p_merchant_id: z.uuid().parse(merchantId), p_hours: z.number().int().min(1).max(72).parse(hours) });
  const r = data as { ok?: boolean; error?: string } | null;
  if (!r?.ok) return { ok: false as const, error: r?.error ?? "generic" };
  revalidatePath("/", "layout");
  redirect("/dashboard");
}
