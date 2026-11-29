import { describe, expect, it } from "vitest";
import { periodRange, resolvePeriod } from "./period";

describe("periods", () => {
  it("day / week (Mon→Sun) / month", () => {
    expect(periodRange("day", "2026-11-29")).toEqual({ from: "2026-11-29", to: "2026-11-29" });
    expect(periodRange("week", "2026-11-29")).toEqual({ from: "2026-11-23", to: "2026-11-29" });
    expect(periodRange("week", "2026-12-01")).toEqual({ from: "2026-11-30", to: "2026-12-06" });
    expect(periodRange("month", "2026-02-10")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
  });
  it("navigates by the period length", () => {
    expect(resolvePeriod({ p: "day", d: "2026-11-01" }, "2026-11-29")).toMatchObject({ prev: "p=day&d=2026-10-31", next: "p=day&d=2026-11-02" });
    expect(resolvePeriod({ p: "month", d: "2026-01-15" }, "2026-11-29")).toMatchObject({ from: "2026-01-01", to: "2026-01-31", prev: "p=month&d=2025-12-01" });
  });
  it("custom range: ordered, capped, shifted by its length", () => {
    const r = resolvePeriod({ p: "custom", from: "2026-11-20", to: "2026-11-10" }, "2026-11-29");
    expect(r).toMatchObject({ period: "custom", from: "2026-11-10", to: "2026-11-20", prev: "p=custom&from=2026-10-30&to=2026-11-09" });
    expect(resolvePeriod({ p: "custom", from: "2020-01-01", to: "2026-11-29" }, "2026-11-29").from).toBe("2025-11-29");
  });
  it("keeps old links working", () => {
    expect(resolvePeriod({ m: "2026-10" }, "2026-11-29")).toMatchObject({ period: "month", from: "2026-10-01", to: "2026-10-31" });
    expect(resolvePeriod({ days: "7" }, "2026-11-29")).toMatchObject({ period: "custom", from: "2026-11-23", to: "2026-11-29" });
  });
});
