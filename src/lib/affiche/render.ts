/**
 * The counter poster ("affiche") of an enrolment QR code, drawn on a canvas in the browser.
 * Everything is laid out in a 1000 × 1414 space (the ISO A ratio: the same file prints on A4, A5 or A6 without cropping).
 * Three models share the same data; the colours come from the merchant's card (see ./theme).
 * Canvas rather than DOM → image: one code path for the preview and the export, and it works on iPhone Safari.
 */
import QRCode from "qrcode";
import { glowColor } from "@/lib/wallet/glow";
import { STAMP_ICON_SVG } from "@/lib/wallet/stamp-icons";
import { AFFICHE_ARABIC, AFFICHE_COPY, type AfficheCopy, type AfficheLang, type AfficheOffer, type ProgramType } from "./copy";
import { afficheTheme, contrast, rgba, type AfficheTheme, type CardColorsInput } from "./theme";

export const AFFICHE_W = 1000, AFFICHE_H = 1414;
/** « carte » comes first and is the default: it is built around the merchant's own card (its colours, its drawing, its logo), so no two businesses get the same poster. */
export const AFFICHE_MODELS = ["carte", "clair", "promo"] as const;
export type AfficheModel = (typeof AFFICHE_MODELS)[number];
/** Pixel widths of the exports: the image (A5 at 300 dpi) and the print file (A4 at 300 dpi). */
export const AFFICHE_IMAGE_WIDTH = 1748, AFFICHE_PRINT_WIDTH = 2480;

export interface AfficheData {
  /** the business, as it signs the poster */
  merchantName: string;
  /** the name written on the card (its own text when the design has one) */
  cardName: string;
  type: ProgramType;
  stampsRequired: number | null;
  offer: AfficheOffer;
  colors: CardColorsInput;
  stampIcon: string;
  glow: boolean;
  /** stamp positions (1-based) that unlock a gift, the last one included */
  milestones: number[];
  /** the enrolment link the QR code opens */
  url: string;
  lang: AfficheLang;
  /** print the extra line in Arabic */
  arabic: boolean;
  /** white-label: the partner's name replaces VAYRO's signature */
  brand: { partner: boolean; name: string };
}

type Img = HTMLImageElement | HTMLCanvasElement | ImageBitmap;
export interface AfficheAssets {
  logo?: Img | null;
  /** the card's banner image */
  strip?: Img | null;
  /** the merchant's own stamp image */
  stampImage?: Img | null;
  /** the card's progress drawing (already at the sample fill) */
  progress?: Img | null;
  /** the official "Add to Apple Wallet" / "Add to Google Wallet" badges, drawn as they are */
  apple?: Img | null;
  google?: Img | null;
}

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2, M = 70, WHITE = "#FFFFFF", GRAY = "#667085", LINE = "#E4E7EC", NAVY = "#101828", LIME = "#C6F36B";
const F = {
  sans: '"Inter Tight Variable", "IBM Plex Sans Arabic", system-ui, sans-serif',
  display: 'Anton, "Inter Tight Variable", sans-serif',
  script: "Caveat, cursive",
  ar: '"IBM Plex Sans Arabic", "Inter Tight Variable", sans-serif',
};
/** The faces the poster draws with: a canvas only uses fonts that are already loaded (`document.fonts.load(face, text)` for each). */
export const AFFICHE_FONTS = ['500 32px "Inter Tight Variable"', '800 32px "Inter Tight Variable"', "400 32px Anton", "600 32px Caveat", '500 32px "IBM Plex Sans Arabic"', '600 32px "IBM Plex Sans Arabic"'] as const;

// lucide icons (ISC licence), inner markup of a 24 × 24 stroke icon
const ICON = {
  gift: '<path d="M12 7v14"></path><path d="M20 11v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8"></path><path d="M7.5 7a1 1 0 0 1 0-5A4.8 8 0 0 1 12 7a4.8 8 0 0 1 4.5-5 1 1 0 0 1 0 5"></path><rect x="3" y="7" width="18" height="4" rx="1"></rect>',
  scan: '<path d="M17 12v4a1 1 0 0 1-1 1h-4"></path><path d="M17 3h2a2 2 0 0 1 2 2v2"></path><path d="M17 8V7"></path><path d="M21 17v2a2 2 0 0 1-2 2h-2"></path><path d="M3 7V5a2 2 0 0 1 2-2h2"></path><path d="M7 17h.01"></path><path d="M7 21H5a2 2 0 0 1-2-2v-2"></path><rect x="7" y="7" width="5" height="5" rx="1"></rect>',
  wallet: '<path d="M3 11h3.75a2 2 0 0 1 1.6.8l.45.6a4 4 0 0 0 6.4 0l.45-.6a2 2 0 0 1 1.6-.8H21"></path><path d="M3 7h18"></path><rect x="3" y="3" width="18" height="18" rx="2"></rect>',
};

// ---------- drawing helpers ----------
const scaleOf = (ctx: Ctx) => { const t = ctx.getTransform(); return Math.hypot(t.a, t.b); };
/** Canvas shadows ignore the current transform: scale them by hand so they look the same at every export size. */
function shadow(ctx: Ctx, color: string, blur: number, dy = 0) { const s = scaleOf(ctx); ctx.shadowColor = color; ctx.shadowBlur = blur * s; ctx.shadowOffsetY = dy * s; ctx.shadowOffsetX = 0; }
/** A rounded rectangle added to a context's path or to a Path2D; drawn with arcs where `roundRect` is missing (Safari before 16). */
function roundRect(p: Ctx | Path2D, x: number, y: number, w: number, h: number, radius: number) {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  if ((p as { roundRect?: unknown }).roundRect) { p.roundRect(x, y, w, h, r); return; }
  p.moveTo(x + r, y); p.arcTo(x + w, y, x + w, y + h, r); p.arcTo(x + w, y + h, x, y + h, r); p.arcTo(x, y + h, x, y, r); p.arcTo(x, y, x + w, y, r); p.closePath();
}
function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) { ctx.beginPath(); roundRect(ctx, x, y, w, h, r); }
const dims = (img: Img) => ("naturalWidth" in img ? { w: img.naturalWidth, h: img.naturalHeight } : { w: img.width, h: img.height });
function cover(ctx: Ctx, img: Img, x: number, y: number, w: number, h: number) {
  const { w: iw, h: ih } = dims(img);
  if (!iw || !ih) return;
  const s = Math.max(w / iw, h / ih), sw = w / s, sh = h / s;
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
}
function contain(ctx: Ctx, img: Img, x: number, y: number, w: number, h: number) {
  const { w: iw, h: ih } = dims(img);
  if (!iw || !ih) return;
  const s = Math.min(w / iw, h / ih);
  ctx.drawImage(img, x + (w - iw * s) / 2, y + (h - ih * s) / 2, iw * s, ih * s);
}

