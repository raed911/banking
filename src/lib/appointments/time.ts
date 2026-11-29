/** Time helpers for merchant-local appointment times (no external TZ library). */

/** Offset (ms) of `tz` at the instant `utc` (positive east of UTC). */
function tzOffset(utc: number, tz: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(new Date(utc)).filter((p) => p.type !== "literal").map((p) => [p.type, Number(p.value)]));
  return Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!, parts.second!) - utc;
}

/** "2026-12-01" + "10:30" in `tz` → Date (UTC instant). */
export function localToUtc(day: string, time: string, tz: string) {
  const [y, mo, d] = day.split("-").map(Number) as [number, number, number];
  const [h, mi] = time.split(":").map(Number) as [number, number];
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let utc = guess - tzOffset(guess, tz);
  utc = guess - tzOffset(utc, tz); // second pass handles DST edges
  return new Date(utc);
}

/** Local calendar day "YYYY-MM-DD" of an instant in `tz`. */
export function localDay(date: Date, tz: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

/** Local "HH:MM" of an instant in `tz`. */
export function localTime(date: Date, tz: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
}

export function addDays(day: string, n: number) {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export const HHMM = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/;
export const DAY = /^\d{4}-\d{2}-\d{2}$/;

export type Hours = Record<string, [string, string][]>;

/** Validates opening hours: keys 0-6, up to 3 ranges per day, HH:MM, start < end, ranges not overlapping. */
export function validHours(h: unknown): h is Hours {
  if (!h || typeof h !== "object") return false;
  const min = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  for (let i = 0; i < 7; i++) {
    const day = (h as Record<string, unknown>)[String(i)];
    if (!Array.isArray(day) || day.length > 3) return false;
    let last = -1;
    for (const r of day) {
      if (!Array.isArray(r) || r.length !== 2 || !HHMM.test(r[0]) || !HHMM.test(r[1]) || r[0] === "24:00") return false;
      const a = min(r[0]), b = min(r[1]);
      if (a >= b || a < last) return false;
      last = b;
    }
  }
  return Object.keys(h).every((k) => /^[0-6]$/.test(k));
}
