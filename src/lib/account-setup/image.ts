// «جهّز الحساب» — the images of a card, derived from the merchant's logo with sharp (the library that already
// draws the Apple Wallet strips): a clean square logo, a stamp made from the logo and, for points cards, a banner.
import sharp from "sharp";
import { contrastRatio } from "@/features/programs/schemas";
import { glowColor } from "@/lib/wallet/glow";
import { LOW_RES_PX } from "./core";

export type LogoFacts = {
  /** size of the logo after trimming its empty border */
  width: number; height: number;
  low_res: boolean;
  /** the file has real transparency */
  has_alpha: boolean;
  /** opaque logos: the flat colour behind the mark, when there is one */
  background: string | null;
  /** the mark's average colour */
  ink: string | null;
};

const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
const rgb = (h: string) => ({ r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16) });
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

/** Reads the facts of a trimmed logo from a 64 px thumbnail (cheap, and good enough for colours). */
async function facts(trimmed: Buffer): Promise<LogoFacts> {
  const meta = await sharp(trimmed).metadata();
  const { data, info } = await sharp(trimmed).ensureAlpha().resize(64, 64, { fit: "fill" }).raw().toBuffer({ resolveWithObject: true });
  const px = (x: number, y: number) => { const i = (y * info.width + x) * 4; return [data[i]!, data[i + 1]!, data[i + 2]!] as const; };
  let transparent = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i]! < 128) transparent++;
  const has_alpha = transparent > 64 * 64 * 0.02;
  let background: string | null = null;
  if (!has_alpha) {
    const corners = [px(1, 1), px(62, 1), px(1, 62), px(62, 62)];
    const spread = Math.max(...[0, 1, 2].map((c) => Math.max(...corners.map((k) => k[c]!)) - Math.min(...corners.map((k) => k[c]!))));
    if (spread <= 28) background = hex(...([0, 1, 2].map((c) => corners.reduce((a, k) => a + k[c]!, 0) / 4) as [number, number, number]));
  }
  const bg = background ? rgb(background) : null;
  let n = 0, r = 0, g = 0, b = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 128) continue;
    if (bg && Math.abs(data[i]! - bg.r) + Math.abs(data[i + 1]! - bg.g) + Math.abs(data[i + 2]! - bg.b) < 90) continue;
    n++; r += data[i]!; g += data[i + 1]!; b += data[i + 2]!;
  }
  const w = meta.width ?? 0, h = meta.height ?? 0;
  return { width: w, height: h, low_res: Math.min(w, h) < LOW_RES_PX, has_alpha, background, ink: n ? hex(r / n, g / n, b / n) : null };
}

/**
 * An uploaded logo → the trimmed mark (PNG, ≤ 1024 px), a square 512 px logo for the card header, and its facts.
 * Throws when the file is not an image sharp can read.
 */
export async function prepareLogo(file: Buffer) {
  const png = await sharp(file, { limitInputPixels: 40_000_000 }).rotate().png().toBuffer();
  const fit = (b: Buffer) => sharp(b).resize(1024, 1024, { fit: "inside", withoutEnlargement: true }).png().toBuffer();
  // trim the empty border (same colour as the corner pixel); a logo that fills its frame is kept as is
  const trimmed = await sharp(png).trim({ threshold: 12 }).png().toBuffer().then(fit).catch(() => fit(png));
  const f = await facts(trimmed);
  const pad = f.background ? { ...rgb(f.background), alpha: 1 } : CLEAR;
  const inner = await sharp(trimmed).resize(432, 432, { fit: "inside" }).png().toBuffer();
  const square = await sharp({ create: { width: 512, height: 512, channels: 4, background: pad } }).composite([{ input: inner, gravity: "centre" }]).png().toBuffer();
  return { trimmed, square, facts: f };
}

const disc = (size: number) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#fff"/></svg>`);

/**
 * The stamp made from the logo (512 px, transparent outside the mark). A logo on a flat background becomes a round
 * badge; a transparent logo is used as is, unless it would vanish on the card colour: then it sits on a round plate.
 * The card dims the stamps not yet earned by itself.
 */
