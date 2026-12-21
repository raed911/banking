import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { clientIp, rateLimit } from "@/lib/request";
import { isMenuSlug } from "@/lib/menu/public";
import { normalizePhone } from "@/lib/phone";

const text = (max: number) => z.string().trim().max(max).nullish();
const schema = z.object({
  slug: z.string().refine(isMenuSlug),
  kind: z.enum(["pickup", "delivery"]),
  items: z.array(z.object({ key: z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/), qty: z.number().int().min(1).max(20), opts: z.array(z.string().max(50)).max(40).optional() })).min(1).max(30),
  name: z.string().trim().min(1).max(80),
  phone: z.string().trim().min(6).max(24),
  lat: z.number().min(-90).max(90).nullish(),
  lng: z.number().min(-180).max(180).nullish(),
  address: text(200),
  address_notes: text(200),
  notes: text(300),
  lang: z.enum(["fr", "ar", "en"]).optional(),
});

/** An order from home (pickup or delivery). The database prices the dishes and the delivery; only choices travel. */
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, error: "validation" }, { status: 400 });
  const v = parsed.data;
  const phone = normalizePhone(v.phone);
  if (!phone) return Response.json({ ok: false, error: "invalid_phone" }, { status: 422 });
  const ip = await clientIp();
  // per IP, per phone and per restaurant (the database also caps open orders per phone and orders per hour)
  if (!(await rateLimit(`menu-online:${ip}`, 12, 3600)) || !(await rateLimit(`menu-online-phone:${phone}`, 8, 3600))
      || !(await rateLimit(`menu-online-merchant:${v.slug}`, 400, 3600))) {
    return Response.json({ ok: false, error: "rate_limited" }, { status: 429 });
  }
  const { data, error } = await createAdminClient().rpc("menu_place_online_order", {
    p_slug: v.slug, p_kind: v.kind, p_items: v.items.map((i) => ({ key: i.key, qty: i.qty, opts: i.opts ?? [] })),
    p_name: v.name, p_phone: phone, p_lat: v.lat ?? undefined, p_lng: v.lng ?? undefined,
    p_address: v.address || undefined, p_address_notes: v.address_notes || undefined, p_notes: v.notes || undefined, p_lang: v.lang ?? "fr",
  });
  const r = data as { ok: boolean; error?: string; id?: string; number?: number; token?: string; food?: number; fee?: number; total?: number } | null;
  if (error || !r) return Response.json({ ok: false, error: "generic" }, { status: 500 });
  if (!r.ok) return Response.json({ ok: false, error: r.error ?? "generic" }, { status: 422 });
  return Response.json({ ok: true, number: r.number, token: r.token, food: r.food, fee: r.fee, total: r.total });
}
