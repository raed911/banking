/** Extracts coordinates from a Google Maps URL (full links; short links are resolved server-side first). */
export function coordsFromMapsUrl(url: string): { lat: number; lng: number } | null {
  let u = url;
  // a malformed %-sequence must not throw: the raw text is searched instead
  try { u = decodeURIComponent(url); } catch { /* keep the raw text */ }
  const pats = [
    /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/, // place pin (most precise)
    /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/, // map center
    /[?&](?:q|query|ll|center|destination)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/,
    /\/place\/(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/,
    /^(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)$/, // plain "lat, lng"
  ];
  for (const p of pats) {
    const m = p.exec(u.trim());
    if (m) {
      const lat = Number(m[1]), lng = Number(m[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0)) return { lat, lng };
    }
  }
  return null;
}

/** Coordinates in a Google Maps page itself (when its address has none): the place link or the map preview's centre. */
export function coordsFromMapsPage(html: string): { lat: number; lng: number } | null {
  const link = html.match(/https:\/\/www\.google\.[a-z.]+\/maps\/[^"'\s<>]+/)?.[0];
  const fromLink = link ? coordsFromMapsUrl(link) : null;
  if (fromLink) return fromLink;
  const centre = html.match(/[?&;]center=(-?\d{1,2}\.\d+)(?:%2C|,)\s*(-?\d{1,3}\.\d+)/i);
  return centre ? coordsFromMapsUrl(`${centre[1]},${centre[2]}`) : null;
}

export const SHORT_MAPS_HOSTS = ["maps.app.goo.gl", "goo.gl", "g.co"];
export const GOOGLE_MAPS_HOSTS = /^(www\.)?(google\.[a-z.]+|maps\.google\.[a-z.]+)$/;

/**
 * Resolves a Google Maps share link (short or full, or plain "lat, lng") to coordinates, following redirects by hand.
 * Only https Google hosts are fetched (no SSRF), within `budgetMs` in all. `url` is the last Google Maps address
 * reached (the full link). An address outside Google (a consent page) is read, never fetched: it often carries the
 * full Maps link in its parameters.
 */
export async function resolveMapsUrl(input: string, fetcher: typeof fetch = fetch, budgetMs = 12_000): Promise<{ coords: { lat: number; lng: number } | null; url: string | null } | null> {
  const text = input.trim().slice(0, 2000);
  const direct = coordsFromMapsUrl(text);
  let url: URL;
  try { url = new URL(text.match(/https?:\/\/\S+/)?.[0] ?? text); } catch { return direct ? { coords: direct, url: null } : null; }
  const allowed = (u: URL) => u.protocol === "https:" && (SHORT_MAPS_HOSTS.includes(u.hostname) || GOOGLE_MAPS_HOSTS.test(u.hostname));
  if (url.protocol === "http:" && (SHORT_MAPS_HOSTS.includes(url.hostname) || GOOGLE_MAPS_HOSTS.test(url.hostname))) url.protocol = "https:";
  if (!allowed(url)) return direct ? { coords: direct, url: null } : null;
  if (direct) return { coords: direct, url: url.toString() };
  const end = Date.now() + budgetMs;
  for (let hop = 0; hop < 5; hop++) {
    const left = end - Date.now();
    if (left < 500) break;
    const res = await fetcher(url, { redirect: "manual", headers: { "User-Agent": "Mozilla/5.0 (VAYRO location setup)" }, signal: AbortSignal.timeout(Math.min(8000, left)) }).catch(() => null);
    if (!res) break;
    const loc = res.headers.get("location");
    if (!loc) {
      const body = (await res.text().catch(() => "")).slice(0, 400_000);
      return { coords: coordsFromMapsPage(body) ?? coordsFromMapsUrl(url.toString()), url: url.toString() };
    }
    let next: URL;
    try { next = new URL(loc, url); } catch { return { coords: null, url: url.toString() }; }
    const found = coordsFromMapsUrl(next.toString());
    if (!allowed(next)) return { coords: found, url: url.toString() };
    url = next;
    if (found) return { coords: found, url: url.toString() };
  }
  return { coords: null, url: url.toString() };
}
