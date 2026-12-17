import { MENU_LIBRARY } from "@/lib/menu/library";
import { renderCreditsPage } from "@/lib/menu/page-html";

/** Attributions of the CC BY 3D dishes, linked from every menu's footer. */
export function GET() {
  const items = MENU_LIBRARY.flatMap((l) => (l.credit ? [{ name: l.name.en ?? l.key, ...l.credit }] : []));
  return new Response(renderCreditsPage(items), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
