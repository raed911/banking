import { z } from "zod";

/**
 * Menu (table ordering with 3D / AR): pure rules shared by the dashboard, the public routes and the tests.
 * The database (supabase/migrations/*_menu.sql) is the source of truth for prices: `menu_place_order`
 * runs the same selection rules as `resolveSelection` below. Money is in millimes (1 TND = 1000).
 */

export const MENU_LANGS = ["fr", "ar", "en"] as const;
export type MenuLang = (typeof MENU_LANGS)[number];
export type I18nText = Partial<Record<MenuLang, string>>;

export const MENU_CATEGORIES = ["starters", "mains", "desserts", "drinks"] as const;
export type MenuCategory = (typeof MENU_CATEGORIES)[number];

/** The four designs of the public menu. */
export const MENU_THEMES = ["noir", "trattoria", "omakase", "blanc"] as const;
export type MenuTheme = (typeof MENU_THEMES)[number];

export const MENU_ALLERGENS = ["gluten", "egg", "fish", "sesame", "nuts", "milk", "shellfish", "soy", "peanuts"] as const;

export const ORDER_STEPS = ["new", "confirmed", "preparing", "served", "paid"] as const;
export type OrderStatus = (typeof ORDER_STEPS)[number] | "cancelled";

export type MenuChoice = { id: string; name: I18nText; price: number; default?: boolean };
export type MenuGroup = { id: string; title: I18nText; min: number; max: number; choices: MenuChoice[] };

/** First non-empty text: the language asked, then French, Arabic, English. */
export function pickText(t: I18nText | null | undefined, lang: MenuLang | string = "fr"): string {
  if (!t) return "";
  return (t as Record<string, string | undefined>)[lang]?.trim() || t.fr?.trim() || t.ar?.trim() || t.en?.trim() || "";
}

// ───────── options: sizes, extras, doneness… (a selection is "groupId:choiceId") ─────────

export const optKey = (g: Pick<MenuGroup, "id">, c: Pick<MenuChoice, "id">) => `${g.id}:${c.id}`;

/** Required groups start on their default choice(s), then the first ones, like the restaurant serves the dish. */
export function defaultChoices(g: MenuGroup): MenuChoice[] {
  return g.choices.map((c, i) => ({ c, i })).sort((a, b) => Number(!!b.c.default) - Number(!!a.c.default) || a.i - b.i).slice(0, g.min).map(({ c }) => c);
}

export function defaultSelection(groups: MenuGroup[]): string[] {
  return groups.flatMap((g) => defaultChoices(g).map((c) => optKey(g, c)));
}

export type ResolvedChoice = { group: MenuGroup; choice: MenuChoice };

/**
 * What the guest gets for a selection (mirror of `menu_place_order`): unknown keys are ignored, a required group
 * left short takes its default choice(s), more choices than a group allows is refused.
 */
export function resolveSelection(groups: MenuGroup[], selected: readonly string[]): { ok: true; picked: ResolvedChoice[] } | { ok: false; error: "too_many_choices"; group: string } {
  const sel = new Set(selected.slice(0, 40));
  const picked: ResolvedChoice[] = [];
  for (const g of groups) {
    let mine = g.choices.filter((c) => sel.has(optKey(g, c)));
    if (mine.length < g.min) mine = defaultChoices(g);
    if (mine.length > g.max) return { ok: false, error: "too_many_choices", group: g.id };
    mine.forEach((choice) => picked.push({ group: g, choice }));
  }
  return { ok: true, picked };
}

/** Unit price in millimes for a dish with this selection (never below zero), or null when the selection is refused. */
export function unitPrice(basePrice: number, groups: MenuGroup[], selected: readonly string[]): number | null {
  const r = resolveSelection(groups, selected);
  if (!r.ok) return null;
  return Math.max(0, basePrice + r.picked.reduce((s, p) => s + p.choice.price, 0));
}

/** The order total in millimes (quantities capped at 20, like the database), or null if a line is refused or unknown. */
export function orderTotal(dishes: { key: string; price: number; options: MenuGroup[] }[], lines: { key: string; qty: number; opts?: string[] }[]): number | null {
  let total = 0;
  for (const l of lines) {
    const d = dishes.find((x) => x.key === l.key);
    if (!d) return null;
    const u = unitPrice(d.price, d.options, l.opts ?? []);
    if (u === null) return null;
    total += u * Math.max(1, Math.min(20, Math.floor(l.qty) || 1));
  }
  return total;
}

// ───────── validation (the database checks the same shapes) ─────────

const idRe = /^[a-z0-9_-]{1,24}$/;
const i18n = (max: number) => z.object({ fr: z.string().trim().max(max).optional(), ar: z.string().trim().max(max).optional(), en: z.string().trim().max(max).optional() }).strict()
  .transform((t) => Object.fromEntries(Object.entries(t).filter(([, v]) => v)) as I18nText);
const millimes = z.number().int().min(-100_000_000).max(100_000_000);

export const choiceSchema = z.object({ id: z.string().regex(idRe), name: i18n(60), price: millimes, default: z.boolean().optional() })
  .refine((c) => pickText(c.name) !== "", { message: "name" });