const GREYED = new WeakMap<object, HTMLCanvasElement>();
/** A colourless copy of an image, for the stamps not earned yet (canvas filters are missing in Safari). */
function greyed(img: Img): Img {
  const known = GREYED.get(img);
  if (known) return known;
  try {
    const c = document.createElement("canvas"), g = c.getContext("2d");
    if (!g) return img;
    c.width = c.height = 256;
    contain(g, img, 0, 0, 256, 256);
    const px = g.getImageData(0, 0, 256, 256), p = px.data;
    for (let i = 0; i < p.length; i += 4) p[i] = p[i + 1] = p[i + 2] = 0.2126 * p[i]! + 0.7152 * p[i + 1]! + 0.0722 * p[i + 2]!;
    g.putImageData(px, 0, 0);
    GREYED.set(img, c);
    return c;
  } catch { return img; } // an image the browser will not let us read: keep its colours
}

interface TextOpts { size: number; weight?: number; family?: string; color?: string; align?: "left" | "right" | "center"; base?: CanvasTextBaseline; ls?: number; rtl?: boolean; alpha?: number }
/** Letter-spacing by hand where the canvas has no `letterSpacing` (older Safari): fine for Latin text only. */
const SPACEABLE = /^[\u0020-\u024F\u2010-\u2027]*$/;
const hasLetterSpacing = (ctx: object): boolean => "letterSpacing" in ctx;
const manualSpacing = (ctx: Ctx, str: string, o: TextOpts): boolean => !!o.ls && !o.rtl && !hasLetterSpacing(ctx) && SPACEABLE.test(str);
function setFont(ctx: Ctx, o: TextOpts) {
  ctx.font = `${o.weight ?? 600} ${o.size}px ${o.family ?? F.sans}`;
  ctx.direction = o.rtl ? "rtl" : "ltr";
  if (hasLetterSpacing(ctx)) ctx.letterSpacing = `${o.ls ?? 0}px`;
}
function measure(ctx: Ctx, str: string, o: TextOpts) {
  ctx.save(); setFont(ctx, o);
  const w = ctx.measureText(str).width + (manualSpacing(ctx, str, o) ? (o.ls ?? 0) * str.length : 0);
  ctx.restore();
  return w;
}
function text(ctx: Ctx, str: string, x: number, y: number, o: TextOpts) {
  ctx.save(); setFont(ctx, o);
  ctx.fillStyle = o.color ?? NAVY; ctx.textBaseline = o.base ?? "alphabetic";
  if (o.alpha != null) ctx.globalAlpha *= o.alpha;
  if (manualSpacing(ctx, str, o)) {
    const ls = o.ls ?? 0, total = ctx.measureText(str).width + ls * str.length;
    let cx = o.align === "center" ? x - total / 2 : o.align === "right" ? x - total : x;
    ctx.textAlign = "left";
    for (const ch of str) { ctx.fillText(ch, cx, y); cx += ctx.measureText(ch).width + ls; }
  } else {
    ctx.textAlign = o.align ?? "left";
    ctx.fillText(str, x, y);
  }
  ctx.restore();
}
/** The largest size (at most `o.size`, at least `min`) at which the text fits `maxW`. */
function fit(ctx: Ctx, str: string, maxW: number, o: TextOpts, min = 14) { let size = o.size; while (size > min && measure(ctx, str, { ...o, size }) > maxW) size -= 1; return size; }
/** The text cut with an ellipsis when it is wider than `maxW`. */
function clip(ctx: Ctx, str: string, maxW: number, o: TextOpts) {
  if (measure(ctx, str, o) <= maxW) return str;
  const chars = Array.from(str);
  while (chars.length > 1 && measure(ctx, `${chars.join("").trimEnd()}…`, o) > maxW) chars.pop();
  return `${chars.join("").trimEnd()}…`;
}
/** Shrinks first, cuts only as a last resort. */
function fitClip(ctx: Ctx, str: string, maxW: number, o: TextOpts, min: number) { const size = fit(ctx, str, maxW, o, min); return { size, str: clip(ctx, str, maxW, { ...o, size }) }; }

