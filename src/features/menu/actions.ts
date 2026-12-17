"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMerchant } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import type { ActionState } from "@/lib/action";
import { MENU_ALLERGENS, MENU_CATEGORIES, MENU_THEMES, dishKey, parseOptions, parseTnd, type I18nText } from "@/lib/menu/core";
import { DEMO_DISHES, isMenuAssetUrl, libraryAsset } from "@/lib/menu/library";
import type { Json as AnyJson } from "@/lib/supabase/types";

type Json = NonNullable<AnyJson>;

type Result = { ok: true } | { ok: false; error: string };

/** The menu is free for every business whose VAYRO access is active (trial or paid), like every other feature. */
async function manager() {
  const { merchantId } = await requireMerchant("settings.manage");
  const supabase = await createClient();
  const { data: entitled } = await supabase.rpc("merchant_is_entitled", { p_merchant: merchantId });
  return { merchantId, supabase, entitled: entitled === true };
}

const text = (form: FormData, prefix: string, max: number): I18nText => {
  const out: I18nText = {};
  for (const l of ["fr", "ar", "en"] as const) {
    const v = String(form.get(`${prefix}_${l}`) ?? "").trim().slice(0, max);
    if (v) out[l] = v;
  }
  return out;
};

const done = (): Result => { revalidatePath("/dashboard/menu", "layout"); return { ok: true }; };

// ───────── set-up & design ─────────

/** First visit: the menu is created (online, design "noir") with tables 1–10. */
export async function setupMenu(): Promise<Result> {
  const { merchantId, supabase, entitled } = await manager();
  if (!entitled) return { ok: false, error: "subscription_inactive" };
  const { error } = await supabase.from("menu_settings").upsert({ merchant_id: merchantId }, { onConflict: "merchant_id", ignoreDuplicates: true });
  if (error) return { ok: false, error: "generic" };
  const { count } = await supabase.from("menu_tables").select("id", { count: "exact", head: true }).eq("merchant_id", merchantId);
  if (!count) await supabase.from("menu_tables").insert(Array.from({ length: 10 }, (_, i) => ({ merchant_id: merchantId, number: i + 1 })));
  return done();
}

const settingsSchema = z.object({ theme: z.enum(MENU_THEMES) });

export async function saveMenuSettings(_: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId, supabase, entitled } = await manager();
  if (!entitled) return { error: "subscription_inactive" };
  const parsed = settingsSchema.safeParse({ theme: form.get("theme") });
  if (!parsed.success) return { error: "validation" };
  const { error } = await supabase.from("menu_settings").upsert({
    merchant_id: merchantId, theme: parsed.data.theme, enabled: form.get("enabled") === "on", ordering_enabled: form.get("ordering_enabled") === "on",
    name: text(form, "name", 60) as Json, tagline: text(form, "tagline", 120) as Json,
  }, { onConflict: "merchant_id" });
  if (error) return { error: "generic" };
  done();
  return { ok: true };
}

// ───────── dishes ─────────

const url = z.string().trim().max(500).optional().or(z.literal(""));
const dishSchema = z.object({
  id: z.uuid().optional().or(z.literal("")),
  category: z.enum(MENU_CATEGORIES),
  price: z.string().max(12),
  prep_minutes: z.coerce.number().int().min(0).max(240),
  kcal: z.string().max(6).optional().or(z.literal("")),
  spicy: z.coerce.number().int().min(0).max(2),
  sort: z.coerce.number().int().min(-9999).max(9999).default(0),
  image_url: url, model_url: url, ios_model_url: url,
  options: z.string().max(40_000),
});

export async function saveDish(_: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId, supabase, entitled } = await manager();
  if (!entitled) return { error: "subscription_inactive" };
  const parsed = dishSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "validation" };
  const v = parsed.data;
  const name = text(form, "name", 80);
  if (!Object.keys(name).length) return { error: "name_required", fieldErrors: { name: "required" } };
  const price = parseTnd(v.price);
  if (price === null || Number.isNaN(price) || price < 0) return { error: "invalid_price", fieldErrors: { price: "invalid" } };
  const kcal = v.kcal ? Number(v.kcal) : null;
  if (kcal !== null && (!Number.isInteger(kcal) || kcal < 0 || kcal > 10000)) return { error: "validation" };
  const options = parseOptions(v.options);
  if (!options) return { error: "invalid_options" };
  const base = publicEnv.NEXT_PUBLIC_SUPABASE_URL;
  const links = { image_url: v.image_url || null, model_url: v.model_url || null, ios_model_url: v.ios_model_url || null };
  if (Object.values(links).some((l) => l && !isMenuAssetUrl(base, l))) return { error: "invalid_file" };
  const allergens = form.getAll("allergens").map(String).filter((a) => (MENU_ALLERGENS as readonly string[]).includes(a));
  const row = {
    category: v.category, name: name as Json, description: text(form, "description", 400) as Json, price_millimes: price, kcal,
    spicy: v.spicy, prep_minutes: v.prep_minutes, allergens, popular: form.get("popular") === "on", available: form.get("available") === "on",
    sort: v.sort, options: options as unknown as Json, ...links,
  };
  if (v.id) {
    const { error, count } = await supabase.from("menu_dishes").update(row, { count: "exact" }).eq("id", v.id).eq("merchant_id", merchantId);
    if (error || !count) return { error: "generic" };
  } else {
    const { data: keys } = await supabase.from("menu_dishes").select("key").eq("merchant_id", merchantId);
    const { error } = await supabase.from("menu_dishes").insert({ ...row, merchant_id: merchantId, key: dishKey(name, (keys ?? []).map((k) => k.key)) });
    if (error) return { error: "generic" };
  }
  done();
  return { ok: true };
}

