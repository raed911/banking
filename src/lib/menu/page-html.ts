import { pickText, type I18nText, type MenuTheme, MENU_THEMES } from "./core";

/**
 * The public menu page (/m/<slug>): a plain HTML document with the menu embedded, served by a Route Handler so it
 * carries none of the dashboard's React and CSS. The script (public/menu-app/menu.js) renders it on the phone.
 */
export type PublicMenu = {
  merchant: { id: string; slug: string; name: string; logo_path: string | null; brand_color: string | null };
  settings: { name: I18nText; tagline: I18nText; theme: MenuTheme; currency: string; ordering: boolean };
  online?: PublicOnline;
  tables: number[];
  dishes: Record<string, unknown>[];
};

/** Online ordering (pickup / delivery) as the phone needs it; the server recomputes every fee. */
export type PublicOnline = {
  enabled: boolean; pickup: boolean; delivery: boolean; store: { lat: number; lng: number } | null;
  base_fee: number | null; base_km: number | null; per_km: number | null; max_km: number; min_order: number | null; phone: string | null;
};

/** Leaflet (OpenStreetMap tiles, no API key), vendored at an exact version and loaded only when a map is shown. */
export const LEAFLET_DIR = "/menu-app/vendor/leaflet-1.9.4";

const FONTS: Record<MenuTheme, string> = {
  noir: "Cormorant+Garamond:ital,wght@0,500;0,600;1,500;1,600&family=Amiri:wght@400;700",
  trattoria: "Fraunces:wght@600;800&family=Lalezar",
  omakase: "Shippori+Mincho:wght@600;700&family=Reem+Kufi:wght@500;600",
  blanc: "Playfair+Display:ital,wght@0,500;0,700;1,500&family=El+Messiri:wght@500;600",
};
const BAR: Record<MenuTheme, string> = { noir: "#0b0907", trattoria: "#b8241a", omakase: "#0e0f11", blanc: "#f7f3ec" };

export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
/** JSON inside <script type="application/json">: nothing in it can close the tag or start a comment. */
export const jsonForScript = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

const ICONS = `<symbol id="i-bell" viewBox="0 0 24 24"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></symbol>
<symbol id="i-receipt" viewBox="0 0 24 24"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M8 7h8M8 11h8M8 15h5"/></symbol>
<symbol id="i-x" viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></symbol>
<symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></symbol>
<symbol id="i-minus" viewBox="0 0 24 24"><path d="M5 12h14"/></symbol>
<symbol id="i-cube" viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.3 7 12 12l8.7-5M12 22V12"/></symbol>
<symbol id="i-check" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></symbol>
<symbol id="i-flame" viewBox="0 0 24 24"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></symbol>
<symbol id="i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></symbol>
<symbol id="i-star" viewBox="0 0 24 24"><path d="m12 3 2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6-4.5-4.2 6.1-.7z"/></symbol>
<symbol id="i-chev" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></symbol>
<symbol id="i-bag" viewBox="0 0 24 24"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/></symbol>
<symbol id="i-pin" viewBox="0 0 24 24"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.6"/></symbol>
<symbol id="i-locate" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="7.5"/></symbol>
<symbol id="i-bike" viewBox="0 0 24 24"><circle cx="5.5" cy="17" r="3.5"/><circle cx="18.5" cy="17" r="3.5"/><path d="M15 6h2l3 11M5.5 17 9 9h6l-3.5 8H5.5M9 9 7.6 6H5"/></symbol>
<symbol id="i-phone" viewBox="0 0 24 24"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/></symbol>
<symbol id="i-palette" viewBox="0 0 24 24"><circle cx="13.5" cy="6.5" r="1.3"/><circle cx="17.5" cy="10.5" r="1.3"/><circle cx="8.5" cy="7.5" r="1.3"/><circle cx="6.5" cy="12.5" r="1.3"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.6-.8 1.6-1.7 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.7 1.7-1.7h2c3 0 5.5-2.5 5.5-5.5C22 6 17.5 2 12 2z"/></symbol>`;