const SHAPES = new Map<string, Path2D[]>();
function iconShapes(markup: string) {
  const known = SHAPES.get(markup);
  if (known) return known;
  const out: Path2D[] = [];
  for (const m of markup.matchAll(/<(path|circle|rect|line|ellipse|polyline|polygon)\b([^>]*)>/g)) {
    const a: Record<string, string> = {};
    for (const [, k, v] of (m[2] ?? "").matchAll(/([\w-]+)="([^"]*)"/g)) if (k) a[k] = v ?? "";
    const n = (k: string) => parseFloat(a[k] ?? "0") || 0;
    let p: Path2D;
    if (m[1] === "path") p = new Path2D(a.d ?? "");
    else {
      p = new Path2D();
      if (m[1] === "circle") p.arc(n("cx"), n("cy"), n("r"), 0, TAU);
      else if (m[1] === "ellipse") p.ellipse(n("cx"), n("cy"), n("rx"), n("ry"), 0, 0, TAU);
      else if (m[1] === "rect") { const r = Math.max(n("rx"), n("ry")); if (r) roundRect(p, n("x"), n("y"), n("width"), n("height"), r); else p.rect(n("x"), n("y"), n("width"), n("height")); }
      else if (m[1] === "line") { p.moveTo(n("x1"), n("y1")); p.lineTo(n("x2"), n("y2")); }
      else {
        const pts = (a.points ?? "").trim().split(/[\s,]+/).map(Number);
        for (let i = 0; i + 1 < pts.length; i += 2) { if (i) p.lineTo(pts[i]!, pts[i + 1]!); else p.moveTo(pts[i]!, pts[i + 1]!); }
        if (m[1] === "polygon") p.closePath();
      }
    }
    out.push(p);
  }
  SHAPES.set(markup, out);
  return out;
}
/** A 24 × 24 stroke icon centred on (cx, cy). */
function icon(ctx: Ctx, markup: string, cx: number, cy: number, size: number, color: string, stroke = 2) {
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2); ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color; ctx.lineWidth = stroke; ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (const p of iconShapes(markup)) ctx.stroke(p);
  ctx.restore();
}
/** The drawing of a stamp icon by its name; an unknown name (or one that is not an icon at all, like "constructor") gives the cup. */
const stampMarkup = (name: string) => { const m: unknown = STAMP_ICON_SVG[name]; return typeof m === "string" ? m : STAMP_ICON_SVG.coffee ?? ICON.gift; };

interface Qr { size: number; data: Uint8Array }
/** Error level Q: a quarter of the code can be damaged (a scratch, a reflection on the stand) and it still reads. */
export function afficheQr(url: string): Qr { const { modules } = QRCode.create(url, { errorCorrectionLevel: "Q" }); return { size: modules.size, data: modules.data }; }
/** The QR code with every module snapped to whole device pixels: sharp in print and reliable to scan. (No rotation in the current transform.) */
function drawQr(ctx: Ctx, qr: Qr, x: number, y: number, size: number, color: string) {
  const t = ctx.getTransform(), s = Math.hypot(t.a, t.b), n = qr.size;
  const dx = t.a * x + t.c * y + t.e, dy = t.b * x + t.d * y + t.f;
  const m = Math.max(1, Math.floor((size * s) / n)), total = m * n, ox = Math.round(dx + (size * s - total) / 2), oy = Math.round(dy + (size * s - total) / 2);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = color;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.data[r * n + c]) ctx.fillRect(ox + c * m, oy + r * m, m, m);
  ctx.restore();
}
/** White tile with the QR inside and a quiet zone of at least 4 modules. */
function qrTile(ctx: Ctx, qr: Qr, x: number, y: number, size: number, o: { color: string; r: number; shadow?: string; stroke?: string; lw?: number }) {
  const pad = Math.max(size * 0.1, (size / (qr.size + 8)) * 4), lw = o.lw ?? 0;
  ctx.save(); if (o.shadow) shadow(ctx, o.shadow, 50, 22); rr(ctx, x, y, size, size, o.r); ctx.fillStyle = WHITE; ctx.fill(); ctx.restore();
  if (o.stroke && lw) { rr(ctx, x + lw / 2, y + lw / 2, size - lw, size - lw, o.r - lw / 2); ctx.strokeStyle = o.stroke; ctx.lineWidth = lw; ctx.stroke(); }
  drawQr(ctx, qr, x + pad, y + pad, size - 2 * pad, o.color);
}

/** The merchant's logo in a rounded tile, or its initial. */
function brandTile(ctx: Ctx, S: Scene, x: number, y: number, size: number, bg: string, fg: string) {
  ctx.save(); rr(ctx, x, y, size, size, size * 0.27);
  if (S.A.logo) { ctx.clip(); ctx.fillStyle = WHITE; ctx.fillRect(x, y, size, size); cover(ctx, S.A.logo, x, y, size, size); }
  else { ctx.fillStyle = bg; ctx.fill(); text(ctx, initial(S.d.merchantName), x + size / 2, y + size / 2 + size * 0.03, { size: size * 0.56, weight: 800, color: fg, align: "center", base: "middle" }); }
  ctx.restore();
}
const initial = (name: string) => Array.from(name.trim())[0]?.toUpperCase() ?? "•";

const MARK = ["M568 254 869 598 435 737Z", "M869 598 1301 463 1604 807 1169 947 1062 1333 629 1468 328 1124 762 984Z", "M1065 1334 1500 1194 1366 1678Z"];
function vayroMark(ctx: Ctx, x: number, y: number, size: number) {
  ctx.save(); ctx.translate(x, y); ctx.scale(size / 1780, size / 1780); ctx.translate(-76, -76);
  rr(ctx, 76, 76, 1780, 1780, 400); ctx.fillStyle = NAVY; ctx.fill();
  ctx.fillStyle = LIME; for (const p of MARK) ctx.fill(new Path2D(p));
  ctx.restore();
}
/** "Propulsé par VAYRO" on one line, centred on cx. On a partner's domain: the partner's name, nothing from VAYRO. */
function poweredBy(ctx: Ctx, S: Scene, cx: number, y: number, size: number) {
  const b = S.d.brand, by = S.t.by, name = b.partner ? b.name : "VAYRO", ls = b.partner ? 0 : size * 0.28;
  const w1 = measure(ctx, by, { size, weight: 500 }), w2 = measure(ctx, name, { size, weight: 700, ls }), mw = b.partner ? 0 : size * 1.45, gap = size * 0.5;
  let x = cx - (w1 + gap + (mw ? mw + gap * 0.8 : 0) + w2) / 2;
  text(ctx, by, x, y, { size, weight: 500, color: GRAY, alpha: 0.8 }); x += w1 + gap;
  if (mw) { vayroMark(ctx, x, y - size * 1.08, mw); x += mw + gap * 0.8; }
  text(ctx, name, x, y, { size, weight: 700, color: GRAY, ls });
}

