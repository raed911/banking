import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { clientIp, rateLimit } from "@/lib/request";

/** The guest follows their order (the id is unguessable and only known to the phone that sent it). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return Response.json({ error: "not_found" }, { status: 404 });
  if (!(await rateLimit(`menu-status:${await clientIp()}`, 1500, 600))) return Response.json({ error: "rate_limited" }, { status: 429 });
  const { data, error } = await createAdminClient().rpc("menu_order_status", { p_order_id: id.data });
  if (error) return Response.json({ error: "generic" }, { status: 500 });
  if (!data) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}
