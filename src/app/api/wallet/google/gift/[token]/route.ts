import { NextResponse } from "next/server";
import { getPublicGift, hasGiftAccess } from "@/lib/gift-cards/public";
import { clientIp, rateLimit } from "@/lib/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { saveToWalletUrl } from "@/lib/wallet/google";
import { syncGoogleGift } from "@/lib/wallet/google-sync";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** "Add to Google Wallet" for an activated gift card: publish the offer, then redirect to Google's save page. */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const appUrl = new URL(req.url).origin; // stay on the domain the person used (VAYRO or a partner)
  if (!(await rateLimit(`ggift:${await clientIp()}`, 20, 600))) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  const g = await getPublicGift(token);
  if (!g || g.status !== "claimed" || g.merchant.status !== "active") return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (!(await hasGiftAccess(g))) return NextResponse.redirect(new URL(`/g/${token}`, appUrl), 302);
  try {
    const { objectId, creds } = await syncGoogleGift(g.id);
    await createAdminClient().from("wallet_passes").update({ installed_at: new Date().toISOString() }).eq("gift_card_id", g.id).eq("platform", "google").is("installed_at", null);
    return NextResponse.redirect(saveToWalletUrl(creds, objectId, [appUrl], "offerObjects"), 302);
  } catch (e) {
    await createAdminClient().from("system_logs").insert({ level: "error", source: "wallet.google.gift", message: e instanceof Error ? e.message.slice(0, 500) : "unknown", context: { gift_card_id: g.id } });
    return NextResponse.redirect(new URL(`/g/${token}?wallet=error`, appUrl), 302);
  }
}
