import { NextResponse } from "next/server";
import { getPublicCoupon } from "@/lib/coupons/public";
import { clientIp, rateLimit } from "@/lib/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { appleCredsFor, buildAppleCouponPass, ensureAppleCouponPass } from "@/lib/wallet/apple-sync";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** "Add to Apple Wallet" for a personal coupon: the signed .pkpass (style coupon). */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const appUrl = new URL(req.url).origin; // stay on the domain the customer used (VAYRO or a partner)
  if (!(await rateLimit(`acoupon:${await clientIp()}`, 20, 600))) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  const c = await getPublicCoupon(token);
  if (!c || c.status !== "active" || c.merchant.status !== "active") return NextResponse.json({ error: "not_found" }, { status: 404 });
  try {
    const creds = await appleCredsFor(c.merchant_id);
    if (!creds) return NextResponse.redirect(new URL(`/k/${token}?wallet=error`, appUrl), 302);
    const { pkpass, ic } = await buildAppleCouponPass(c.id, creds);
    await ensureAppleCouponPass(ic, creds);
    return new Response(new Uint8Array(pkpass), {
      headers: { "Content-Type": "application/vnd.apple.pkpass", "Content-Disposition": `attachment; filename="${ic.serial}.pkpass"`, "Cache-Control": "no-store" },
    });
  } catch (e) {
    await createAdminClient().from("system_logs").insert({ level: "error", source: "wallet.apple.coupon", message: e instanceof Error ? e.message.slice(0, 500) : "unknown", context: { issued_coupon_id: c.id } });
    return NextResponse.redirect(new URL(`/k/${token}?wallet=error`, appUrl), 302);
  }
}
