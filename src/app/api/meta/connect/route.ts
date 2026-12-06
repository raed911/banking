import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { requireMerchant } from "@/lib/auth/session";
import { metaCreds, oauthUrl } from "@/lib/meta/graph";
import { appOrigin } from "@/lib/request";

/** Starts "Continue with Facebook" for the current business. */
export async function GET() {
  const { merchantId } = await requireMerchant("settings.manage");
  const origin = await appOrigin();
  const creds = await metaCreds();
  if (!creds) return NextResponse.redirect(new URL("/dashboard/assistant?meta=not_configured", origin));
  const state = randomBytes(18).toString("base64url");
  const res = NextResponse.redirect(oauthUrl(creds, `${origin}/api/meta/callback`, state));
  res.cookies.set("vayro_meta_state", `${state}.${merchantId}`, { httpOnly: true, secure: origin.startsWith("https"), sameSite: "lax", path: "/", maxAge: 600 });
  return res;
}
