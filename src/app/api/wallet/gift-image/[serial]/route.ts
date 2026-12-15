import { createAdminClient } from "@/lib/supabase/admin";
import { GIFT_SERIAL } from "@/lib/gift-cards/format";
import { giftStripPng, loadGiftCard } from "@/lib/wallet/apple-sync";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** The gift card's big "90 TND" image (Google Wallet hero image). Only activated cards have one. */
export async function GET(_: Request, { params }: { params: Promise<{ serial: string }> }) {
  const serial = (await params).serial.replace(/\.png$/, "").toUpperCase();
  if (!GIFT_SERIAL.test(serial)) return new Response(null, { status: 404 });
  const { data } = await createAdminClient().from("gift_cards").select("id").eq("serial", serial).neq("status", "sent").maybeSingle();
  if (!data) return new Response(null, { status: 404 });
  const png = await giftStripPng(await loadGiftCard(data.id), 369);
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=3600" } });
}
