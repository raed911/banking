import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { clientIp, rateLimit } from "@/lib/request";
import { isMenuSlug } from "@/lib/menu/public";

const schema = z.object({ slug: z.string().refine(isMenuSlug), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });

/** The delivery fee for a pin on the map, computed by the database from the restaurant's settings. */
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, error: "validation" }, { status: 400 });
  const v = parsed.data;
  if (!(await rateLimit(`menu-quote:${await clientIp()}`, 120, 600))) return Response.json({ ok: false, error: "rate_limited" }, { status: 429 });
  const { data, error } = await createAdminClient().rpc("menu_delivery_quote", { p_slug: v.slug, p_lat: v.lat, p_lng: v.lng });
  const r = data as { ok: boolean; error?: string; km?: number; fee?: number; max_km?: number } | null;
  if (error || !r) return Response.json({ ok: false, error: "generic" }, { status: 500 });
  if (!r.ok) return Response.json({ ok: false, error: r.error ?? "generic", km: r.km, max_km: r.max_km }, { status: 422 });
  return Response.json({ ok: true, km: Number(r.km), fee: Number(r.fee) }, { headers: { "Cache-Control": "no-store" } });
}
