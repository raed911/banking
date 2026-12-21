/**
 * Menu online (pickup and home delivery): pure rules shared by the dashboard, the driver page and the tests.
 * The database (supabase/migrations/*_menu_online.sql) is the source of truth: it computes every fee, status move and
 * money split itself; these mirrors only let the screens show the same numbers before asking it.
 * Money in millimes (1 TND = 1000).
 */

export const ONLINE_KINDS = ["pickup", "delivery"] as const;
export type OnlineKind = (typeof ONLINE_KINDS)[number];
export type OrderKind = "table" | OnlineKind;

export const ONLINE_STATUSES = ["new", "accepted", "preparing", "ready", "out_for_delivery", "picked_up", "delivered", "rejected", "cancelled", "failed"] as const;
export type OnlineStatus = (typeof ONLINE_STATUSES)[number];
export const ONLINE_OPEN: OnlineStatus[] = ["new", "accepted", "preparing", "ready", "out_for_delivery"];
export const ONLINE_CLOSED: OnlineStatus[] = ["picked_up", "delivered", "rejected", "cancelled", "failed"];

export const FAIL_REASONS = ["no_answer", "refused", "not_paid", "wrong_address", "other"] as const;
export type FailReason = (typeof FAIL_REASONS)[number];

/** Roads are not straight lines: the distance estimate is the straight line × this factor (no paid routing API). */
export const ROAD_FACTOR = 1.3;
/** VAYRO's commission on the FOOD amount of completed online orders (never on the delivery fee, never on table orders). */
export const COMMISSION_RATE = 0.1;

export type DeliveryFees = { baseFee: number; baseKm: number; perKm: number; maxKm: number };

export type LatLng = { lat: number; lng: number };

/** Straight-line distance in km (haversine), like private.menu_km. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371.0088, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** The road estimate, to 0.1 km. */
export const roadKm = (straightKm: number) => Math.round(straightKm * ROAD_FACTOR * 10) / 10;

/** Base fee for the first km, then per extra km, rounded to 100 millimes (e.g. 10 km with the defaults = 6.500 DT). */
export function deliveryFee(km: number, f: Pick<DeliveryFees, "baseFee" | "baseKm" | "perKm">): number {
  return Math.round((f.baseFee + f.perKm * Math.max(0, km - f.baseKm)) / 100) * 100;
}

/** What the customer pays for delivery to `to`, or why not (the radius is a straight-line circle around the restaurant). */
export function quote(store: LatLng, to: LatLng, f: DeliveryFees): { ok: true; km: number; fee: number } | { ok: false; error: "out_of_zone"; km: number } {
  const straight = haversineKm(store, to);
  const km = roadKm(straight);
  if (straight > f.maxKm) return { ok: false, error: "out_of_zone", km };
  return { ok: true, km, fee: deliveryFee(km, f) };
}

/** Mirror of private.menu_online_can_move: who can follow what. */
export function canOnlineMoveTo(kind: OnlineKind, from: OnlineStatus, to: OnlineStatus): boolean {
  if (from === to) return true;
  switch (from) {
    case "new": return to === "accepted" || to === "rejected";
    case "accepted":
    case "preparing":
      return (from === "accepted" && to === "preparing") || to === "ready" || to === "cancelled" || (kind === "delivery" && to === "out_for_delivery");
    case "ready": return to === "cancelled" || (kind === "pickup" && to === "picked_up") || (kind === "delivery" && to === "out_for_delivery");
    case "out_for_delivery": return kind === "delivery" && (to === "delivered" || to === "failed");
    default: return false;
  }
}

/** The main button of the restaurant's board for an online order (null: the driver or nobody moves it next). */
export function nextOnlineStatus(kind: OnlineKind, s: OnlineStatus): OnlineStatus | null {
  switch (s) {
    case "new": return "accepted";
    case "accepted": return "preparing";
    case "preparing": return "ready";
    case "ready": return kind === "pickup" ? "picked_up" : "out_for_delivery";
    case "out_for_delivery": return "delivered";
    default: return null;
  }
}

