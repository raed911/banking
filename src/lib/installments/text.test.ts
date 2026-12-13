import { describe, expect, it } from "vitest";
import { installmentLine, splitPlan } from "./text";

describe("installments", () => {
  it("splits a total into monthly instalments, remainder on the first, day clamped to month end", () => {
    const r = splitPlan(1_000_000, 3, "2027-01-31");
    expect(r.map((x) => x.amount_millimes)).toEqual([334_000, 333_000, 333_000]);
    expect(r.reduce((n, x) => n + x.amount_millimes, 0)).toBe(1_000_000);
    expect(r.map((x) => x.due_date)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
  });
  it("words each reminder stage", () => {
    const i = { seq: 2, count: 6, title: "Bague", amount_millimes: 500_000, due_date: "2027-01-15" };
    expect(installmentLine(i, 10, "fr")).toContain("dans 10 jours");
    expect(installmentLine(i, 7, "fr")).toContain("tranche 2/6 de 500 TND");
    expect(installmentLine(i, 1, "fr")).toContain("demain");
    expect(installmentLine(i, 0, "fr")).toContain("aujourd'hui");
    expect(installmentLine(i, -1, "fr")).toContain("en retard");
    expect(installmentLine(i, null, "ar")).toContain("القسط القادم");
  });
});