/** The two official wallet badges side by side, centred on cx. Returns the total width. */
function badges(ctx: Ctx, A: AfficheAssets, cx: number, y: number, h: number, gap = 22) {
  const ratio = (img: Img | null | undefined, fallback: number) => { if (!img) return 0; const { w, h: ih } = dims(img); return w && ih ? w / ih : fallback; };
  const wa = h * ratio(A.apple, 110.739 / 35.016), wg = h * ratio(A.google, 199 / 55), total = wa + wg + (wa && wg ? gap : 0);
  let x = cx - total / 2;
  if (A.apple) { ctx.drawImage(A.apple, x, y, wa, h); x += wa + gap; }
  if (A.google) ctx.drawImage(A.google, x, y, wg, h);
  return total;
}

type Pt = [number, number];
/** A hand-drawn curved arrow from p0 to p1. */
function arrow(ctx: Ctx, p0: Pt, c1: Pt, c2: Pt, p1: Pt, color: string, lw = 5.5, head = 26) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], p1[0], p1[1]); ctx.stroke();
  const a = Math.atan2(p1[1] - c2[1], p1[0] - c2[0]);
  ctx.beginPath(); ctx.moveTo(p1[0] - head * Math.cos(a - 0.5), p1[1] - head * Math.sin(a - 0.5)); ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p1[0] - head * Math.cos(a + 0.5), p1[1] - head * Math.sin(a + 0.5)); ctx.stroke();
  ctx.restore();
}

interface Scene { ctx: Ctx; d: AfficheData; A: AfficheAssets; th: AfficheTheme; t: AfficheCopy; qr: Qr; count: number | null; unit: string; gift: string }
/** 1 000 on a French poster, 1,000 on an English one. */
const num = (S: Scene, n: number) => n.toLocaleString(S.d.lang === "en" ? "en-US" : "fr-FR");

/** Numbered steps, one under the other. */
function stepsColumn(S: Scene, x: number, y: number, w: number, row: number) {
  const { ctx, th } = S;
  S.t.steps[S.d.type].forEach(([a, b], i) => {
    const cy = y + i * row + 30;
    ctx.beginPath(); ctx.arc(x + 30, cy, 30, 0, TAU); ctx.fillStyle = th.brand; ctx.fill();
    text(ctx, String(i + 1), x + 30, cy + 2, { size: 30, weight: 800, color: th.onBrand, align: "center", base: "middle" });
    text(ctx, a, x + 84, cy - 4, { size: fit(ctx, a, w - 84, { size: 31, weight: 700, ls: -0.4 }, 20), weight: 700, color: th.ink, ls: -0.4 });
    text(ctx, b, x + 84, cy + 27, { size: fit(ctx, b, w - 84, { size: 23, weight: 500 }, 16), weight: 500, color: GRAY });
  });
}

/** How many stamps the sample card on the poster shows as earned. */
export const sampleFilled = (total: number) => Math.min(3, Math.max(0, total - 1));
const stampTotal = (d: AfficheData) => Math.max(1, Math.min(d.stampsRequired ?? 10, 20));

