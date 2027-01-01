import { NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadEnrollLink } from "@/lib/wallet/apple-sync";
import { saveToWalletUrl } from "@/lib/wallet/google";
import { syncGoogleEnrollPass } from "@/lib/wallet/google-sync";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** The merchant's own pass for Google Wallet: publishes it on Google, then redirects to Google's save page. */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const origin = new URL(req.url).origin;
  if (!(await rateLimit(`genroll:${await clientIp()}`, 20, 600))) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  const db = createAdminClient();
  const log = (e: unknown, context: Record<string, string>) => db.from("system_logs").insert({ level: "error", source: "wallet.google.enroll", message: e instanceof Error ? e.message.slice(0, 500) : "unknown", context });
  let x;
  try {
    x = await loadEnrollLink(code);
  } catch (e) {
    await log(e, { code });
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
  if (!x) return NextResponse.json({ error: "not_found" }, { status: 404 });
  try {
    const { objectId, creds } = await syncGoogleEnrollPass(x);
    return NextResponse.redirect(saveToWalletUrl(creds, objectId, [origin]), 302);
  } catch (e) {
    await log(e, { link_id: x.link.id });
    return NextResponse.redirect(new URL(`/dashboard/programs/${x.program.id}?tab=enroll&wallet=error`, origin), 302);
  }
}
