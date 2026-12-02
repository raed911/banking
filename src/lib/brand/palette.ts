/**
 * White-label theme: the interface's accent scale (named "lime", VAYRO's Electric Lime) and its dark navy surfaces
 * are CSS variables; on a partner's domain they are recomputed from the partner's two colours.
 */
type RGB = [number, number, number];
const hex = (c: string): RGB => { const n = parseInt(c.replace("#", ""), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const toHex = (c: RGB) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const WHITE: RGB = [255, 255, 255];
const BLACK: RGB = [0, 0, 0];

/** WCAG relative luminance (0 black … 1 white). */
export function luminance(c: string | RGB) {
  const [r, g, b] = (typeof c === "string" ? hex(c) : c).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** CSS variables overriding the accent scale and the navy surfaces, for a partner's colours. */
export function partnerThemeVars(primary: string, accent: string): Record<string, string> {
  // the accent carries dark text (buttons, badges, scanner): lighten it until dark text stays readable
  let a = hex(accent);
  for (let i = 0; i < 8 && luminance(a) < 0.4; i++) a = mix(a, WHITE, 0.12);
  const p = hex(primary);
  const v: Record<string, string> = {
    "--color-lime": toHex(a),
    "--color-lime-50": toHex(mix(a, WHITE, 0.92)), "--color-lime-100": toHex(mix(a, WHITE, 0.82)), "--color-lime-200": toHex(mix(a, WHITE, 0.6)),
    "--color-lime-300": toHex(a),
    "--color-lime-400": toHex(mix(a, BLACK, 0.1)), "--color-lime-500": toHex(mix(a, BLACK, 0.25)), "--color-lime-600": toHex(mix(a, BLACK, 0.42)),
    "--color-lime-700": toHex(mix(a, BLACK, 0.55)), "--color-lime-800": toHex(mix(a, BLACK, 0.65)), "--color-lime-900": toHex(mix(a, BLACK, 0.72)),
    // dark surfaces (sidebar, dark cards, dark buttons): a deep shade of the partner's main colour
    "--color-ink-800": toHex(mix(p, BLACK, 0.58)), "--color-ink-850": toHex(mix(p, BLACK, 0.64)),
    "--color-ink-900": toHex(mix(p, BLACK, 0.7)), "--color-navy": toHex(mix(p, BLACK, 0.7)), "--color-ink-950": toHex(mix(p, BLACK, 0.78)),
  };
  const [r, g, b] = a;
  v["--ring"] = `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)} / 0.6)`;
  return v;
}

export const themeCss = (vars: Record<string, string>) => `:root{${Object.entries(vars).map(([k, x]) => `${k}:${x}`).join(";")}}`;
