import { describe, expect, it } from "vitest";
import {
  canOnlineMoveTo, deliveryFee, feesComplete, halfFee, haversineKm, monthStart, navLinks, nextOnlineStatus, onlineUrl, quote, roadKm, settle, shiftMonth,
  statementNet, trackingSteps, trackingUrl, isTrackingToken,
} from "./delivery";

const tunis = { lat: 36.8065, lng: 10.1815 };
// an example restaurant's own prices (there are no defaults)
const FEES = { baseFee: 3000, baseKm: 3, perKm: 500, maxKm: 10 };

describe("delivery fee", () => {
  it("charges the base fee for the first 3 km, then 0.500 DT per km", () => {
    expect(deliveryFee(0, FEES)).toBe(3000);
    expect(deliveryFee(3, FEES)).toBe(3000);
    expect(deliveryFee(4, FEES)).toBe(3500);
    expect(deliveryFee(10, FEES)).toBe(6500);
    expect(deliveryFee(10.4, FEES)).toBe(6700);
    expect(deliveryFee(5.33, { baseFee: 2000, baseKm: 2, perKm: 700 })).toBe(4300); // 2 + 0.7 × 3.33 = 4.331 → 4.3
  });

  it("measures the straight line and estimates the road", () => {
    const north8 = { lat: 36.8784, lng: 10.1815 };
    expect(haversineKm(tunis, north8)).toBeCloseTo(8.0, 1);
    expect(roadKm(haversineKm(tunis, north8))).toBe(10.4);
    expect(haversineKm(tunis, tunis)).toBe(0);
  });

  it("quotes like the database: radius on the straight line, fee on the road estimate", () => {
    expect(quote(tunis, { lat: 36.8784, lng: 10.1815 }, FEES)).toEqual({ ok: true, km: 10.4, fee: 6700 });
    expect(quote(tunis, { lat: 36.81, lng: 10.1815 }, FEES)).toMatchObject({ ok: true, fee: 3000 });
    expect(quote(tunis, { lat: 37.0, lng: 10.1815 }, FEES)).toMatchObject({ ok: false, error: "out_of_zone" });
  });
});

describe("online statuses", () => {
  it("moves pickup and delivery orders forward only", () => {
    expect(canOnlineMoveTo("pickup", "new", "accepted")).toBe(true);
    expect(canOnlineMoveTo("pickup", "new", "rejected")).toBe(true);
    expect(canOnlineMoveTo("pickup", "new", "preparing")).toBe(false);
    expect(canOnlineMoveTo("pickup", "ready", "picked_up")).toBe(true);
    expect(canOnlineMoveTo("pickup", "ready", "out_for_delivery")).toBe(false);
    expect(canOnlineMoveTo("delivery", "ready", "picked_up")).toBe(false);
    expect(canOnlineMoveTo("delivery", "preparing", "out_for_delivery")).toBe(true);
    expect(canOnlineMoveTo("delivery", "out_for_delivery", "failed")).toBe(true);
    expect(canOnlineMoveTo("delivery", "out_for_delivery", "cancelled")).toBe(false);
    expect(canOnlineMoveTo("delivery", "preparing", "accepted")).toBe(false);
    expect(canOnlineMoveTo("delivery", "delivered", "failed")).toBe(false);
    expect(canOnlineMoveTo("pickup", "accepted", "cancelled")).toBe(true);
  });

  it("offers the next step the restaurant takes", () => {
    expect(nextOnlineStatus("pickup", "ready")).toBe("picked_up");
    expect(nextOnlineStatus("delivery", "ready")).toBe("out_for_delivery");
    expect(nextOnlineStatus("delivery", "delivered")).toBeNull();
    for (const kind of ["pickup", "delivery"] as const) {
      const steps = trackingSteps(kind);
      for (let i = 1; i < steps.length; i++) expect(canOnlineMoveTo(kind, steps[i - 1]!, steps[i]!)).toBe(true);
    }
  });
});

describe("money", () => {
  it("takes 10 % of the food only, never of the delivery fee", () => {
    expect(settle("delivered", 43000, 6700)).toMatchObject({ commission: 4300, collected: 49700, vayroLoss: 0, driverFee: 6700, driverCompensation: 0 });
    expect(settle("picked_up", 20000, 0)).toMatchObject({ driverFee: 0, driverCompensation: 0 });
    expect(settle("picked_up", 20000, 0)).toMatchObject({ commission: 2000, collected: 20000 });
  });

  it("shares a failed delivery's food 50/50 and gives the driver his money back", () => {
    expect(settle("failed", 20000, 3000)).toEqual({ commission: 0, collected: 0, failedLoss: 20000, vayroLoss: 10000, merchantLoss: 10000, driverRefund: 20000, driverFee: 1500, driverCompensation: 1500 });
    expect(settle("failed", 30000, 3700)).toMatchObject({ driverRefund: 30000, driverCompensation: 1850, vayroLoss: 15000 });
    expect(settle("failed", 12345, 3000)).toMatchObject({ vayroLoss: 6172, merchantLoss: 6173 });
    expect(settle("rejected", 20000, 3000).commission).toBe(0);
  });

  it("nets the month: commission minus VAYRO's share of losses", () => {
    expect(statementNet([
      { status: "picked_up", commission: 2000, vayro_loss: 0 },
      { status: "delivered", commission: 4300, vayro_loss: 0 },
      { status: "failed", commission: 0, vayro_loss: 10000 },
    ])).toEqual({ commission: 6300, vayroLoss: 10000, net: -3700 });
  });
});

describe("links", () => {
  it("builds public, tracking and navigation links", () => {
    expect(onlineUrl("https://vayro.tn/", "chez-a")).toBe("https://vayro.tn/m/chez-a/commande");
    expect(trackingUrl("https://vayro.tn", "a".repeat(32))).toBe(`https://vayro.tn/m/suivi/${"a".repeat(32)}`);
    expect(isTrackingToken("a".repeat(32))).toBe(true);
    expect(isTrackingToken("../etc")).toBe(false);
    const n = navLinks({ lat: 36.8, lng: 10.18 });
    expect(n.google).toContain("destination=36.800000,10.180000");
    expect(n.waze).toContain("navigate=yes");
  });

  it("reads months", () => {
    expect(monthStart("2026-12")).toBe("2026-12-01");
    expect(monthStart("2026-13", new Date("2026-03-15T12:00:00Z"))).toBe("2026-03-01");
    expect(shiftMonth("2026-12-01", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01-01", -1)).toBe("2025-12");
  });

  it("half the fee for a failed delivery, rounded down to 0.010 DT; prices must be filled in", () => {
    expect(halfFee(3700)).toBe(1850);
    expect(halfFee(3010)).toBe(1500);
    expect(halfFee(0)).toBe(0);
    expect(feesComplete({ baseFee: 3000, baseKm: 3, perKm: 0 })).toBe(true);
    expect(feesComplete({ baseFee: null, baseKm: 3, perKm: 500 })).toBe(false);
    expect(feesComplete({ baseFee: 3000, baseKm: undefined, perKm: 500 })).toBe(false);
  });
});
