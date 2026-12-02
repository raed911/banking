import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

/**
 * The coupon's strip: big offer ("-20%") in Anton, optional "NOUVEAU" pill and subtitle.
 * Rendered with Satori (fonts bundled under assets/fonts, so it never depends on system fonts).
 * Apple strip @3x = 1125×369; Google hero = 1032×336 (same ratio is fine).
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
const latinOnly = (s: string) => /^[\x20-\x7EÀ-ſ’'«»–—…]*$/.test(s);

export async function renderCouponStrip(opts: { headline: string; subtitle?: string | null; badge?: string | null; background: string; foreground?: string; accent?: string; width?: number; height?: number }) {
  const W = opts.width ?? 1125, H = opts.height ?? 369;
  const fg = opts.foreground ?? "#FFFFFF";
  const accent = opts.accent ?? "#C6F36B";
  const bg = /^#[0-9a-f]{6}$/i.test(opts.background) ? opts.background : "#7C2D4B";
  // Satori cannot shape Arabic script: Latin subtitles only (the coupon name is shown natively by the Wallet below the strip)
  const subtitle = opts.subtitle && latinOnly(opts.subtitle) ? opts.subtitle : null;
  const headSize = opts.headline.length <= 5 ? 230 : opts.headline.length <= 8 ? 175 : 130;
  const res = new ImageResponse(
    (
      <div style={{ width: W, height: H, display: "flex", alignItems: "center", padding: "0 70px", gap: 48, color: fg, backgroundImage: `linear-gradient(115deg, ${shade(bg, -0.28)} 0%, ${bg} 55%, ${shade(bg, 0.12)} 100%)` }}>
        <div style={{ display: "flex", fontFamily: "Anton", fontSize: headSize, lineHeight: 1, letterSpacing: -4 }}>{opts.headline}</div>
        {(opts.badge || subtitle) && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 18, maxWidth: W * 0.4 }}>
            {opts.badge && <div style={{ display: "flex", background: accent, color: "#0F172A", fontFamily: "Plex", fontSize: 34, padding: "6px 22px", borderRadius: 999 }}>{opts.badge}</div>}
            {subtitle && <div style={{ display: "flex", fontFamily: "Plex", fontSize: 46, lineHeight: 1.2 }}>{subtitle}</div>}
          </div>
        )}
      </div>
    ),
    { width: W, height: H, fonts: await loadFonts() },
  );
  return Buffer.from(await res.arrayBuffer());
}
