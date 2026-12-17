import { NextResponse } from "next/server";
import { getBrand } from "@/lib/brand";
import { IG_REF_COOKIE, SIGNUP_CODE } from "@/lib/ig-sales/core";

/**
 * The personal sign-up link the sales assistant gives one prospect on Instagram: remember which conversation it
 * belongs to (30 days), then go to sign-up. The business created afterwards is linked to that conversation.
 */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const brand = await getBrand();
  const res = NextResponse.redirect(new URL(brand.partnerId ? "/" : "/register", req.url));
  const c = code.toLowerCase();
  if (!brand.partnerId && SIGNUP_CODE.test(c)) {
    res.cookies.set(IG_REF_COOKIE, c, { maxAge: 30 * 86400, httpOnly: true, sameSite: "lax", secure: new URL(req.url).protocol === "https:", path: "/" });
  }
  return res;
}
