/** Pure helpers of VAYRO's own Instagram webhook and of the connection diagnosis (no network, no database). */

/** The «Vayro studio» Meta app. */
export const VAYRO_IG_APP_ID = "1143984845149867";
export const IG_WEBHOOK_PATH = "/api/ig-sales/webhook";
/** A webhook-triggered read is started at most once per this period; later events of the burst wait for it. */
export const WEBHOOK_POLL_GAP_MS = 8_000;

type Entry = { id?: string; messaging?: unknown[]; standby?: unknown[]; changes?: { field?: string }[] };

/** How many messaging events a webhook body carries for our Instagram account (0 = nothing to read). */
export function igWebhookEvents(body: unknown, igUserId: string): { object: string; events: number; foreign: number } {
  const b = body as { object?: unknown; entry?: Entry[] } | null;
  const object = typeof b?.object === "string" ? b.object.slice(0, 30) : "?";
  let events = 0, foreign = 0;
  if (object !== "instagram" && object !== "page") return { object, events, foreign };
  for (const e of Array.isArray(b?.entry) ? b.entry : []) {
    const n = (Array.isArray(e?.messaging) ? e.messaging.length : 0) + (Array.isArray(e?.standby) ? e.standby.length : 0)
      + (Array.isArray(e?.changes) ? e.changes.filter((c) => c?.field === "messages").length : 0);
    // an entry of the linked Facebook Page (object "page") also means "something moved": the read sorts it out
    if (object === "instagram" && String(e?.id ?? "") !== igUserId) foreign += n; else events += n;
  }
  return { object, events, foreign };
}

const SECRET_KEYS = /^(access_token|token|app_secret|appsecret|client_secret|input_token|appsecret_proof)$/i;

/** A Graph answer safe to show: token-like fields dropped, and any known secret value blanked wherever it appears. */
/** Blanks every known secret value in a text, without shortening it (whole reports). */
export function redact(text: string, secrets: (string | null | undefined)[] = []): string {
  return secrets.filter((s): s is string => !!s && s.length >= 6).reduce((acc, k) => acc.split(k).join("[hidden]"), text);
}

export function scrub(value: unknown, secrets: (string | null | undefined)[] = []): unknown {
  const clean = (s: string) => redact(s, secrets);
  const walk = (v: unknown, depth: number): unknown => {
    if (depth > 8) return "[…]";
    if (typeof v === "string") return clean(v).slice(0, 600);
    if (Array.isArray(v)) return v.slice(0, 40).map((x) => walk(x, depth + 1));
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).filter(([k]) => !SECRET_KEYS.test(k)).map(([k, x]) => [k, walk(x, depth + 1)]));
    return v;
  };
  return walk(value, 0);
}

export type ReportStep = { step: string; ok: boolean; answer: unknown };

/** The steps as one block of plain text the admin can copy. */
export function formatReport(title: string, steps: ReportStep[], at = new Date()): string {
  return [`${title} · ${at.toISOString()}`, ...steps.map((s) => `\n[${s.ok ? "OK" : "FAILED"}] ${s.step}\n${typeof s.answer === "string" ? s.answer : JSON.stringify(s.answer, null, 2)}`)].join("\n");
}

type Page = { id?: string; name?: string; instagram_business_account?: { id?: string } | null; connected_instagram_account?: { id?: string } | null };

/** The Facebook Page our Instagram account is linked to, among the pages the token manages. */
export function linkedPage<T extends Page>(pages: T[], igUserId: string): T | null {
  return pages.find((p) => p?.instagram_business_account?.id === igUserId || p?.connected_instagram_account?.id === igUserId) ?? null;
}