/** Sets the design before the page paints and loads its fonts; `?theme=` previews another design, `?demo=1` adds the switcher. */
const THEME_SCRIPT = `(function () {
  var FONTS = ${JSON.stringify(FONTS)}, BAR = ${JSON.stringify(BAR)}, DESIGNS = ${JSON.stringify(MENU_THEMES)}, loaded = {};
  var norm = function (t) { return DESIGNS.indexOf(t) >= 0 ? t : 'noir'; };
  function loadFonts(d) {
    if (loaded[d]) return loaded[d];
    var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=' + FONTS[d] + '&display=swap';
    loaded[d] = new Promise(function (res) { l.onload = l.onerror = res; });
    document.head.appendChild(l); return loaded[d];
  }
  function set(d) {
    d = norm(d); document.documentElement.dataset.theme = d; loadFonts(d);
    var m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = BAR[d];
    return d;
  }
  var forced = new URLSearchParams(location.search).get('theme');
  set(forced || document.documentElement.dataset.theme);
  window.VMTheme = { DESIGNS: DESIGNS, norm: norm, set: set, forced: !!forced,
    fontsReady: function () { return loaded[document.documentElement.dataset.theme] || Promise.resolve(); } };
  window.applyTheme = function (t) { return forced ? document.documentElement.dataset.theme : set(t); };
})();`;