/** The steps the customer sees on the tracking page. */
export function trackingSteps(kind: OnlineKind): OnlineStatus[] {
  return kind === "pickup" ? ["new", "accepted", "preparing", "ready", "picked_up"] : ["new", "accepted", "preparing", "out_for_delivery", "delivered"];
}

export type Settlement = { commission: number; collected: number; failedLoss: number; vayroLoss: number; merchantLoss: number; driverRefund: number; driverFee: number; driverCompensation: number };

/** Half a delivery fee, rounded down to 0.010 DT: what the restaurant gives the driver when a delivery fails. */
export const halfFee = (fee: number) => Math.floor(Math.max(0, fee) / 20) * 10;

/** True once the restaurant has filled in its own delivery prices (there are no defaults). */
export function feesComplete(f: { baseFee: number | null | undefined; baseKm: number | null | undefined; perKm: number | null | undefined }) {
  return [f.baseFee, f.baseKm, f.perKm].every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0);
}

/**
 * The money of a closed online order (mirror of private.menu_online_apply). Completed: commission on the food only; a delivered
 * order's whole fee is the driver's. Failed delivery: no fee was paid, the restaurant refunds the driver's food money and gives
 * him half the fee; the food loss is half VAYRO, half restaurant.
 */
export function settle(outcome: "picked_up" | "delivered" | "failed" | "rejected" | "cancelled", food: number, fee: number, rate = COMMISSION_RATE): Settlement {
  const none = { commission: 0, collected: 0, failedLoss: 0, vayroLoss: 0, merchantLoss: 0, driverRefund: 0, driverFee: 0, driverCompensation: 0 };
  if (outcome === "picked_up") return { ...none, commission: Math.round(food * rate), collected: food };
  if (outcome === "delivered") return { ...none, commission: Math.round(food * rate), collected: food + fee, driverFee: fee };
  if (outcome === "failed") {
    const vayro = Math.floor(food / 2), half = halfFee(fee);
    return { ...none, failedLoss: food, vayroLoss: vayro, merchantLoss: food - vayro, driverRefund: food, driverFee: half, driverCompensation: half };
  }
  return none;
}

export type StatementLine = { status: OnlineStatus; commission: number; vayro_loss: number };
/** What the restaurant owes VAYRO for a month: commission minus VAYRO's half of the failed deliveries (can be negative). */
export function statementNet(lines: StatementLine[]) {
  const commission = lines.reduce((s, l) => s + (l.commission || 0), 0);
  const vayroLoss = lines.reduce((s, l) => s + (l.vayro_loss || 0), 0);
  return { commission, vayroLoss, net: commission - vayroLoss };
}

/** Navigation links for the driver (no API key): Google Maps and Waze open turn-by-turn to the customer. */
export function navLinks(to: LatLng) {
  const ll = `${to.lat.toFixed(6)},${to.lng.toFixed(6)}`;
  return {
    google: `https://www.google.com/maps/dir/?api=1&destination=${ll}&travelmode=driving`,
    waze: `https://waze.com/ul?ll=${encodeURIComponent(ll)}&navigate=yes`,
  };
}

/** The public link for online orders (Instagram bio): /m/<slug>/commande. */
export function onlineUrl(base: string, slug: string) {
  return `${base.replace(/\/+$/, "")}/m/${encodeURIComponent(slug)}/commande`;
}

/** The customer's tracking page. */
export function trackingUrl(base: string, token: string) {
  return `${base.replace(/\/+$/, "")}/m/suivi/${token}`;
}

export const isTrackingToken = (s: unknown): s is string => typeof s === "string" && /^[a-f0-9]{32}$/.test(s);

/** "Tunis" month key "2026-12" → first day "2026-12-01"; anything else → the current month. */
export function monthStart(key: string | null | undefined, now = new Date()): string {
  if (key && /^\d{4}-(0[1-9]|1[0-2])$/.test(key)) return `${key}-01`;
  const d = new Date(now.toLocaleString("en-US", { timeZone: "Africa/Tunis" }));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

/** The month before / after "2026-12-01" as "2026-11" / "2027-01". */
export function shiftMonth(start: string, by: number): string {
  const [y, m] = start.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
