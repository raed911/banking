import { createAdminClient } from "@/lib/supabase/admin";
import { clientIp, rateLimit } from "@/lib/request";
import { isTrackingToken } from "@/lib/menu/delivery";
import { menuAssetVersion } from "@/lib/menu/public";
import { renderTrackPage, renderUnavailable, type TrackData } from "@/lib/menu/page-html";

/** The customer's tracking page for an online order: /m/suivi/<token> (unguessable). The page then follows it live. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isTrackingToken(token) || !(await rateLimit(`menu-track:${await clientIp()}`, 1500, 600))) return renderUnavailable();
  const { data } = await createAdminClient().rpc("menu_track", { p_token: token });
  if (!data) return renderUnavailable();
  return new Response(renderTrackPage(token, data as unknown as TrackData, { version: menuAssetVersion() }), {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}
