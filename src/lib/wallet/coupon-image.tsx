import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

/**
 * The coupon's strip: big offer ("-20%") in Anton, optional "NOUVEAU" pill and subtitle.
 * Rendered with Satori (fonts bundled under assets/fonts, so it never depends on system fonts).
 * Apple coupon strip @3x = 1125×432 (375×144 pt — a store card is shorter; a wrong ratio gets cropped at the sides);
 * Google hero = 1125×369.
 */
let fonts: Promise<{ name: string; data: Buffer; weight: 400 | 600; style: "normal" }[]> | null = null;
function loadFonts() {
  fonts ??= Promise.all([
    readFile(path.join(process.cwd(), "assets/fonts/anton-400.woff")).then((data) => ({ name: "Anton", data, weight: 400 as const, style: "normal" as const })),
    readFile(path.join(process.cwd(), "assets/fonts/plex-latin-600.woff")).then((data) => ({ name: "Plex", data, weight: 600 as const, style: "normal" as const })),
  ]);
  return fonts;
}

function shade(hex: string, amount: number) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1]!, 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => f(c).toString(16).padStart(2, "0")).join("")}`;
}
function luminance(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 0;
  const n = parseInt(m[1]!, 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function rgba(hex: string, alpha: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}
const latinOnly = (s: string) => /^[\x20-\x7EÀ-ſ’'«»–—…]*$/.test(s);

export async function renderCouponStrip(opts: { headline: string; subtitle?: string | null; badge?: string | null; background: string; foreground?: string; accent?: string; width?: number; height?: number; backgroundImage?: string | null }) {
  const W = opts.width ?? 1125, H = opts.height ?? 432;
  const fg = opts.foreground ?? "#FFFFFF";
  const accent = opts.accent ?? "#C6F36B";
  const bg = /^#[0-9a-f]{6}$/i.test(opts.background) ? opts.background : "#7C2D4B";
  // Satori cannot shape Arabic script: Latin subtitles only (the coupon name is shown natively by the Wallet below the strip)
  const subtitle = opts.subtitle && latinOnly(opts.subtitle) ? opts.subtitle : null;
  const headSize = Math.round((opts.headline.length <= 5 ? 230 : opts.headline.length <= 8 ? 175 : 130) * Math.min(1, H / 369));
  // light backgrounds get a softer gradient; the badge text is dark or light depending on the badge colour
  const light = luminance(bg) > 0.5;
  const from = shade(bg, light ? -0.07 : -0.28), to = shade(bg, light ? -0.02 : 0.12);
  const badgeText = luminance(accent) > 0.35 ? "#0F172A" : "#FFFFFF";
  const res = new ImageResponse(
    (
      <div style={{ width: W, height: H, display: "flex", alignItems: "center", padding: "0 90px", gap: 48, color: fg, position: "relative", backgroundImage: `linear-gradient(115deg, ${from} 0%, ${bg} 55%, ${to} 100%)` }}>
        {opts.backgroundImage && (
          // merchant photo under a tint of the coupon colour on the text side, so the offer stays readable
          <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, display: "flex" }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- Satori draws plain img */}
            <img alt="" src={opts.backgroundImage} width={W} height={H} style={{ width: W, height: H, objectFit: "cover" }} />
            {/* the tint sits under the text (left) and fades out to the right, so the photo keeps its real colours there */}
            <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, backgroundImage: `linear-gradient(90deg, ${rgba(bg, 0.82)} 0%, ${rgba(bg, 0.6)} 45%, ${rgba(bg, 0)} 75%)` }} />
          </div>
        )}
        <div style={{ display: "flex", flexShrink: 0, fontFamily: "Anton", fontSize: headSize, lineHeight: 1, letterSpacing: -2 }}>{opts.headline}</div>
        {(opts.badge || subtitle) && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 18, flexShrink: 1, minWidth: 0 }}>
            {opts.badge && <div style={{ display: "flex", background: accent, color: badgeText, fontFamily: "Plex", fontSize: 34, padding: "6px 22px", borderRadius: 999 }}>{opts.badge}</div>}
            {/* over a photo the subtitle wraps early, leaving the right side to the picture */}
            {subtitle && <div style={{ display: "flex", fontFamily: "Plex", fontSize: 46, lineHeight: 1.2, ...(opts.backgroundImage ? { maxWidth: 300 } : {}) }}>{subtitle}</div>}
          </div>
        )}
      </div>
    ),
    { width: W, height: H, fonts: await loadFonts() },
  );
  return Buffer.from(await res.arrayBuffer());
}
