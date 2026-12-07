import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";

/** Counts the click from the counter QR code, then opens the Google review form. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ merchant: string }> }) {
  const { merchant } = await params;
  if (!z.uuid().safeParse(merchant).success) return new NextResponse(null, { status: 404 });
  const { data } = await createAdminClient().rpc("review_google", { p_merchant: merchant });
  const url = typeof data === "string" && data.startsWith("https://") ? data : null;
  return NextResponse.redirect(url ?? new URL(`/avis/${merchant}`, req.url), 302);
}
