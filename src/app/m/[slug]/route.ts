import { getPublicMenu, menuAssetVersion } from "@/lib/menu/public";
import { renderMenuPage } from "@/lib/menu/page-html";

/** The table menu a guest opens from the QR code: /m/<business slug>?t=<table>. No login. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const menu = await getPublicMenu(slug.toLowerCase());
  if (!menu) {
    return new Response(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Menu</title></head>
<body style="margin:0;display:grid;place-items:center;min-height:100vh;font:16px system-ui,sans-serif;background:#0b0907;color:#f3ebde;text-align:center;padding:24px">
<div><p style="font-size:20px;margin:0 0 8px">Menu indisponible · القائمة غير متاحة · Menu unavailable</p></div></body></html>`,
      { status: 404, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
  }
  return new Response(renderMenuPage(menu, { version: menuAssetVersion() }), {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-cache" },
  });
}
