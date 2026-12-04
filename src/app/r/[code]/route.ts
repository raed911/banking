import { NextResponse } from "next/server";
import { getBrand } from "@/lib/brand";
import { SALES_REF_COOKIE } from "@/lib/auth/sales";

/** A sales rep's personal sign-up link: remember the rep for 30 days, then go to sign-up. */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const brand = await getBrand();
  const res = NextResponse.redirect(new URL(brand.partnerId ? "/" : "/register", req.url));
  const c = code.toLowerCase();
  if (!brand.partnerId && /^[a-z0-9][a-z0-9-]{2,29}$/.test(c)) {
    res.cookies.set(SALES_REF_COOKIE, c, { maxAge: 30 * 86400, httpOnly: true, sameSite: "lax", secure: new URL(req.url).protocol === "https:", path: "/" });
  }
  return res;
}
