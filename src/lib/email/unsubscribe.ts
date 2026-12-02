import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { serverEnv } from "@/lib/env.server";

/** Unsubscribe link token: customer id + HMAC (no table needed, cannot be guessed or altered). */
const sig = (customerId: string) => createHmac("sha256", serverEnv().QR_SIGNING_SECRET).update(`unsub:${customerId}`).digest("base64url").slice(0, 22);
export const unsubscribeToken = (customerId: string) => `${customerId}.${sig(customerId)}`;
export function readUnsubscribeToken(token: string): string | null {
  const m = /^([0-9a-f-]{36})\.([A-Za-z0-9_-]{22})$/.exec(token);
  if (!m) return null;
  const a = Buffer.from(m[2]!), b = Buffer.from(sig(m[1]!));
  return a.length === b.length && timingSafeEqual(a, b) ? m[1]! : null;
}