/** The loyalty card as the app shows it (header, stamps / banner / drawing, member and reward), `w` wide. */
function drawCard(S: Scene, x: number, y: number, w: number, o: { shadow: string; ring: string }) {
  const { ctx, d, A, th, t } = S, k = w / 340;
  const total = stampTotal(d), filled = sampleFilled(total), cols = total <= 6 ? 6 : total <= 10 ? 5 : 7, rows = Math.ceil(total / cols), cell = (340 - 40 - (cols - 1) * 8) / cols;
  const points = d.type === "points", pr = !points && A.progress ? dims(A.progress) : null;
  const bodyH = pr && pr.w ? (340 * pr.h) / pr.w : A.strip || points ? 112 : 24 + rows * cell + (rows - 1) * 8, H = 68 + bodyH + 12 + 33.5 + 20;
  const balance = points ? (S.count ? Math.max(10, Math.round((S.count * 0.6) / 10) * 10) : 120) : filled;
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  ctx.save(); shadow(ctx, o.shadow, 46, 24); rr(ctx, 0, 0, 340, H, 22); ctx.fillStyle = th.bg; ctx.fill(); ctx.restore();
  ctx.save(); rr(ctx, 0, 0, 340, H, 22); ctx.clip();
  const halo = ctx.createRadialGradient(330, -10, 0, 330, -10, 210); halo.addColorStop(0, rgba(th.accent, 0.28)); halo.addColorStop(1, rgba(th.accent, 0)); ctx.fillStyle = halo; ctx.fillRect(0, 0, 340, H);
  // header
  ctx.save(); rr(ctx, 20, 18, 32, 32, 8);
  if (A.logo) { ctx.clip(); cover(ctx, A.logo, 20, 18, 32, 32); }
  else { ctx.fillStyle = th.accent; ctx.fill(); text(ctx, initial(d.cardName), 36, 35, { size: 15, weight: 800, color: th.bg, align: "center", base: "middle" }); }
  ctx.restore();
  text(ctx, clip(ctx, d.cardName, 168, { size: 15, weight: 600, ls: -0.3 }), 62, 39.5, { size: 15, weight: 600, color: th.fg, ls: -0.3 });
  text(ctx, S.t.unit[d.type](2).toUpperCase(), 320, 26.5, { size: 9, weight: 600, color: th.label, align: "right", ls: 1.26 });
  text(ctx, points ? num(S, balance) : `${filled}/${total}`, 320, 46.5, { size: 18, weight: 600, color: th.fg, align: "right" });
  // body: the progress drawing, the banner, the points balance or the stamps
  const by = 68;
  if (pr && A.progress) ctx.drawImage(A.progress, 0, by, 340, bodyH);
  else if (A.strip || points) {
    if (A.strip) cover(ctx, A.strip, 0, by, 340, bodyH);
    else { const g = ctx.createLinearGradient(0, by, 238, by + bodyH); g.addColorStop(0, rgba(th.accent, 0.15)); g.addColorStop(1, rgba(th.accent, 0)); ctx.fillStyle = g; ctx.fillRect(0, by, 340, bodyH); }
    if (points) {
      ctx.save(); if (A.strip) shadow(ctx, "rgba(0,0,0,0.55)", 12, 2);
      text(ctx, num(S, balance), 20, by + 66, { size: 48, weight: 400, family: F.display, color: th.fg });
      text(ctx, t.pointsAvailable, 20, by + 86, { size: 12, weight: 500, color: th.fg, alpha: A.strip ? 0.85 : 0.7 });
      ctx.restore();
    }
  } else {
    if (d.glow) { const g = ctx.createRadialGradient(170, by + bodyH / 2, 0, 170, by + bodyH / 2, 221); g.addColorStop(0, glowColor(th.bg)); g.addColorStop(0.75, th.bg); g.addColorStop(1, th.bg); ctx.fillStyle = g; ctx.fillRect(0, by, 340, bodyH); }
    for (let i = 0; i < total; i++) {
      const cx = 20 + (i % cols) * (cell + 8) + cell / 2, cy = by + 12 + Math.floor(i / cols) * (cell + 8) + cell / 2, on = i < filled, gift = d.milestones.includes(i + 1), bare = !!A.stampImage && !gift;
      if (!bare) {
        ctx.beginPath(); ctx.arc(cx, cy, cell / 2 - (gift && !on ? 1 : 0.5), 0, TAU);
        if (on) { ctx.fillStyle = th.accent; ctx.fill(); }
        else { ctx.save(); ctx.strokeStyle = gift ? th.accent : rgba(th.fg, 0.2); ctx.lineWidth = gift ? 2 : 1; if (gift) ctx.setLineDash([5, 4]); ctx.stroke(); ctx.restore(); }
      }
      if (gift) icon(ctx, ICON.gift, cx, cy, cell * 0.45, on ? th.bg : th.accent, 2.2);
      else if (A.stampImage) { ctx.save(); if (!on) ctx.globalAlpha *= 0.3; contain(ctx, on ? A.stampImage : greyed(A.stampImage), cx - cell * 0.46, cy - cell * 0.46, cell * 0.92, cell * 0.92); ctx.restore(); }
      else icon(ctx, stampMarkup(d.stampIcon), cx, cy, cell * 0.45, on ? th.bg : rgba(th.fg, 0.33), 2.2);
    }
  }
  // member and reward
  const fy = by + bodyH + 12;
  text(ctx, t.member, 20, fy + 10, { size: 9, weight: 600, color: th.label, ls: 1.26 });
  text(ctx, t.yourName, 20, fy + 28.5, { size: 14, weight: 500, color: th.fg });
  text(ctx, t.reward, 320, fy + 10, { size: 9, weight: 600, color: th.label, align: "right", ls: 1.26 });
  text(ctx, clip(ctx, S.gift, 176, { size: 14, weight: 500 }), 320, fy + 28.5, { size: 14, weight: 500, color: th.fg, align: "right" });
  ctx.restore();
  rr(ctx, 0.5, 0.5, 339, H - 1, 22); ctx.strokeStyle = o.ring; ctx.lineWidth = 1; ctx.stroke();
  ctx.restore();
  return H * k;
}
const cardHeight = (S: Scene, w: number) => {
  const total = stampTotal(S.d), cols = total <= 6 ? 6 : total <= 10 ? 5 : 7, rows = Math.ceil(total / cols), cell = (340 - 40 - (cols - 1) * 8) / cols;
  const pr = S.d.type !== "points" && S.A.progress ? dims(S.A.progress) : null;
  return (68 + (pr && pr.w ? (340 * pr.h) / pr.w : S.A.strip || S.d.type === "points" ? 112 : 24 + rows * cell + (rows - 1) * 8) + 65.5) * (w / 340);
};

