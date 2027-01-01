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
          // merchant photo under a tint of the coupon colour, so the offer stays readable
          <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, display: "flex" }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- Satori draws plain img */}
            <img alt="" src={opts.backgroundImage} width={W} height={H} style={{ width: W, height: H, objectFit: "cover" }} />
            <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, background: bg, opacity: 0.45 }} />
          </div>
        )}
        <div style={{ display: "flex", flexShrink: 0, fontFamily: "Anton", fontSize: headSize, lineHeight: 1, letterSpacing: -2 }}>{opts.headline}</div>
        {(opts.badge || subtitle) && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 18, flexShrink: 1, minWidth: 0 }}>
            {opts.badge && <div style={{ display: "flex", background: accent, color: badgeText, fontFamily: "Plex", fontSize: 34, padding: "6px 22px", borderRadius: 999 }}>{opts.badge}</div>}
            {subtitle && <div style={{ display: "flex", fontFamily: "Plex", fontSize: 46, lineHeight: 1.2 }}>{subtitle}</div>}
          </div>
        )}
      </div>
    ),
    { width: W, height: H, fonts: await loadFonts() },
  );
  return Buffer.from(await res.arrayBuffer());
}

/**
 * The strip of the merchant's own enrolment pass (lib/wallet/enroll-pass): a small pill, a big "SCANNEZ-MOI", one line under it
 * and a QR sign. No stamps on it. Same 1125×369 as a store card's strip, in the card's own colour so it sits flush in the pass;
 * over a photo the tint is stronger than on a coupon, because the words are the point.
 */
export async function renderEnrollStrip(opts: { pill: string; headline: string; subtitle: string; background: string; foreground?: string; accent?: string; width?: number; height?: number; backgroundImage?: string | null }) {
  const W = opts.width ?? 1125, H = opts.height ?? 369;
  const k = H / 369;
  const fg = opts.foreground ?? "#FFFFFF";
  const accent = opts.accent ?? "#C6F36B";
  const bg = /^#[0-9a-f]{6}$/i.test(opts.background) ? opts.background : "#101828";
  const pillText = luminance(accent) > 0.35 ? "#0F172A" : "#FFFFFF";
  // the sign takes the accent colour when it shows on the card's colour, the text colour otherwise
  const sign = Math.abs(luminance(accent) - luminance(bg)) > 0.12 ? accent : fg;
  const glyph = Math.round(184 * k);
  // over a photo the sign sits on a plate of the card's colour, so it reads whatever the picture shows behind it
  const pad = opts.backgroundImage ? Math.round(22 * k) : 0;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(bg.slice(i, i + 2), 16));
  const res = new ImageResponse(
    (
      <div style={{ width: W, height: H, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 80px", color: fg, position: "relative", background: bg }}>
        {opts.backgroundImage && (
          <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, display: "flex" }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- Satori draws plain img */}
            <img alt="" src={opts.backgroundImage} width={W} height={H} style={{ width: W, height: H, objectFit: "cover" }} />
            <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, background: bg, opacity: 0.62 }} />
          </div>
        )}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: Math.round(14 * k) }}>
          <div style={{ display: "flex", background: accent, color: pillText, fontFamily: "Plex", fontSize: Math.round(30 * k), letterSpacing: 2, padding: "6px 22px", borderRadius: 999 }}>{opts.pill}</div>
          <div style={{ display: "flex", fontFamily: "Anton", fontSize: Math.round(146 * k), lineHeight: 1, letterSpacing: -1 }}>{opts.headline}</div>
          <div style={{ display: "flex", fontFamily: "Plex", fontSize: Math.round(40 * k), lineHeight: 1.2 }}>{opts.subtitle}</div>
        </div>
        <div style={{ display: "flex", padding: pad, borderRadius: Math.round(34 * k), background: pad ? `rgba(${r},${g},${b},0.84)` : "transparent" }}>
          <svg width={glyph - pad} height={glyph - pad} viewBox="0 0 24 24" fill="none" stroke={sign} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <rect width="5" height="5" x="3" y="3" rx="1" /><rect width="5" height="5" x="16" y="3" rx="1" /><rect width="5" height="5" x="3" y="16" rx="1" />
            <path d="M21 16h-3a2 2 0 0 0-2 2v3" /><path d="M21 21v.01" /><path d="M12 7v3a2 2 0 0 1-2 2H7" /><path d="M3 12h.01" /><path d="M12 3h.01" /><path d="M12 16v.01" /><path d="M16 12h1" /><path d="M21 12v.01" /><path d="M12 21v-1" />
          </svg>
        </div>
      </div>
    ),
    { width: W, height: H, fonts: await loadFonts() },
  );
  return Buffer.from(await res.arrayBuffer());
}