export async function buildStamp(trimmed: Buffer, f: LogoFacts, cardBackground: string): Promise<Buffer> {
  const S = 512;
  const badge = async (plate: string, scale: number) => {
    const inner = await sharp(trimmed).resize(Math.round(S * scale), Math.round(S * scale), { fit: "inside" }).png().toBuffer();
    const filled = await sharp({ create: { width: S, height: S, channels: 4, background: { ...rgb(plate), alpha: 1 } } }).composite([{ input: inner, gravity: "centre" }]).png().toBuffer();
    return sharp(filled).composite([{ input: disc(S), blend: "dest-in" }]).png().toBuffer();
  };
  if (!f.has_alpha) {
    if (f.background) return badge(f.background, 0.68);
    // a photo or a full-bleed logo: crop the middle into a round stamp
    const cover = await sharp(trimmed).resize(S, S, { fit: "cover" }).ensureAlpha().png().toBuffer();
    return sharp(cover).composite([{ input: disc(S), blend: "dest-in" }]).png().toBuffer();
  }
  if (f.ink && contrastRatio(f.ink, cardBackground) < 1.8) {
    return badge(contrastRatio(f.ink, "#FFFFFF") >= contrastRatio(f.ink, "#101828") ? "#FFFFFF" : "#101828", 0.64);
  }
  return sharp(trimmed).resize(S - 32, S - 32, { fit: "contain", background: CLEAR }).extend({ top: 16, bottom: 16, left: 16, right: 16, background: CLEAR }).png().toBuffer();
}

/** Points cards: a 1125×369 banner in the card colour with a soft light and the logo large on the right (the balance is written on the left). */
export async function buildHero(mark: Buffer, cardBackground: string): Promise<Buffer> {
  const W = 1125, H = 369;
  const bg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs><radialGradient id="g" cx="78%" cy="50%" r="55%"><stop offset="0" stop-color="${glowColor(cardBackground)}"/><stop offset="1" stop-color="${cardBackground}"/></radialGradient></defs><rect width="${W}" height="${H}" fill="url(#g)"/></svg>`);
  const logo = await sharp(mark).resize(460, 260, { fit: "inside" }).png().toBuffer();
  const m = await sharp(logo).metadata();
  return sharp(bg).composite([{ input: logo, left: W - 90 - (m.width ?? 260), top: Math.round((H - (m.height ?? 260)) / 2) }]).png().toBuffer();
}

/**
 * An image supplied by the designer as base64 → a checked PNG of the right shape, or null when it is not a usable image.
 * stamp: 512 px square, transparent padding · strip: 1125×369 · logo: 512 px square.
 */
export async function normalizeAsset(kind: "stamp" | "strip" | "logo", b64: string): Promise<Buffer | null> {
  try {
    const raw = Buffer.from(b64.replace(/^data:image\/[a-z+]+;base64,/i, "").replace(/\s+/g, ""), "base64");
    if (raw.length < 64 || raw.length > 2 * 1024 * 1024) return null;
    const meta = await sharp(raw, { limitInputPixels: 40_000_000 }).metadata();
    if (!meta.format || !["png", "jpeg", "webp"].includes(meta.format)) return null;
    const img = sharp(raw, { limitInputPixels: 40_000_000 }).rotate();
    if (kind === "strip") return await img.resize(1125, 369, { fit: "cover" }).png().toBuffer();
    return await img.resize(512, 512, { fit: "contain", background: CLEAR }).png().toBuffer();
  } catch { return null; }
}

/** The brand-assets bucket refuses files over 2 MB. */
const BUCKET_MAX = 1_900_000;

/** A picture received on Instagram → a PNG (with transparency) or JPEG small enough for the storage bucket, or null. */
export async function normalizeIncomingImage(raw: Buffer): Promise<{ data: Buffer; ext: "png" | "jpg"; contentType: string } | null> {
  try {
    const meta = await sharp(raw, { limitInputPixels: 40_000_000 }).metadata();
    if (!meta.format || !["png", "jpeg", "webp"].includes(meta.format)) return null;
    const img = () => sharp(raw, { limitInputPixels: 40_000_000 }).rotate().resize(1280, 1280, { fit: "inside", withoutEnlargement: true });
    if (meta.hasAlpha) {
      const png = await img().png({ compressionLevel: 9 }).toBuffer();
      if (png.length <= BUCKET_MAX) return { data: png, ext: "png", contentType: "image/png" };
      const small = await sharp(png).resize(800, 800, { fit: "inside" }).png({ compressionLevel: 9, palette: true }).toBuffer();
      return small.length <= BUCKET_MAX ? { data: small, ext: "png", contentType: "image/png" } : null;
    }
    const jpg = await img().jpeg({ quality: 88 }).toBuffer();
    return jpg.length <= BUCKET_MAX ? { data: jpg, ext: "jpg", contentType: "image/jpeg" } : null;
  } catch { return null; }
}

/** A small copy for the designer, who reads it as base64 with SQL: ≤ 512 px, PNG when transparent, else JPEG. */
export async function designerThumb(file: Buffer): Promise<string | null> {
  try {
    const meta = await sharp(file, { limitInputPixels: 40_000_000 }).metadata();
    const img = sharp(file, { limitInputPixels: 40_000_000 }).rotate().resize(512, 512, { fit: "inside", withoutEnlargement: true });
    return (meta.hasAlpha ? await img.png({ compressionLevel: 9 }).toBuffer() : await img.jpeg({ quality: 85 }).toBuffer()).toString("base64");
  } catch { return null; }
}