export function renderMenuPage(menu: PublicMenu, opts: { version: string; lang?: string; mode?: "table" | "online" }) {
  const theme = (MENU_THEMES as readonly string[]).includes(menu.settings.theme) ? menu.settings.theme : "noir";
  const name = pickText(menu.settings.name, opts.lang) || menu.merchant.name;
  const data = {
    slug: menu.merchant.slug, name: { fr: pickText(menu.settings.name, "fr") || menu.merchant.name, ar: pickText(menu.settings.name, "ar") || menu.merchant.name, en: pickText(menu.settings.name, "en") || menu.merchant.name },
    tagline: menu.settings.tagline, theme, currency: menu.settings.currency, ordering: menu.settings.ordering, tables: menu.tables, dishes: menu.dishes,
    mode: opts.mode ?? "table", online: menu.online ?? null, leaflet: LEAFLET_DIR,
  };
  const v = encodeURIComponent(opts.version);
  return `<!doctype html>
<html lang="ar" dir="rtl" data-theme="${theme}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="theme-color" content="${BAR[theme]}" />
<meta name="robots" content="noindex" />
<title>${escapeHtml(name)} · Menu</title>
<link rel="icon" href="/icon.png" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Jost:wght@300;400;500;600&family=Tajawal:wght@400;500;700&display=swap" />
<script>${THEME_SCRIPT}</script>
<link rel="stylesheet" href="/menu-app/menu.css?v=${v}" />
<script type="module" src="/menu-app/vendor/model-viewer.min.js?v=${v}"></script>
</head>
<body>
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${ICONS}</defs></svg>
<div class="splash" id="splash" aria-hidden="true"><span class="splash-ring"></span></div>
<header class="hero" id="hero">
  <div class="hero-top">
    <span class="pill" id="tablePill"></span>
    <div class="hero-actions">
      <button class="icon-btn" id="serviceBtn" data-action="service"><svg class="i"><use href="#i-bell"/></svg></button>
      <div class="langs" id="langs"><button data-l="ar">ع</button><button data-l="fr">FR</button><button data-l="en">EN</button></div>
    </div>
  </div>
  <div class="brand"><p class="welcome" id="welcome"></p><h1 id="rName"></h1><p class="tagline" id="rTag"></p></div>
  <section class="showroom" id="showroom" hidden>
    <div class="stage">
      <model-viewer id="heroMv" camera-controls touch-action="pan-y" disable-zoom disable-pan auto-rotate auto-rotate-delay="0" rotation-per-second="12deg"
        interaction-prompt="none" shadow-intensity="1.1" shadow-softness="0.9" exposure="1.05" field-of-view="24deg" camera-orbit="20deg 60deg auto"
        ar ar-modes="webxr scene-viewer quick-look" ar-scale="fixed" ar-placement="floor" loading="eager">
        <button slot="ar-button" class="ar-btn" id="heroAr"><svg class="i"><use href="#i-cube"/></svg><span></span></button>
      </model-viewer>
    </div>
    <div class="sig">
      <p class="sig-label"><svg class="i"><use href="#i-star"/></svg><span id="sigLabel"></span></p>
      <h2 id="sigName"></h2>
      <p class="sig-desc" id="sigDesc"></p>
      <div class="sig-row"><span class="price big" id="sigPrice"></span><button class="btn primary" id="sigOpen"></button></div>
      <div class="sig-thumbs" id="sigThumbs"></div>
    </div>
  </section>
</header>
<nav class="tabs" id="tabs"><div class="tabs-row" id="tabsRow"></div><button class="icon-btn small" data-action="service"><svg class="i"><use href="#i-bell"/></svg></button></nav>
<main class="menu" id="menu"></main>
<footer class="foot"><p id="currencyNote"></p><p>${escapeHtml(menu.merchant.name)} · Menu VAYRO · <a href="/m/credits" id="creditsLink">3D credits</a></p></footer>
<button class="track" id="track" hidden></button>
<button class="cartbar" id="cartbar"><span class="cb-count" id="cCount">0</span><span class="cb-label" id="cLabel"></span><span class="cb-total" id="cTotal"></span></button>
<div class="sheet" id="dishSheet" aria-hidden="true">
  <div class="scrim" data-close></div>
  <div class="panel full">
    <div class="dstage">
      <button class="icon-btn close" data-close aria-label="close"><svg class="i"><use href="#i-chev"/></svg></button>
      <span class="size-tag" id="sizeTag"></span>
      <model-viewer id="mv" camera-controls touch-action="pan-y" disable-pan auto-rotate auto-rotate-delay="2500" rotation-per-second="14deg"
        interaction-prompt="none" shadow-intensity="1.2" shadow-softness="0.85" exposure="1.05" field-of-view="26deg" camera-orbit="20deg 58deg auto"
        min-camera-orbit="auto 15deg auto" max-camera-orbit="auto 85deg auto" ar ar-modes="webxr scene-viewer quick-look" ar-scale="fixed" ar-placement="floor">
        <button slot="ar-button" class="ar-btn" id="arBtn"><svg class="i"><use href="#i-cube"/></svg><span></span></button>
        <div class="ar-hint" id="arHint"></div>
      </model-viewer>
      <span class="drag-hint" id="dragHint"></span>
      <p class="noar" id="noAr" hidden></p>
    </div>
    <div class="dbody" id="dishBody"></div>
    <div class="dbar" id="dishBar"></div>
  </div>
</div>
<div class="sheet" id="cartSheet" aria-hidden="true"><div class="scrim" data-close></div><div class="panel"><div class="grab"></div><button class="icon-btn close" data-close aria-label="close"><svg class="i"><use href="#i-x"/></svg></button><div class="cart" id="cartBody"></div></div></div>
<div class="sheet" id="doneSheet" aria-hidden="true"><div class="scrim" data-close></div><div class="panel"><div class="done" id="doneBody"></div></div></div>
<div class="sheet" id="serviceSheet" aria-hidden="true"><div class="scrim" data-close></div><div class="panel"><div class="grab"></div><div class="service" id="serviceBody"></div></div></div>
<div class="sheet" id="checkoutSheet" aria-hidden="true"><div class="scrim" data-close></div><div class="panel"><div class="grab"></div><button class="icon-btn close" data-close aria-label="close"><svg class="i"><use href="#i-x"/></svg></button><div class="cart checkout" id="checkoutBody"></div></div></div>
<div class="toast" id="toast" role="status"></div>
<div class="demo" id="demo" hidden></div>
<script id="menu-data" type="application/json">${jsonForScript(data)}</script>
<script src="/menu-app/map.js?v=${v}"></script>
<script src="/menu-app/menu.js?v=${v}"></script>
</body>
</html>`;
}

