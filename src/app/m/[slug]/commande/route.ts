import { getPublicMenu, menuAssetVersion } from "@/lib/menu/public";
import { renderMenuPage, renderUnavailable } from "@/lib/menu/page-html";

/** The restaurant's online menu (the link in its Instagram bio): /m/<slug>/commande — pickup or home delivery. No login. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const menu = await getPublicMenu(slug.toLowerCase());
  if (!menu) return renderUnavailable();
  return new Response(renderMenuPage(menu, { version: menuAssetVersion(), mode: "online" }), {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-cache" },
  });
}