export const groupSchema = z.object({ id: z.string().regex(idRe), title: i18n(60), min: z.number().int().min(0).max(20), max: z.number().int().min(1).max(20), choices: z.array(choiceSchema).min(1).max(20) })
  .refine((g) => g.min <= g.max && g.choices.length >= g.min, { message: "min_max" })
  .refine((g) => new Set(g.choices.map((c) => c.id)).size === g.choices.length, { message: "duplicate_choice" })
  .refine((g) => pickText(g.title) !== "", { message: "title" });
export const optionsSchema = z.array(groupSchema).max(10).refine((gs) => new Set(gs.map((g) => g.id)).size === gs.length, { message: "duplicate_group" });

/** Parses the options JSON sent by the dish form; `default` is only kept when true. */
export function parseOptions(json: string): MenuGroup[] | null {
  let raw: unknown;
  try { raw = JSON.parse(json || "[]"); } catch { return null; }
  const r = optionsSchema.safeParse(raw);
  if (!r.success) return null;
  return r.data.map((g) => ({ ...g, choices: g.choices.map(({ default: d, ...c }) => (d ? { ...c, default: true } : c)) }));
}

/** An id for a new group or choice, from its name ("Grande taille" → "grande-taille"), unique among `taken`. */
export function makeId(name: string, taken: readonly string[], max = 24): string {
  const base = slugify(name).slice(0, max - 3) || "x";
  let id = base;
  for (let i = 2; taken.includes(id); i++) id = `${base}-${i}`;
  return id;
}

export function slugify(s: string): string {
  return s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** A dish key (used in links and orders) from its names: the French or English name, else "plat". */
export function dishKey(name: I18nText, taken: readonly string[]): string {
  const base = (slugify(name.fr ?? "") || slugify(name.en ?? "") || "plat").slice(0, 34).replace(/-+$/, "");
  let key = base;
  for (let i = 2; taken.includes(key); i++) key = `${base}-${i}`;
  return key;
}

/** "12,5" / "12.500" / "12" (TND) → millimes; "" → null; anything else → NaN. */
export function parseTnd(input: string | null | undefined): number | null {
  const s = (input ?? "").trim().replace(/\s/g, "").replace(",", ".");
  if (!s) return null;
  if (!/^-?\d{1,6}(\.\d{1,3})?$/.test(s)) return Number.NaN;
  return Math.round(Number(s) * 1000);
}

/** Millimes → "12.5" (no currency sign: the menu shows it once, by the total). */
export function formatTnd(millimes: number): string {
  return String(Number((millimes / 1000).toFixed(3)));
}

// ───────── the order board ─────────

/** The next step a staff button moves an order to, or null when it is done. */
export function nextStatus(s: OrderStatus): OrderStatus | null {
  const i = (ORDER_STEPS as readonly string[]).indexOf(s);
  return i >= 0 && i < ORDER_STEPS.length - 1 ? ORDER_STEPS[i + 1]! : null;
}

/** Mirror of `menu_set_order_status`: forward only, cancel before the order is served. */
export function canMoveTo(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return true;
  if (from === "paid" || from === "cancelled") return false;
  if (to === "cancelled") return from !== "served";
  return (ORDER_STEPS as readonly string[]).indexOf(to) > (ORDER_STEPS as readonly string[]).indexOf(from);
}

export type BillOrderItem = { dish_key: string; name: I18nText; qty: number; unit_price_millimes: number; options: { name: I18nText }[] };
export type BillOrder = { table_no: number; status: OrderStatus; total_millimes: number; items: BillOrderItem[] };

/** A table's bill: its open orders merged line by line (a large pizza and a medium one stay two lines). */
export function tableBill(orders: BillOrder[], table: number, lang: MenuLang = "fr") {
  const open = orders.filter((o) => o.table_no === table && o.status !== "paid" && o.status !== "cancelled");
  const lines = new Map<string, { name: string; opts: string; qty: number; total: number }>();
  for (const o of open) for (const it of o.items) {
    const opts = (it.options ?? []).map((x) => pickText(x.name, lang)).filter(Boolean).join(" · ");
    const k = `${it.dish_key}|${opts}|${it.unit_price_millimes}`;
    const l = lines.get(k) ?? { name: pickText(it.name, lang) || it.dish_key, opts, qty: 0, total: 0 };
    l.qty += it.qty; l.total += it.qty * it.unit_price_millimes;
    lines.set(k, l);
  }
  return { orders: open.length, lines: [...lines.values()], total: open.reduce((s, o) => s + o.total_millimes, 0) };
}

/** Tables that have something to pay, in order. */
export function openTables(orders: Pick<BillOrder, "table_no" | "status">[]): number[] {
  return [...new Set(orders.filter((o) => o.status !== "paid" && o.status !== "cancelled").map((o) => o.table_no))].sort((a, b) => a - b);
}

/** The public link of a table (what its QR code opens). */
export function tableUrl(base: string, slug: string, table?: number) {
  return `${base.replace(/\/+$/, "")}/m/${encodeURIComponent(slug)}${table ? `?t=${table}` : ""}`;
}