export async function setDishAvailable(id: string, available: boolean): Promise<Result> {
  const { merchantId, supabase } = await manager();
  const { error } = await supabase.from("menu_dishes").update({ available }).eq("id", z.uuid().parse(id)).eq("merchant_id", merchantId);
  return error ? { ok: false, error: "generic" } : done();
}

export async function deleteDish(id: string): Promise<Result> {
  const { merchantId, supabase } = await manager();
  const { error } = await supabase.from("menu_dishes").delete().eq("id", z.uuid().parse(id)).eq("merchant_id", merchantId);
  return error ? { ok: false, error: "generic" } : done();
}

/** Adds VAYRO's example dishes (with their 3D model) that the menu does not have yet. */
export async function addExampleDishes(): Promise<Result> {
  const { merchantId, supabase, entitled } = await manager();
  if (!entitled) return { ok: false, error: "subscription_inactive" };
  const { data: existing } = await supabase.from("menu_dishes").select("key").eq("merchant_id", merchantId);
  const have = new Set((existing ?? []).map((d) => d.key));
  const rows = DEMO_DISHES.filter((d) => !have.has(d.key)).map((d, i) => ({
    merchant_id: merchantId, key: d.key, category: d.category, name: d.name as Json, description: d.description as Json, price_millimes: d.price,
    kcal: d.kcal, spicy: d.spicy, prep_minutes: d.prep, allergens: d.allergens, popular: d.popular, options: d.options as unknown as Json,
    sort: 100 + i, ...libraryAsset(publicEnv.NEXT_PUBLIC_SUPABASE_URL, d.key),
  }));
  if (!rows.length) return { ok: true };
  const { error } = await supabase.from("menu_dishes").insert(rows);
  return error ? { ok: false, error: "generic" } : done();
}

// ───────── tables ─────────

/** Adds the tables from..to that do not exist yet (at most 200 at once). */
export async function addTables(from: number, to: number): Promise<Result> {
  const { merchantId, supabase, entitled } = await manager();
  if (!entitled) return { ok: false, error: "subscription_inactive" };
  const a = Math.trunc(from), b = Math.trunc(to);
  if (!(a >= 1 && b <= 999 && a <= b && b - a < 200)) return { ok: false, error: "validation" };
  const { data } = await supabase.from("menu_tables").select("number").eq("merchant_id", merchantId);
  const have = new Set((data ?? []).map((t) => t.number));
  const rows = Array.from({ length: b - a + 1 }, (_, i) => a + i).filter((n) => !have.has(n)).map((number) => ({ merchant_id: merchantId, number }));
  if (!rows.length) return { ok: true };
  const { error } = await supabase.from("menu_tables").insert(rows);
  return error ? { ok: false, error: "generic" } : done();
}

export async function updateTable(id: string, patch: { label?: string | null; active?: boolean }): Promise<Result> {
  const { merchantId, supabase } = await manager();
  const label = patch.label === undefined ? undefined : (patch.label ?? "").trim().slice(0, 40) || null;
  const { error } = await supabase.from("menu_tables").update({ ...(label !== undefined && { label }), ...(patch.active !== undefined && { active: patch.active }) })
    .eq("id", z.uuid().parse(id)).eq("merchant_id", merchantId);
  return error ? { ok: false, error: "generic" } : done();
}

export async function deleteTable(id: string): Promise<Result> {
  const { merchantId, supabase } = await manager();
  const { error } = await supabase.from("menu_tables").delete().eq("id", z.uuid().parse(id)).eq("merchant_id", merchantId);
  return error ? { ok: false, error: "generic" } : done();
}

// ───────── service: orders, calls, bills (counter staff) ─────────

const STATUSES = ["confirmed", "preparing", "served", "paid", "cancelled"] as const;

export async function setOrderStatus(id: string, status: (typeof STATUSES)[number]): Promise<Result> {
  await requireMerchant("cards.earn");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("menu_set_order_status", { p_order_id: z.uuid().parse(id), p_status: z.enum(STATUSES).parse(status) });
  const r = data as { ok: boolean; error?: string } | null;
  return error || !r?.ok ? { ok: false, error: r?.error ?? "generic" } : { ok: true };
}

export async function closeCall(id: string): Promise<Result> {
  await requireMerchant("cards.earn");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("menu_close_call", { p_call_id: z.uuid().parse(id) });
  const r = data as { ok: boolean; error?: string } | null;
  return error || !r?.ok ? { ok: false, error: r?.error ?? "generic" } : { ok: true };
}

export async function payTable(table: number): Promise<Result> {
  const { merchantId } = await requireMerchant("cards.earn");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("menu_pay_table", { p_merchant_id: merchantId, p_table: z.number().int().min(1).max(999).parse(table) });
  const r = data as { ok: boolean; error?: string } | null;
  return error || !r?.ok ? { ok: false, error: r?.error ?? "generic" } : { ok: true };
}
