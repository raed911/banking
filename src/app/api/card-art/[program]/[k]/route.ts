import sharp from "sharp";
import { createAdminClient } from "@/lib/supabase/admin";
import { progressOf, progressStripSvg } from "@/lib/card-templates/styles";

/**
 * The progress drawing of a programme at k steps, as a PNG: the banner of the Google Wallet card
 * (one URL per balance, so Google fetches a new picture when the balance changes). Public: it only shows the card's artwork.
 */
export async function GET(_: Request, { params }: { params: Promise<{ program: string; k: string }> }) {
  const { program, k } = await params;
  if (!/^[0-9a-f-]{36}$/.test(program) || !/^\d{1,2}$/.test(k)) return new Response("Not found", { status: 404 });
  const db = createAdminClient();
  const [{ data: p }, { data: d }] = await Promise.all([
    db.from("loyalty_programs").select("stamps_required").eq("id", program).maybeSingle(),
    db.from("card_designs").select("background_color, foreground_color, label_color, accent_color, progress_style, progress_colors").eq("program_id", program).maybeSingle(),
  ]);
  const drawing = progressOf(d);
  if (!p?.stamps_required || !drawing) return new Response("Not found", { status: 404 });
  const png = await sharp(Buffer.from(progressStripSvg(drawing.style, p.stamps_required, Number(k), drawing.palette))).resize(1032, 336, { fit: "cover" }).png().toBuffer();
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=300, s-maxage=300" } });
}
