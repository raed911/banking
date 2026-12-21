// Server-only client for the Lightspark Grid API (sandbox).
// The key comes from GRID_CLIENT_ID / GRID_CLIENT_SECRET and never reaches the browser.
const BASE = process.env.GRID_BASE_URL ?? "https://api.lightspark.com/grid/2025-10-13";

export const gridConfigured = () => Boolean(process.env.GRID_CLIENT_ID && process.env.GRID_CLIENT_SECRET);

export class GridError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export async function grid<T = unknown>(path: string, init: { method?: string; body?: unknown; query?: Record<string, string>; idem?: boolean } = {}): Promise<T> {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(init.query ?? {})) url.searchParams.set(k, v);
  const auth = Buffer.from(`${process.env.GRID_CLIENT_ID}:${process.env.GRID_CLIENT_SECRET}`).toString("base64");
  const headers: Record<string, string> = { Authorization: `Basic ${auth}`, Accept: "application/json" };
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  if (init.idem) headers["Idempotency-Key"] = crypto.randomUUID();
  const res = await fetch(url, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) throw new GridError(res.status, data.code ?? "ERROR", data.reason ?? data.message ?? `Grid error ${res.status}`);
  return data as T;
}

type Money = { amount: number; currency: { code: string; decimals: number } };

export type GridCustomer = { id: string; fullName: string; email?: string; kycStatus: string; nationality?: string };
export type GridAccount = { id: string; type: string; balance: Money; status: string };
export type GridCard = { id: string; brand: string; form: string; last4: string; expMonth: number; expYear: number; status: string; currency: string; fundingSource: string; cardCapabilities?: { supportsDigitalWalletTokenization?: boolean } };
export type GridTx = { id: string; status: string; direction?: string; description?: string; authorizedAmount?: Money; settledAmount?: Money; amount?: Money; createdAt: string; merchant?: { descriptor?: string } };

export async function usdAccount(customerId: string) {
  const r = await grid<{ data: GridAccount[] }>("/customers/internal-accounts", { query: { customerId } });
  return r.data.find((a) => a.type === "INTERNAL_FIAT" && a.balance.currency.code === "USD");
}
