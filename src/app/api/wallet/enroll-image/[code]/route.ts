import { enrollStripPng, loadEnrollLink } from "@/lib/wallet/apple-sync";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** The "scan me" strip of the merchant's own enrolment pass: Google Wallet's hero image, and the preview in the dashboard. */
export async function GET(_: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.replace(/\.png$/, "");
  const x = await loadEnrollLink(code).catch(() => null);
  if (!x) return new Response(null, { status: 404 });
  const png = await enrollStripPng(x);
  // both callers ask with ?v=<what the strip shows>: a new design is a new address, so the CDN may keep each drawing for an hour
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=300, s-maxage=3600" } });
}
