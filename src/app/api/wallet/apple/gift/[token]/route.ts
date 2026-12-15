import { NextResponse } from "next/server";
import { getPublicGift, hasGiftAccess } from "@/lib/gift-cards/public";
import { clientIp, rateLimit } from "@/lib/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { appleCredsFor, buildAppleGiftPass, ensureAppleGiftPass } from "@/lib/wallet/apple-sync";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** "Add to Apple Wallet" for an activated gift card: the signed .pkpass (only for the browser that activated it). */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const appUrl = new URL(req.url).origin; // stay on the domain the person used (VAYRO or a partner)
  if (!(await rateLimit(`agift:${await clientIp()}`, 20, 600))) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  const g = await getPublicGift(token);
  if (!g || g.status !== "claimed" || g.merchant.status !== "active") return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (!(await hasGiftAccess(g))) return NextResponse.redirect(new URL(`/g/${token}`, appUrl), 302);
  try {
    const creds = await appleCredsFor(g.merchant_id);
    if (!creds) return NextResponse.redirect(new URL(`/g/${token}?wallet=error`, appUrl), 302);
    const { pkpass } = await buildAppleGiftPass(g.id, creds);
    await ensureAppleGiftPass(g, creds);
    return new Response(new Uint8Array(pkpass), {
      headers: { "Content-Type": "application/vnd.apple.pkpass", "Content-Disposition": `attachment; filename="${g.serial}.pkpass"`, "Cache-Control": "no-store" },
    });
  } catch (e) {
    await createAdminClient().from("system_logs").insert({ level: "error", source: "wallet.apple.gift", message: e instanceof Error ? e.message.slice(0, 500) : "unknown", context: { gift_card_id: g.id } });
    return NextResponse.redirect(new URL(`/g/${token}?wallet=error`, appUrl), 302);
  }
}
