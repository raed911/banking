"use server";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { refreshWalletCoupon } from "@/lib/wallet/sync";
import { z } from "zod";
import { requireMerchant } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { ActionState } from "@/lib/action";

const schema = z.object({
  name: z.string().trim().min(2).max(80),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{3,24}$/),
  kind: z.enum(["percent", "fixed", "free_item", "custom"]),
  value: z.union([z.literal(""), z.coerce.number().positive().max(100000)]).optional(),
  status: z.enum(["draft", "active", "paused", "archived"]),
  starts_at: z.string().optional().or(z.literal("")),
  ends_at: z.string().optional().or(z.literal("")),
  max_redemptions: z.union([z.literal(""), z.coerce.number().int().positive()]).optional(),
  per_customer_limit: z.coerce.number().int().min(1).max(1000).default(1),
  terms: z.string().trim().max(500).optional().or(z.literal("")),
});

export async function saveCoupon(couponId: string | null, _: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId } = await requireMerchant("coupons.manage");
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "validation" };
  const v = parsed.data;
  if ((v.kind === "percent" || v.kind === "fixed") && !v.value) return { error: "validation" };
  if (v.kind === "percent" && Number(v.value) > 100) return { error: "validation" };
  const row = {
    name: v.name, kind: v.kind, value: v.value === "" || v.value === undefined ? null : v.value, status: v.status,
    starts_at: v.starts_at ? new Date(v.starts_at).toISOString() : null, ends_at: v.ends_at ? new Date(v.ends_at).toISOString() : null,
    max_redemptions: v.max_redemptions === "" || v.max_redemptions === undefined ? null : v.max_redemptions, per_customer_limit: v.per_customer_limit, terms: v.terms || null,
  };
  const supabase = await createClient();
  const { error } = couponId
    ? await supabase.from("coupons").update(row).eq("id", z.uuid().parse(couponId))
    : await supabase.from("coupons").insert({ ...row, code: v.code, merchant_id: merchantId });
  if (error) return { error: error.code === "23505" ? "duplicate" : error.code === "23514" ? "validation" : "generic" };
  revalidatePath("/dashboard/coupons");
  return { ok: true };
}

export async function deleteCoupon(couponId: string) {
  await requireMerchant("coupons.manage");
  const supabase = await createClient();
  const { error } = await supabase.from("coupons").delete().eq("id", z.uuid().parse(couponId));
  if (error) await supabase.from("coupons").update({ status: "archived" }).eq("id", couponId);
  revalidatePath("/dashboard/coupons");
}

export async function reviewFraudSignal(signalId: string) {
  const { user } = await requireMerchant("cards.adjust");
  const supabase = await createClient();
  await supabase.from("fraud_signals").update({ reviewed_at: new Date().toISOString(), reviewed_by: user.id }).eq("id", z.uuid().parse(signalId));
  revalidatePath("/dashboard/transactions");
}

const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
const designSchema = z.object({
  background_color: hex, foreground_color: hex, label_color: hex, accent_color: hex,
  logo_text: z.string().trim().max(40).optional().or(z.literal("")),
  logo_path: z.string().max(300).nullable().optional(),
  strip_path: z.string().max(300).nullable().optional(),
});

/** Saves a coupon's own Wallet design (or clears it to follow the loyalty card); coupons already given are re-published. */
export async function saveCouponDesign(couponId: string, reset: boolean, _: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId } = await requireMerchant("coupons.manage");
  const raw = Object.fromEntries(form);
  let row: { background_color: string | null; foreground_color: string | null; label_color: string | null; accent_color: string | null; logo_text: string | null; logo_path: string | null; strip_path: string | null };
  if (reset) {
    row = { background_color: null, foreground_color: null, label_color: null, accent_color: null, logo_text: null, logo_path: null, strip_path: null };
  } else {
    const parsed = designSchema.safeParse({ ...raw, logo_path: raw.logo_path || null, strip_path: raw.strip_path || null });
    if (!parsed.success) return { error: "validation" };
    for (const p of [parsed.data.logo_path, parsed.data.strip_path]) if (p && !p.startsWith(`${merchantId}/`)) return { error: "forbidden" };
    row = { ...parsed.data, logo_text: parsed.data.logo_text || null, logo_path: parsed.data.logo_path ?? null, strip_path: parsed.data.strip_path ?? null };
  }
  const supabase = await createClient();
  const id = z.uuid().parse(couponId);
  const { error } = await supabase.from("coupons").update(row).eq("id", id);
  if (error) return { error: "generic" };
  after(async () => {
    const { data } = await createAdminClient().from("issued_coupons").select("id").eq("coupon_id", id).eq("status", "active").limit(500);
    for (const ic of data ?? []) await refreshWalletCoupon(ic.id).catch(() => undefined);
  });
  revalidatePath("/dashboard/coupons", "layout");
  return { ok: true };
}
