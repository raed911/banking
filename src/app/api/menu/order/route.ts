import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { clientIp, rateLimit } from "@/lib/request";
import { isMenuSlug } from "@/lib/menu/public";

const schema = z.object({
  slug: z.string().refine(isMenuSlug),
  table: z.number().int().min(1).max(999),
  items: z.array(z.object({ key: z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/), qty: z.number().int().min(1).max(20), opts: z.array(z.string().max(50)).max(40).optional() })).min(1).max(30),
  notes: z.string().max(300).nullish(),
  lang: z.enum(["fr", "ar", "en"]).optional(),
});

/** A guest sends an order from the table. The database prices it; only the choices are sent. */
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, error: "validation" }, { status: 400 });
  const v = parsed.data;
  const ip = await clientIp();
  if (!(await rateLimit(`menu-order:${ip}`, 40, 600)) || !(await rateLimit(`menu-order:${v.slug}:${v.table}:${ip}`, 10, 600))) {
    return Response.json({ ok: false, error: "rate_limited" }, { status: 429 });
  }
  const { data, error } = await createAdminClient().rpc("menu_place_order", {
    p_slug: v.slug, p_table: v.table, p_items: v.items.map((i) => ({ key: i.key, qty: i.qty, opts: i.opts ?? [] })),
    p_notes: v.notes?.trim() || undefined, p_lang: v.lang ?? "fr",
  });
  const r = data as { ok: boolean; error?: string; id?: string; number?: number; total_millimes?: number } | null;
  if (error || !r) return Response.json({ ok: false, error: "generic" }, { status: 500 });
  if (!r.ok) return Response.json({ ok: false, error: r.error ?? "generic" }, { status: 422 });
  return Response.json({ ok: true, id: r.id, number: r.number, total_millimes: r.total_millimes });
}
