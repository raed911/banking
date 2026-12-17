import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { clientIp, rateLimit } from "@/lib/request";
import { isMenuSlug } from "@/lib/menu/public";

const schema = z.object({ slug: z.string().refine(isMenuSlug), table: z.number().int().min(1).max(999), kind: z.enum(["waiter", "bill"]) });

/** "Call the waiter" / "the bill, please" from the table. */
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, error: "validation" }, { status: 400 });
  const v = parsed.data;
  if (!(await rateLimit(`menu-call:${await clientIp()}`, 40, 600))) return Response.json({ ok: false, error: "rate_limited" }, { status: 429 });
  const { data, error } = await createAdminClient().rpc("menu_call_staff", { p_slug: v.slug, p_table: v.table, p_kind: v.kind });
  const r = data as { ok: boolean; error?: string } | null;
  if (error || !r) return Response.json({ ok: false, error: "generic" }, { status: 500 });
  if (!r.ok) return Response.json({ ok: false, error: r.error ?? "generic" }, { status: 422 });
  return Response.json({ ok: true });
}