// ---------- model « clair »: white paper, little ink ----------
function clair(S: Scene) {
  const { ctx, d, th, t } = S, W = AFFICHE_W, H = AFFICHE_H;
  ctx.fillStyle = WHITE; ctx.fillRect(0, 0, W, H);
  // header
  brandTile(ctx, S, M, 62, 84, th.ink, th.brandOnInk);
  const nameOpts = { size: 40, weight: 700, ls: -0.8 }, name = fitClip(ctx, d.merchantName, d.arabic ? 520 : 754, nameOpts, 28);
  text(ctx, name.str, M + 106, 99, { ...nameOpts, size: name.size, color: th.ink });
  text(ctx, t.kicker, M + 106, 135, { size: 25, weight: 500, color: GRAY });
  if (d.arabic) text(ctx, AFFICHE_ARABIC.card, W - M, 116, { size: 30, weight: 600, color: th.ink, family: F.ar, rtl: true, align: "right" });
  // headline, its last words on a marker stroke
  const ho = { size: 108, weight: 800, ls: -3.4 }, [l1, l2a, l2b] = t.h1;
  const hs = Math.min(fit(ctx, l1, W - 2 * M, ho, 60), fit(ctx, l2a + l2b, W - 2 * M - 24, ho, 60));
  text(ctx, l1, M - 4, 266, { ...ho, size: hs, color: th.ink });
  const y2 = 266 + hs * 1.1, w0 = measure(ctx, l2a, { ...ho, size: hs }), w1 = measure(ctx, l2b, { ...ho, size: hs });
  text(ctx, l2a, M - 4, y2, { ...ho, size: hs, color: th.ink });
  ctx.save(); ctx.translate(M - 4 + w0 + w1 / 2, y2 - hs * 0.3); ctx.rotate(-0.012); rr(ctx, -w1 / 2 - 14, -hs * 0.52, w1 + 26, hs * 1.04, hs * 0.2); ctx.fillStyle = th.brand; ctx.fill(); ctx.restore();
  text(ctx, l2b, M - 4 + w0, y2, { ...ho, size: hs, color: th.onBrand });
  // the gift
  const py = y2 + 58, ph = 160;
  rr(ctx, M, py, W - 2 * M, ph, 40); ctx.fillStyle = th.tint; ctx.fill();
  ctx.beginPath(); ctx.arc(M + 82, py + ph / 2, 48, 0, TAU); ctx.fillStyle = th.ink; ctx.fill();
  icon(ctx, ICON.gift, M + 82, py + ph / 2, 48, th.brandOnInk, 2);
  const chip = S.count ? `${num(S, S.count)} ${S.unit}` : "", cw = chip ? measure(ctx, chip, { size: 30, weight: 700 }) + 52 : 0, tw = W - 2 * M - 158 - (cw ? cw + 56 : 32);
  text(ctx, t.gift, M + 158, py + 62, { size: 20, weight: 700, color: th.ink, ls: 3, alpha: 0.6 });
  const gift = fitClip(ctx, S.gift, tw, { size: 50, weight: 800, ls: -1.2 }, 26);
  text(ctx, gift.str, M + 158, py + 116, { size: gift.size, weight: 800, color: th.ink, ls: -1.2 });
  if (chip) { rr(ctx, W - M - 32 - cw, py + ph / 2 - 32, cw, 64, 32); ctx.fillStyle = th.ink; ctx.fill(); text(ctx, chip, W - M - 32 - cw / 2, py + ph / 2 + 2, { size: 30, weight: 700, color: WHITE, align: "center", base: "middle" }); }
  // QR code and steps
  const qy = py + ph + 44, qs = 446;
  qrTile(ctx, S.qr, M, qy, qs, { stroke: th.ink, lw: 6, r: 46, color: th.qr });
  scanNote(S, 596, qy + 64, 74, qy);
  stepsColumn(S, 566, qy + 186, W - M - 566, 92);
  if (d.arabic) text(ctx, AFFICHE_ARABIC.scan, M + qs / 2, qy + qs + 48, { size: 29, weight: 600, family: F.ar, rtl: true, align: "center", color: th.ink });
  // wallets and signature
  const by = qy + qs + (d.arabic ? 82 : 62);
  badges(ctx, S.A, W / 2, by, 68);
  text(ctx, t.noApp, W / 2, by + 104, { size: 24, weight: 500, color: GRAY, align: "center" });
  ctx.fillStyle = LINE; ctx.fillRect(M, H - 82, W - 2 * M, 2);
  poweredBy(ctx, S, W / 2, H - 40, 20);
}

/** "Scannez-moi !" in handwriting with an arrow to the QR tile on its left (models « clair » and « promo »). */
function scanNote(S: Scene, x: number, y: number, size: number, qy: number) {
  const { ctx, th, t } = S, maxW = AFFICHE_W - M - x + 8, s = fit(ctx, t.scan, maxW, { size, weight: 600, family: F.script }, 40);
  ctx.save(); ctx.translate(x, y); ctx.rotate(-0.1); text(ctx, t.scan, 0, 0, { size: s, weight: 600, family: F.script, color: th.ink }); ctx.restore();
  arrow(ctx, [x + 80, qy + 88], [x + 76, qy + 142], [x + 4, qy + 160], [M + 446 + 24, qy + 128], th.ink);
}

