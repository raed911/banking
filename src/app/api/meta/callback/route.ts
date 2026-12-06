import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { requireMerchant } from "@/lib/auth/session";
import { encryptSecret } from "@/lib/crypto/vault";
import { exchangeCode, metaCreds } from "@/lib/meta/graph";
import { appOrigin } from "@/lib/request";
import { META_USER_COOKIE, metaUserAad } from "@/features/assistant/meta-cookie";

/** Back from Facebook: keep the (encrypted) user token for 15 minutes so the merchant can pick a page. */
export async function GET(req: Request) {
  const { merchantId } = await requireMerchant("settings.manage");
  const origin = await appOrigin();
  const back = (q: string) => NextResponse.redirect(new URL(`/dashboard/assistant?${q}`, origin));
  const u = new URL(req.url);
  const jar = await cookies();
  const saved = jar.get("vayro_meta_state")?.value ?? "";
  jar.delete("vayro_meta_state");
  const [state, forMerchant] = saved.split(".");
  if (!state || state !== u.searchParams.get("state") || forMerchant !== merchantId) return back("meta=state");
  const code = u.searchParams.get("code");
  if (!code) return back("meta=denied");
  const creds = await metaCreds();
  if (!creds) return back("meta=not_configured");
  try {
    const token = await exchangeCode(creds, code, `${origin}/api/meta/callback`);
    const res = back("pick=1");
    res.cookies.set(META_USER_COOKIE, encryptSecret(token, metaUserAad(merchantId)), { httpOnly: true, secure: origin.startsWith("https"), sameSite: "lax", path: "/", maxAge: 900 });
    return res;
  } catch {
    return back("meta=exchange");
  }
}
