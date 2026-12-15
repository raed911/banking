/**
 * Cartes cadeaux — pure helpers shared by the dashboard, the public page, the scanner, the e-mail and the Wallet pass.
 * A gift card's serial is "G" + 11 characters of the unambiguous alphabet (no 0/O/1/I): 12 characters,
 * so a typed gift code is never confused with a loyalty card code (10 characters).
 */
export type GiftStatus = "sent" | "claimed" | "used" | "expired" | "cancelled";
export const GIFT_SERIAL = /^G[ABCDEFGHJKLMNPQRSTUVWXYZ2-9]{11}$/;
export const GIFT_QR_PREFIX = "VYG.";

/** A scanned QR ("VYG.<serial>") or a typed code ("gabc defg hjkl", "GABC-DEFG-HJKL") → the serial, or null. */
export function parseGiftCode(input: string): string | null {
  const s = input.trim();
  const raw = s.toUpperCase().startsWith(GIFT_QR_PREFIX) ? s.slice(GIFT_QR_PREFIX.length) : s;
  const v = raw.replace(/[\s-]/g, "").toUpperCase();
  return GIFT_SERIAL.test(v) ? v : null;
}

/** "GABCDEFGHJKL" → "GABC DEFG HJKL" (easier to read out or type). */
export const formatGiftSerial = (serial: string) => serial.replace(/(.{4})(?=.)/g, "$1 ");

/** 90000 millimes → "90 TND", 12500 → "12,500 TND" (French decimal comma), null → null. */
export function formatGiftAmount(millimes: number | string | null | undefined, locale = "fr") {
  if (millimes == null || millimes === "") return null;
  const v = Number(millimes) / 1000;
  if (!Number.isFinite(v) || v <= 0) return null;
  const s = Number.isInteger(v) ? String(v) : v.toFixed(3).replace(/0+$/, "");
  return `${locale === "en" ? s : s.replace(".", ",")} TND`;
}

/** "90", "90,5", "12.250" (TND) → millimes; empty → null; anything else → NaN. */
export function parseAmountToMillimes(input: string | null | undefined): number | null {
  const s = (input ?? "").trim().replace(/\s/g, "").replace(",", ".");
  if (!s) return null;
  if (!/^\d{1,6}(\.\d{1,3})?$/.test(s)) return Number.NaN;
  const m = Math.round(Number(s) * 1000);
  return m > 0 ? m : Number.NaN;
}

/** Only the end of the phone the card was activated with: "+21624000111" → "+216 •• ••• •11". */
export function maskPhone(phone: string | null | undefined) {
  if (!phone) return "";
  const end = phone.slice(-2);
  if (/^\+216\d{8}$/.test(phone)) return `+216 •• ••• •${end}`;
  return `${phone.slice(0, Math.min(4, phone.length - 2))} ••• ${end}`;
}

/** A card past its date is expired even before the hourly job marks it. */
export function giftEffectiveStatus(g: { status: GiftStatus | string; expires_at: string | null }, now = Date.now()): GiftStatus {
  const s = g.status as GiftStatus;
  if ((s === "sent" || s === "claimed") && g.expires_at && Date.parse(g.expires_at) <= now) return "expired";
  return s;
}

/** Validity choices offered when creating a card (months). */
export const GIFT_VALIDITY_MONTHS = [1, 3, 6, 12] as const;
export function giftExpiry(months: number, from = new Date()) {
  const d = new Date(from);
  d.setUTCMonth(d.getUTCMonth() + months);
  d.setUTCHours(22, 59, 0, 0); // 23:59 in Tunisia (UTC+1), so the date never shifts to the next day
  return d;
}

/** First name only (what the pass and the scanner show). */
export const firstName = (full: string | null | undefined) => (full ?? "").trim().split(/\s+/)[0] ?? "";
