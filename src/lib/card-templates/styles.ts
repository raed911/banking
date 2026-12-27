/**
 * Progress styles: ways other than a grid of stamps to show "k of n" on the card's strip (1125×369, the Apple strip @3x).
 * A glass that fills, a pizza completed slice by slice, weights added to a bar… Every drawing is original VAYRO artwork.
 * Pure functions returning SVG markup: used for the Apple Wallet strip, the Google Wallet banner and the web card.
 * Colours are checked by `safePalette` before they reach here, so the markup only ever holds our own text.
 */
import { DRAW, mix } from "./styles-draw";
import { glowColor } from "@/lib/wallet/glow";

export type Pal = { bg: string; fg: string; accent: string; label: string; glow?: string; cols?: string[]; liquid?: string; foam?: string; bean?: string };
export const STRIP_W = 1125, STRIP_H = 369;
export const PROGRESS_STYLES = Object.keys(DRAW);
export const isProgressStyle = (s: unknown): s is string => typeof s === "string" && Object.hasOwn(DRAW, s);

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (v: unknown, fallback: string) => (typeof v === "string" && HEX.test(v) ? v : fallback);
/** Shades of the accent colour, for drawings whose pieces take the card's own colour (nails, clothes, stones). */
export const themeTints = (accent: string, label: string) => [accent, mix(accent, "#ffffff", 0.35), mix(accent, "#000000", 0.22), mix(accent, label, 0.6)];

/** Only 6-digit hex colours get through: the palette is stored per design, and it ends up inside SVG markup. */
export function safePalette(base: { bg?: string | null; fg?: string | null; accent?: string | null; label?: string | null }, extra?: unknown): Pal {
  const x = (extra && typeof extra === "object" && !Array.isArray(extra) ? extra : {}) as Record<string, unknown>;
  const p: Pal = { bg: hex(base.bg, "#101828"), fg: hex(base.fg, "#FFFFFF"), accent: hex(base.accent, "#C6F36B"), label: hex(base.label, "#C6F36B") };
  // the glow and the tints follow the card's own colours, so a merchant who recolours a template keeps a coherent drawing
  if (x.glow) p.glow = glowColor(p.bg);
  for (const key of ["liquid", "foam", "bean"] as const) if (HEX.test(String(x[key]))) p[key] = String(x[key]);
  if (x.cols === "theme") p.cols = themeTints(p.accent, p.label);
  else if (Array.isArray(x.cols)) { const cols = x.cols.filter((c): c is string => typeof c === "string" && HEX.test(c)).slice(0, 8); if (cols.length) p.cols = cols; }
  return p;
}

/** Several cards on one page: give each drawing its own gradient/clip ids. */
export function withUniqueIds(svg: string, suffix: string) {
  const s = suffix.replace(/[^a-zA-Z0-9]/g, "");
  return svg.replace(/id="([a-zA-Z0-9]+)"/g, `id="$1_${s}"`).replace(/url\(#([a-zA-Z0-9]+)\)/g, `url(#$1_${s})`);
}

/** The progress drawing of a design, or null when the card shows classic stamps. */
export function progressOf(d: { progress_style?: string | null; progress_colors?: unknown; background_color?: string | null; foreground_color?: string | null; accent_color?: string | null; label_color?: string | null } | null | undefined) {
  if (!d || !isProgressStyle(d.progress_style)) return null;
  return { style: d.progress_style, palette: safePalette({ bg: d.background_color, fg: d.foreground_color, accent: d.accent_color, label: d.label_color }, d.progress_colors) };
}

/** The strip for one card: the style's drawing at k of n on the card colour (with the soft centre glow when the palette has one). */
export function progressStripSvg(style: string, n: number, k: number, p: Pal) {
  const draw = isProgressStyle(style) ? DRAW[style] : undefined;
  const steps = Math.max(1, Math.min(Math.round(n) || 1, 20));
  const done = Math.max(0, Math.min(Math.round(k) || 0, steps));
  const glow = p.glow ? `<defs><radialGradient id="bgl" cx="50%" cy="50%" r="62%"><stop offset="0" stop-color="${p.glow}"/><stop offset="0.85" stop-color="${p.bg}"/></radialGradient></defs><rect width="${STRIP_W}" height="${STRIP_H}" fill="url(#bgl)"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${STRIP_W}" height="${STRIP_H}" viewBox="0 0 ${STRIP_W} ${STRIP_H}"><rect width="${STRIP_W}" height="${STRIP_H}" fill="${p.bg}"/>${glow}${draw ? draw(steps, done, p) : ""}</svg>`;
}