// ---------- model « carte »: the card's own colour, the card itself on the poster ----------
function carte(S: Scene) {
  const { ctx, d, th, t } = S, W = AFFICHE_W, H = AFFICHE_H;
  ctx.fillStyle = th.bg; ctx.fillRect(0, 0, W, H);
  for (const [cx, cy, r, a] of [[W * 0.9, 60, 760, 0.2], [W * 0.2, 780, 620, 0.12]] as const) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, rgba(th.hi, a)); g.addColorStop(1, rgba(th.hi, 0)); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  // header
  const nameOpts = { size: 36, weight: 700, ls: -0.6 }, name = fitClip(ctx, d.merchantName, 700, nameOpts, 26), nw = measure(ctx, name.str, { ...nameOpts, size: name.size }), hx = (W - (64 + 18 + nw)) / 2;
  brandTile(ctx, S, hx, 50, 64, th.hi, th.onHi);
  text(ctx, name.str, hx + 82, 95, { ...nameOpts, size: name.size, color: th.onBg });
  // headline
  const ho = { size: 98, weight: 800, ls: -3 }, hs = Math.min(fit(ctx, t.h2[0], W - 2 * M, ho, 56), fit(ctx, t.h2[1], W - 2 * M, ho, 56)), l2 = 218 + hs * 1.08;
  text(ctx, t.h2[0], W / 2, 218, { ...ho, size: hs, color: th.onBg, align: "center" });
  text(ctx, t.h2[1], W / 2, l2, { ...ho, size: hs, color: th.hi, align: "center" });
  if (d.arabic) text(ctx, AFFICHE_ARABIC.scan, W / 2, l2 + 60, { size: 31, weight: 500, family: F.ar, rtl: true, align: "center", color: th.onBg, alpha: 0.82 });
  // the card, tilted, and the QR code beside it (the tile only covers the card's empty margin)
  const top = l2 + (d.arabic ? 146 : 118), cw = 468, qs = 404, qx = W - M - qs + 4, qy = top + 26, ch = cardHeight(S, cw);
  ctx.save(); ctx.translate(M + cw / 2 - 14, qy + qs / 2 + 4); ctx.rotate(-0.085);
  drawCard(S, -cw / 2, -ch / 2, cw, { ring: rgba(th.onBg, 0.16), shadow: "rgba(0,0,0,0.45)" });
  ctx.restore();
  qrTile(ctx, S.qr, qx, qy, qs, { r: 44, shadow: "rgba(0,0,0,0.5)", color: th.qr });
  const ss = fit(ctx, t.scan, 300, { size: 56, weight: 600, family: F.script }, 36), sw = measure(ctx, t.scan, { size: ss, weight: 600, family: F.script }) + 56;
  ctx.save(); ctx.translate(qx + qs - sw / 2 + 2, qy - 34); ctx.rotate(0.05);
  shadow(ctx, "rgba(0,0,0,0.3)", 18, 8); rr(ctx, -sw / 2, -42, sw, 74, 37); ctx.fillStyle = th.hi; ctx.fill(); ctx.shadowColor = "transparent";
  text(ctx, t.scan, 0, 12, { size: ss, weight: 600, family: F.script, color: th.onHi, align: "center" });
  ctx.restore();
  // the gift
  const line = S.count && d.offer.title ? `${num(S, S.count)} ${S.unit} = ${S.gift}` : S.gift, ry = top + 488 + (d.arabic ? 0 : 12);
  const lo = { size: 42, weight: 800, ls: -0.8 }, gift = fitClip(ctx, line, W - 2 * M - 150, lo, 24), pw = measure(ctx, gift.str, { ...lo, size: gift.size }) + 138;
  rr(ctx, (W - pw) / 2, ry, pw, 92, 46); ctx.fillStyle = th.hi; ctx.fill();
  icon(ctx, ICON.gift, (W - pw) / 2 + 58, ry + 46, 44, th.onHi, 2.2);
  text(ctx, gift.str, (W - pw) / 2 + 100, ry + 48, { ...lo, size: gift.size, color: th.onHi, base: "middle" });
  // three steps in a row
  const sy = ry + 92 + (d.arabic ? 70 : 84), col = (W - 2 * M) / 3, icons = [ICON.scan, ICON.wallet, d.type === "stamps" ? stampMarkup(d.stampIcon) : ICON.gift];
  t.short[d.type].forEach((s, i) => {
    const cx = M + col * i + col / 2;
    ctx.beginPath(); ctx.arc(cx, sy, 42, 0, TAU); ctx.strokeStyle = rgba(th.onBg, 0.28); ctx.lineWidth = 2; ctx.stroke();
    icon(ctx, icons[i] ?? ICON.gift, cx, sy, 42, th.hi, 2);
    text(ctx, s, cx, sy + 82, { size: fit(ctx, s, col - 16, { size: 28, weight: 600 }, 18), weight: 600, color: th.onBg, align: "center" });
    if (i < 2) { ctx.save(); ctx.strokeStyle = rgba(th.onBg, 0.3); ctx.lineWidth = 3; ctx.setLineDash([0.1, 12]); ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(cx + 62, sy); ctx.lineTo(cx + col - 58, sy); ctx.stroke(); ctx.restore(); }
  });
  // white foot: wallets on the left, signature on the right
  const fh = 166;
  rr(ctx, 0, H - fh, W, fh + 60, 44); ctx.fillStyle = WHITE; ctx.fill();
  if (contrast(th.bg, WHITE) < 1.12) { ctx.strokeStyle = LINE; ctx.lineWidth = 2; ctx.stroke(); } // a white page: the foot needs an edge
  const bw = badges(ctx, S.A, M + 250, H - fh + 30, 66);
  text(ctx, t.noApp, M + 250, H - 32, { size: 22, weight: 500, color: GRAY, align: "center" });
  ctx.fillStyle = LINE; ctx.fillRect(M + 250 + bw / 2 + 40, H - fh + 34, 2, fh - 68);
  const rx = (M + 250 + bw / 2 + 42 + W - M) / 2, b = d.brand, mw = b.partner ? 0 : 44, bo = { size: 30, weight: 700, ls: b.partner ? 0 : 8 };
  const brand = fitClip(ctx, b.partner ? b.name : "VAYRO", W - M - (M + 250 + bw / 2 + 42) - 40 - (mw ? mw + 14 : 0), bo, 18), bwid = measure(ctx, brand.str, { ...bo, size: brand.size });
  text(ctx, t.by, rx, H - fh + 62, { size: 20, weight: 500, color: GRAY, align: "center" });
  if (mw) vayroMark(ctx, rx - (mw + 14 + bwid) / 2, H - fh + 78, mw);
  text(ctx, brand.str, rx - (mw ? mw + 14 + bwid : bwid) / 2 + (mw ? mw + 14 : 0), H - fh + 111, { ...bo, size: brand.size, color: NAVY });
}

