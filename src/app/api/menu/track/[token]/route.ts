import { createAdminClient } from "@/lib/supabase/admin";
import { clientIp, rateLimit } from "@/lib/request";
import { isTrackingToken } from "@/lib/menu/delivery";

/** The customer follows an online order (and its driver on the map) with the unguessable token of the tracking link. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isTrackingToken(token)) return Response.json({ error: "not_found" }, { status: 404 });
  if (!(await rateLimit(`menu-track:${await clientIp()}`, 1500, 600))) return Response.json({ error: "rate_limited" }, { status: 429 });
  const { data, error } = await createAdminClient().rpc("menu_track", { p_token: token });
  if (error) return Response.json({ error: "generic" }, { status: 500 });
  if (!data) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}
