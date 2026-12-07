import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

/** Counts the click, then sends the customer to the business's Google review form. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { data } = await createAdminClient().rpc("review_google", { p_token: token });
  const url = typeof data === "string" && data.startsWith("https://") ? data : null;
  return NextResponse.redirect(url ?? new URL(`/c/${encodeURIComponent(token)}/avis`, req.url), 302);
}
