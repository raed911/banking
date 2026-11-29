import { describe, expect, it } from "vitest";
import { periodRange } from "./period";

describe("finance periods", () => {
  it("day", () => expect(periodRange("day", "2026-11-29")).toEqual({ from: "2026-11-29", to: "2026-11-29" }));
  it("week is Monday to Sunday", () => {
    expect(periodRange("week", "2026-11-29")).toEqual({ from: "2026-11-23", to: "2026-11-29" }); // Sunday
    expect(periodRange("week", "2026-12-01")).toEqual({ from: "2026-11-30", to: "2026-12-06" }); // across months
  });
  it("month", () => expect(periodRange("month", "2026-02-10")).toEqual({ from: "2026-02-01", to: "2026-02-28" }));
});
