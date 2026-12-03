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
export async function activateMerchant(merchantId: string, planId: string, salePriceTnd: number | null, note?: string, locations = 1) {
  await requirePartner();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("partner_activate", {
    p_merchant_id: z.uuid().parse(merchantId), p_plan_id: z.uuid().parse(planId),
    p_sale_millimes: salePriceTnd == null ? undefined : Math.round(z.number().positive().max(100000).parse(salePriceTnd) * 1000),
    p_note: note?.slice(0, 300) || undefined,
    p_locations: z.number().int().min(1).max(100).parse(locations),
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
  const { partner, adminView } = await requirePartner();
  const supabase = await createClient();
  const id = z.uuid().parse(merchantId), h = z.number().int().min(1).max(72).parse(hours);
  if (adminView) {
    // VAYRO admin looking at this partner's console: enters with VAYRO's own support access (only this partner's businesses here)
    const { data: m } = await supabase.from("merchants").select("partner_id").eq("id", id).maybeSingle();
    if (m?.partner_id !== partner.id) return { ok: false as const, error: "forbidden" };
    const { data: r, error } = await supabase.rpc("admin_start_support", { p_merchant_id: id, p_hours: h });
    if (error || !(r as { ok?: boolean } | null)?.ok) return { ok: false as const, error: "generic" };
    revalidatePath("/", "layout");
    redirect("/dashboard");
  }
  const { data } = await supabase.rpc("partner_start_support", { p_merchant_id: id, p_hours: h });
  const r = data as { ok?: boolean; error?: string } | null;
  if (!r?.ok) return { ok: false as const, error: r?.error ?? "generic" };
  revalidatePath("/", "layout");
  redirect("/dashboard");
}

/** The text of the partner's own home page (empty = default text of the visitor's language). */
export async function savePartnerLanding(_: ActionState, form: FormData): Promise<ActionState> {
  const { partner } = await requirePartner();
  const p = z.object({
    landing_title: z.string().trim().max(120), landing_subtitle: z.string().trim().max(400),
    landing_points: z.string().max(2000).transform((s) => s.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 6).map((l) => l.slice(0, 120)).join("\n")),
  }).safeParse({ landing_title: form.get("landing_title") ?? "", landing_subtitle: form.get("landing_subtitle") ?? "", landing_points: form.get("landing_points") ?? "" });
  if (!p.success) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.from("partners").update({
    landing_title: p.data.landing_title || null, landing_subtitle: p.data.landing_subtitle || null, landing_points: p.data.landing_points || null,
  }).eq("id", partner.id);
  if (error) return { error: "generic" };
  revalidateTag("partners", "max");
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Partner sets the prices it displays to its merchants (empty = reference price). */
export async function savePartnerPrices(_: ActionState, form: FormData): Promise<ActionState> {
  const { partner } = await requirePartner();
  const supabase = await createClient();
  const { data: plans } = await supabase.from("partner_plans").select("id").eq("partner_id", partner.id).eq("active", true);
  for (const p of plans ?? []) {
    const raw = String(form.get(`price_${p.id}`) ?? "").trim().replace(",", ".");
    const value = raw === "" ? null : Number(raw);
    if (value !== null && (!Number.isFinite(value) || value < 0 || value > 100000)) return { error: "validation" };
    const { error } = await supabase.rpc("partner_set_display_price", { p_plan_id: p.id, p_price_millimes: value === null ? null : Math.round(value * 1000) } as never);
    if (error) return { error: "generic" };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
