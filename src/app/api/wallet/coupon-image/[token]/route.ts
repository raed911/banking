import { getPublicCoupon } from "@/lib/coupons/public";
import { couponStripPng, loadIssuedCoupon } from "@/lib/wallet/apple-sync";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** The coupon's big "-20%" image (Google Wallet hero image and the coupon web page). */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const c = await getPublicCoupon(token.replace(/\.png$/, ""));
  if (!c) return new Response(null, { status: 404 });
  const png = await couponStripPng(await loadIssuedCoupon(c.id), false, 369);
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=3600" } });
}
