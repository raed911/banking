import "server-only";
import { loadCredentials } from "@/lib/integrations";

/** Resend (https://resend.com) — transactional & campaign email. The API key lives encrypted in `integrations` (platform level). */
export type ResendCreds = { apiKey: string; fromEmail: string; fromName: string };
export type OutgoingEmail = { from: string; to: string[]; subject: string; html: string; text: string; reply_to?: string; headers?: Record<string, string> };

export async function resendCreds(requireVerified = true): Promise<ResendCreds | null> {
  const c = await loadCredentials("resend", null);
  if (!c || (requireVerified && c.status !== "verified")) return null;
  return { apiKey: c.secrets.apiKey!, fromEmail: c.config.fromEmail!, fromName: c.config.fromName || "VAYRO" };
}

/** Test / reserved addresses never receive real email (bounces would hurt the sending domain's reputation). */
export function isTestAddress(email: string) {
  const domain = email.split("@")[1]?.toLowerCase() ?? "";
  return /(^|\.)(example\.(com|org|net)|test|invalid|localhost|test\.vayro(\.app)?)$/.test(domain);
}

/** "Name <address>" with the display name made safe for an email header. */
export const fromHeader = (name: string, email: string) => `${name.replace(/["<>\r\n]/g, "").slice(0, 70) || "VAYRO"} <${email}>`;

async function call<T>(apiKey: string, path: string, body: unknown, idempotencyKey?: string): Promise<{ status: number; data: T }> {
  const res = await fetch(`https://api.resend.com${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey.slice(0, 256) } : {}) },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, data: (text ? JSON.parse(text) : {}) as T };
}

/** Up to 100 emails in one request. Returns Resend ids in the same order. */
export async function sendBatch(creds: ResendCreds, emails: OutgoingEmail[], idempotencyKey?: string) {
  const r = await call<{ data?: { id: string }[]; message?: string; name?: string }>(creds.apiKey, "/emails/batch", emails, idempotencyKey);
  if (r.status >= 300) throw new Error(`resend_${r.status}: ${r.data.name ?? ""} ${r.data.message ?? ""}`.trim().slice(0, 250));
  return (r.data.data ?? []).map((d) => d.id);
}

export async function sendOne(creds: ResendCreds, email: OutgoingEmail) {
  const r = await call<{ id?: string; message?: string; name?: string }>(creds.apiKey, "/emails", email);
  if (r.status >= 300) return { ok: false as const, error: `${r.data.name ?? `http_${r.status}`}${r.data.message ? `: ${r.data.message}` : ""}`.slice(0, 250) };
  return { ok: true as const, id: r.data.id };
}
