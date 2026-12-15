import { createAdminClient } from "@/lib/supabase/admin";
import { withRetry } from "@/lib/retry";
import { appleCredsFor, buildApplePass, buildAppleCouponPass, buildAppleGiftPass, checkAppleAuth } from "@/lib/wallet/apple-sync";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_CREDENTIALS = new Error("apple_credentials_missing");

/**
 * PassKit web service: latest version of a pass (304 when unchanged since If-Modified-Since).
 * Right after a push every device of a merchant asks at the same moment, and a lookup can fail for an instant:
 * each step gets two more tries, so a hiccup does not leave the customer with an outdated pass.
 */
export async function GET(req: Request, { params }: { params: Promise<{ passType: string; serial: string }> }) {
  const { passType, serial } = await params;
  if (!checkAppleAuth(req.headers.get("authorization"), serial)) return new Response(null, { status: 401 });
  const db = createAdminClient();
  const log = (e: unknown) => db.from("system_logs").insert({ level: "error", source: "wallet.apple.ws", message: e instanceof Error ? e.message.slice(0, 500) : "unknown", context: { serial } });
  let pass;
  try {
    pass = await withRetry(async () => {
      const { data, error } = await db.from("wallet_passes").select("id, card_id, issued_coupon_id, gift_card_id, merchant_id, last_updated_at").eq("platform", "apple").eq("serial_number", serial).eq("pass_type_identifier", passType).maybeSingle();
      if (error) throw new Error(`pass_lookup_failed: ${error.message}`);
      return data;
    });
  } catch (e) {
    await log(e);
    return new Response(null, { status: 503, headers: { "Retry-After": "60" } });
  }
  if (!pass) return new Response(null, { status: 404 });
  const modified = new Date(Math.floor(+new Date(pass.last_updated_at) / 1000) * 1000);
  const ims = req.headers.get("if-modified-since");
  if (ims && !Number.isNaN(Date.parse(ims)) && modified <= new Date(ims)) return new Response(null, { status: 304 });
  try {
    const creds = await withRetry(async () => (await appleCredsFor(pass.merchant_id)) ?? Promise.reject(NO_CREDENTIALS)).catch((e) => (e === NO_CREDENTIALS ? null : Promise.reject(e)));
    if (!creds) return new Response(null, { status: 404 });
    const pkpass = await withRetry(async () => (pass.gift_card_id ? (await buildAppleGiftPass(pass.gift_card_id, creds)).pkpass : pass.issued_coupon_id ? (await buildAppleCouponPass(pass.issued_coupon_id, creds)).pkpass : (await buildApplePass(pass.card_id!, creds)).pkpass));
    return new Response(new Uint8Array(pkpass), { headers: { "Content-Type": "application/vnd.apple.pkpass", "Last-Modified": modified.toUTCString(), "Cache-Control": "no-store" } });
  } catch (e) {
    await log(e);
    return new Response(null, { status: 500 });
  }
}
