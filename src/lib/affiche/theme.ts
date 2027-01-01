/**
 * Colours of the counter poster ("affiche"), derived from the merchant's own card so the print matches the pass.
 * Pure functions, no DOM: unit-tested.
 */
export type CardColors = { bg: string; fg: string; label: string; accent: string };
/** The colours as they are stored on a card design: any of them may be missing. */
export type CardColorsInput = Partial<Record<keyof CardColors, string | null>>;

const FALLBACK: CardColors = { bg: "#101828", fg: "#FFFFFF", label: "#C6F36B", accent: "#C6F36B" };
const HEX6 = /^#?([0-9a-f]{6})$/i;
const HEX3 = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i;

/** A clean `#RRGGBB`, or the fallback when the value is not a hex colour. */
export function hex(value: string | null | undefined, fallback: string): string {
  const v = (value ?? "").trim();
  const long = HEX6.exec(v);
  if (long) return `#${long[1]!.toUpperCase()}`;
  const short = HEX3.exec(v);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toUpperCase();
  return fallback;
}

export function rgb(color: string): [number, number, number] {
  const n = parseInt(hex(color, "#101828").slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

const toHex = (r: number, g: number, b: number) => `#${[r, g, b].map((c) => Math.round(Math.max(0, Math.min(255, c))).toString(16).padStart(2, "0")).join("")}`.toUpperCase();

/** `a` moved toward `b` by `t` (0 → a, 1 → b). */
export function mix(a: string, b: string, t: number): string {
  const A = rgb(a), B = rgb(b);
  return toHex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
}

export function rgba(color: string, alpha: number): string {
  const [r, g, b] = rgb(color);
  return `rgba(${r},${g},${b},${alpha})`;
}

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function luminance(color: string): number {
  const [r, g, b] = rgb(color).map((c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** HSL saturation, 0 (grey) to 1. */
export function saturation(color: string): number {
  const [r, g, b] = rgb(color).map((c) => c / 255) as [number, number, number];
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  return max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
}

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: string, b: string): number {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export interface AfficheTheme extends CardColors {
  /** the dark colour of the poster: headlines on white, dark panels */
  ink: string;
  /** the card's most colourful colour: highlights on white paper */
  brand: string;
  /** text on top of `brand` */
  onBrand: string;
  /** the highlight on a panel filled with `ink` */
  brandOnInk: string;
  /** text on top of `brandOnInk` */
  onBrandOnInk: string;
  /** very light tint of `brand` for soft panels on white */
  tint: string;
  /** readable text on the card's own background (the "carte" model is printed on it) */
  onBg: string;
  /** highlight on the card's own background */
  hi: string;
  /** text on top of `hi` */
  onHi: string;
  /** the colour the QR code is printed in: always dark enough to scan */
  qr: string;
}

const NAVY = "#101828";

/** Black-ish or white, whichever reads better on `color`. */
const textOn = (color: string, dark: string) => (contrast(color, dark) >= contrast(color, "#FFFFFF") ? dark : "#FFFFFF");

export function afficheTheme(colors: CardColorsInput | null | undefined): AfficheTheme {
  const bg = hex(colors?.bg, FALLBACK.bg), fg = hex(colors?.fg, FALLBACK.fg);
  const accent = hex(colors?.accent, FALLBACK.accent), label = hex(colors?.label, accent);
  // ink: the card's own dark colour when it has one, so a navy card gives a navy poster and a cream card with brown text a brown-black one
  const dark = (c: string) => contrast(c, "#FFFFFF") >= 4.5;
  const ink = dark(bg) ? bg : dark(fg) ? fg : NAVY;
  // brand: the first colour of the card that is really a colour (not grey, not almost white or black) and stands out from the ink
  const brand = [accent, label, bg].find((c) => saturation(c) > 0.18 && luminance(c) > 0.03 && luminance(c) < 0.9 && contrast(c, ink) > 1.6) ?? ink;
  const brandOnInk = contrast(brand, ink) > 2.5 ? brand : "#FFFFFF";
  const tint = brand === ink ? "#F2F4F7" : mix(brand, "#FFFFFF", luminance(brand) > 0.5 ? 0.72 : 0.86);
  const onBg = contrast(fg, bg) >= 3 ? fg : textOn(bg, NAVY);
  const hi = [label, accent].find((c) => contrast(c, bg) > 2.4) ?? onBg;
  return {
    bg, fg, label, accent, ink, brand, onBrand: textOn(brand, ink), brandOnInk, tint, onBg, hi,
    // on a highlight, the text takes the colour of the surface around it when that reads well (navy on lime, cream on brown)
    onBrandOnInk: contrast(brandOnInk, ink) >= 4.5 ? ink : textOn(brandOnInk, NAVY),
    onHi: contrast(hi, bg) >= 4.5 ? bg : textOn(hi, NAVY),
    qr: contrast(ink, "#FFFFFF") >= 9 ? ink : NAVY,
  };
}
