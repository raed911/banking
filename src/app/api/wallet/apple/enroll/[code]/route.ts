import { NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { appleCredsFor, buildAppleEnrollPass, loadEnrollLink } from "@/lib/wallet/apple-sync";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * The merchant's own pass for Apple Wallet: the programme's card without stamps, whose QR is the enrolment link.
 * Everything on it is already public (the link, the card's look), so the link's code is enough to get it.
 */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const origin = new URL(req.url).origin;
  if (!(await rateLimit(`aenroll:${await clientIp()}`, 20, 600))) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  const db = createAdminClient();
  const log = (e: unknown, context: Record<string, string>) => db.from("system_logs").insert({ level: "error", source: "wallet.apple.enroll", message: e instanceof Error ? e.message.slice(0, 500) : "unknown", context });
  let x;
  try {
    x = await loadEnrollLink(code);
  } catch (e) {
    await log(e, { code });
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
  if (!x) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const back = new URL(`/dashboard/programs/${x.program.id}?tab=enroll&wallet=error`, origin);
  try {
    const creds = await appleCredsFor(x.merchant.id);
    if (!creds) return NextResponse.redirect(back, 302);
    const pkpass = await buildAppleEnrollPass(x, creds);
    return new Response(new Uint8Array(pkpass), {
      headers: { "Content-Type": "application/vnd.apple.pkpass", "Content-Disposition": `attachment; filename="inscription-${x.link.code}.pkpass"`, "Cache-Control": "no-store" },
    });
  } catch (e) {
    await log(e, { link_id: x.link.id });
    return NextResponse.redirect(back, 302);
  }
}