// ---------- model « promo »: the offer in very large type, a ticket edge, the QR code below ----------
function promo(S: Scene) {
  const { ctx, d, th, t } = S, W = AFFICHE_W, H = AFFICHE_H, TOP = 604;
  ctx.fillStyle = WHITE; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = th.ink; ctx.fillRect(0, 0, W, TOP);
  const g = ctx.createRadialGradient(W * 0.92, 40, 0, W * 0.92, 40, 700); g.addColorStop(0, rgba(th.brandOnInk, 0.2)); g.addColorStop(1, rgba(th.brandOnInk, 0)); ctx.fillStyle = g; ctx.fillRect(0, 0, W, TOP);
  // header
  const big = S.count ? num(S, S.count) : "", kicker = t.kicker.toUpperCase(), kw = big ? measure(ctx, kicker, { size: 21, weight: 700, ls: 3.2 }) : 0;
  brandTile(ctx, S, M, 54, 66, th.brandOnInk, th.onBrandOnInk);
  const nameOpts = { size: 34, weight: 700, ls: -0.5 }, name = fitClip(ctx, d.merchantName, W - 2 * M - 84 - (kw ? kw + 30 : 0), nameOpts, 24);
  text(ctx, name.str, M + 84, 99, { ...nameOpts, size: name.size, color: WHITE });
  if (big) text(ctx, kicker, W - M, 96, { size: 21, weight: 700, color: th.brandOnInk, align: "right", ls: 3.2 });
  // the number, the unit, the gift
  const path = d.type !== "points" && !!S.count, dy = path ? 0 : big ? 30 : 58; // without the path of stamps, the block sits lower
  const bo = { size: 352, weight: 400, family: F.display }, bs = big ? fit(ctx, big, 470, bo, 150) : 0, bw = big ? measure(ctx, big, { ...bo, size: bs }) : 0;
  if (big) text(ctx, big, M - 8, 452 + dy, { ...bo, size: bs, color: th.brandOnInk });
  const tx = big ? M + bw + 26 : M, tw = W - M - tx, unit = (big ? S.unit : t.kicker).toUpperCase(), uo = { size: big ? 168 : 150, weight: 400, family: F.display, ls: 1 };
  text(ctx, unit, tx, (big ? 312 : 300) + dy, { ...uo, size: fit(ctx, unit, tw, uo, 40), color: WHITE });
  const po = { size: 50, weight: 800, ls: -1 }, gift = fitClip(ctx, S.gift, tw - 120, po, 24), rw = measure(ctx, gift.str, { ...po, size: gift.size }) + 116;
  ctx.save(); ctx.translate(tx + rw / 2, 398 + dy); ctx.rotate(-0.045);
  shadow(ctx, "rgba(0,0,0,0.35)", 24, 10); rr(ctx, -rw / 2, -48, rw, 96, 48); ctx.fillStyle = th.brandOnInk; ctx.fill(); ctx.shadowColor = "transparent";
  icon(ctx, ICON.gift, -rw / 2 + 52, 0, 42, th.onBrandOnInk, 2.3);
  text(ctx, gift.str, -rw / 2 + 90, 3, { ...po, size: gift.size, color: th.onBrandOnInk, base: "middle" });
  ctx.restore();
  // the path of stamps that leads to the gift (two rows above twelve)
  if (path && S.count) {
    const n = Math.max(1, Math.min(S.count, 20)), per = n > 12 ? Math.ceil(n / 2) : n, rows = n > 12 ? 2 : 1, gap = per > 10 ? 12 : 18;
    const dia = Math.min(rows > 1 ? 46 : 68, (W - 2 * M - (per - 1) * gap) / per), mark = d.type === "stamps" ? stampMarkup(d.stampIcon) : STAMP_ICON_SVG.check ?? ICON.gift;
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / per), inRow = row === rows - 1 ? n - per * (rows - 1) : per, x0 = (W - (inRow * dia + (inRow - 1) * gap)) / 2;
      const cx = x0 + (i % per) * (dia + gap) + dia / 2, cy = (rows > 1 ? 504 : 528) + row * (dia + 8), last = i === n - 1;
      ctx.beginPath(); ctx.arc(cx, cy, dia / 2 - 1.5, 0, TAU);
      if (last) { ctx.fillStyle = th.brandOnInk; ctx.fill(); icon(ctx, ICON.gift, cx, cy, dia * 0.5, th.onBrandOnInk, 2.2); }
      else { ctx.strokeStyle = "rgba(255,255,255,0.32)"; ctx.lineWidth = 2.5; ctx.stroke(); icon(ctx, mark, cx, cy, dia * 0.46, "rgba(255,255,255,0.6)", 2); }
    }
  }
  // ticket edge
  ctx.fillStyle = WHITE; for (let x = 20; x < W; x += 40) { ctx.beginPath(); ctx.arc(x, TOP, 11, 0, TAU); ctx.fill(); }
  // QR code and steps
  const qy = TOP + 66, qs = 446;
  qrTile(ctx, S.qr, M, qy, qs, { stroke: th.ink, lw: 7, r: 46, color: th.qr });
  scanNote(S, 596, qy + 62, 76, qy - 2);
  stepsColumn(S, 566, qy + 182, W - M - 566, 92);
  if (d.arabic) text(ctx, AFFICHE_ARABIC.scan, M + qs / 2, qy + qs + 48, { size: 29, weight: 600, family: F.ar, rtl: true, align: "center", color: th.ink });
  // wallets and signature
  const by = qy + qs + (d.arabic ? 78 : 58);
  badges(ctx, S.A, W / 2, by, 66);
  text(ctx, t.noApp, W / 2, by + 100, { size: 23, weight: 500, color: GRAY, align: "center" });
  ctx.fillStyle = LINE; ctx.fillRect(M, H - 76, W - 2 * M, 2);
  poweredBy(ctx, S, W / 2, H - 36, 19);
}

const MODELS: Record<AfficheModel, (S: Scene) => void> = { clair, carte, promo };

/** Every text the poster prints, so the page can load the right font files (accents, Arabic business names…) before drawing. */
export function afficheTexts(d: AfficheData) {
  const t = AFFICHE_COPY[d.lang];
  return [d.merchantName, d.cardName, d.offer.title ?? t.giftGeneric, d.brand.name, t.kicker, ...t.h1, ...t.h2, t.scan, t.gift, t.noApp, t.by, t.member, t.reward, t.yourName, t.pointsAvailable, ...t.steps[d.type].flat(), ...t.short[d.type], "0123456789 =…•/"].join(" ");
}

/** Draws the poster on `canvas` at `width` pixels wide (the height follows the A ratio). Fonts and images must be loaded first. */
export function renderAffiche(canvas: HTMLCanvasElement, d: AfficheData, assets: AfficheAssets, model: AfficheModel, width: number = AFFICHE_IMAGE_WIDTH) {
  canvas.width = Math.round(width); canvas.height = Math.round((width * AFFICHE_H) / AFFICHE_W);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas 2d context unavailable");
  ctx.setTransform(canvas.width / AFFICHE_W, 0, 0, canvas.height / AFFICHE_H, 0, 0);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  const t = AFFICHE_COPY[d.lang], count = d.offer.count;
  MODELS[model]({ ctx, d, A: assets, th: afficheTheme(d.colors), t, qr: afficheQr(d.url), count, unit: t.unit[d.type](count ?? 2), gift: d.offer.title ?? t.giftGeneric });
}