/** A menu that does not exist or is offline (one page for every public menu link). */
export function renderUnavailable() {
  return new Response(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Menu</title></head>
<body style="margin:0;display:grid;place-items:center;min-height:100vh;font:16px system-ui,sans-serif;background:#0b0907;color:#f3ebde;text-align:center;padding:24px">
<div><p style="font-size:20px;margin:0 0 8px">Menu indisponible · القائمة غير متاحة · Menu unavailable</p></div></body></html>`,
    { status: 404, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

/** What the tracking page receives from menu_track (the customer's own order). */
export type TrackData = {
  number: number; kind: "pickup" | "delivery"; status: string; lang: string | null;
  merchant: { name: string; slug: string; phone: string | null; theme: MenuTheme };
  store: { lat: number; lng: number } | null; customer: { name: string; address: string | null; lat: number | null; lng: number | null };
  food: number; fee: number; total: number; km: number | null; items: unknown[]; driver: { lat: number; lng: number; at: string } | null;
};

/** The customer's tracking page (/m/suivi/<token>): plain HTML, the script (public/menu-app/track.js) follows the order live. */
export function renderTrackPage(token: string, data: TrackData, opts: { version: string }) {
  const theme = (MENU_THEMES as readonly string[]).includes(data.merchant.theme) ? data.merchant.theme : "noir";
  const lang = data.lang === "ar" || data.lang === "en" ? data.lang : "fr";
  const v = encodeURIComponent(opts.version);
  return `<!doctype html>
<html lang="${lang}" dir="${lang === "ar" ? "rtl" : "ltr"}" data-theme="${theme}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="theme-color" content="${BAR[theme]}" />
<meta name="robots" content="noindex" />
<title>#${data.number} · ${escapeHtml(data.merchant.name)}</title>
<link rel="icon" href="/icon.png" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Jost:wght@300;400;500;600&family=Tajawal:wght@400;500;700&family=${FONTS[theme]}&display=swap" />
<link rel="stylesheet" href="/menu-app/menu.css?v=${v}" />
</head>
<body>
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${ICONS}</defs></svg>
<main class="trk" id="trk"></main>
<div class="toast" id="toast" role="status"></div>
<script id="track-data" type="application/json">${jsonForScript({ token, data, leaflet: LEAFLET_DIR })}</script>
<script src="/menu-app/map.js?v=${v}"></script>
<script src="/menu-app/track.js?v=${v}"></script>
</body>
</html>`;
}

/** Attributions of the 3D dishes (CC BY): they must stay reachable from every menu. */
export function renderCreditsPage(items: { name: string; title: string; author: string; url: string }[]) {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><meta name="robots" content="noindex" /><title>Menu VAYRO · 3D credits</title>
<style>body{margin:0;background:#0b0907;color:#f3ebde;font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif;padding:24px}main{max-width:720px;margin:auto}h1{font-weight:600}li{margin:8px 0}a{color:#d4b072}</style></head>
<body><main>
<h1>3D credits</h1>
<p>Some example dishes are real photogrammetry scans published on Sketchfab under the
<a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener">Creative Commons Attribution 4.0</a> licence.
They were resized, scaled to real size and compressed for mobile AR.</p>
<ul>
${items.map((i) => `<li>${escapeHtml(i.name)}: “<a href="${escapeHtml(i.url)}" rel="noopener">${escapeHtml(i.title)}</a>” by ${escapeHtml(i.author)}</li>`).join("\n")}
</ul>
<p><a href="/" onclick="history.back();return false">← Menu</a></p>
</main></body></html>`;
}
