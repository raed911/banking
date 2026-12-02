import { NextResponse } from "next/server";
import { getPublicCoupon } from "@/lib/coupons/public";
import { clientIp, rateLimit } from "@/lib/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { saveToWalletUrl } from "@/lib/wallet/google";
import { syncGoogleCoupon } from "@/lib/wallet/google-sync";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** "Add to Google Wallet" for a personal coupon: publish the offer, then redirect to Google's save page. */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const appUrl = new URL(req.url).origin; // stay on the domain the customer used (VAYRO or a partner)
  if (!(await rateLimit(`gcoupon:${await clientIp()}`, 20, 600))) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  const c = await getPublicCoupon(token);
  if (!c || c.status !== "active" || c.merchant.status !== "active") return NextResponse.json({ error: "not_found" }, { status: 404 });
  try {
    const { objectId, creds } = await syncGoogleCoupon(c.id);
    await createAdminClient().from("wallet_passes").update({ installed_at: new Date().toISOString() }).eq("issued_coupon_id", c.id).eq("platform", "google").is("installed_at", null);
    return NextResponse.redirect(saveToWalletUrl(creds, objectId, [appUrl], "offerObjects"), 302);
  } catch (e) {
    await createAdminClient().from("system_logs").insert({ level: "error", source: "wallet.google.coupon", message: e instanceof Error ? e.message.slice(0, 500) : "unknown", context: { issued_coupon_id: c.id } });
    return NextResponse.redirect(new URL(`/k/${token}?wallet=error`, appUrl), 302);
  }
}
