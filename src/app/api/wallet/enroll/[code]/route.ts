import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * One address for the QR the dashboard shows on a computer: the phone that scans it is sent to its own Wallet
 * (Apple devices to Apple Wallet, every other phone to Google Wallet).
 */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^[a-z0-9]{6,16}$/.test(code)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const apple = /iPhone|iPad|iPod|Macintosh/i.test(req.headers.get("user-agent") ?? "");
  return NextResponse.redirect(new URL(`/api/wallet/${apple ? "apple" : "google"}/enroll/${code}`, new URL(req.url).origin), 302);
}
