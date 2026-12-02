import { NextResponse } from "next/server";
import { unsubscribeByToken } from "@/lib/email/unsubscribe-action";

export const dynamic = "force-dynamic";

/** One-click unsubscribe (RFC 8058): mail apps POST here from the "Unsubscribe" button. */
export async function POST(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const r = await unsubscribeByToken((await params).token);
  return r ? new Response(null, { status: 200 }) : new Response(null, { status: 404 });
}

/** Opened in a browser: show the confirmation page. */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  return NextResponse.redirect(new URL(`/u/${(await params).token}`, req.url), 303);
}
