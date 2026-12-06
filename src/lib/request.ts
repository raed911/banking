import "server-only";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";

export async function clientIp() {
  const h = await headers();
  // On Vercel, x-vercel-forwarded-for / x-real-ip are set by the edge and cannot be spoofed by the client.
  return h.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || h.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

/** Fixed-window rate limit backed by Postgres. Fails open if the limiter itself is unavailable. */
export async function rateLimit(key: string, max: number, windowSeconds: number) {
  try {
    const { data } = await createAdminClient().rpc("check_rate_limit", { p_key: key, p_max: max, p_window_seconds: windowSeconds });
    return data !== false;
  } catch {
    return true;
  }
}

/** Origin the visitor is on (https://host), from the proxy headers. */
export async function appOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host")?.split(",")[0]?.trim() ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
