import { describe, expect, it } from "vitest";
import { activeSeason, seasonMessage, suggestedPeriod, tunisToday, withSeason } from "./seasons";

const at = (iso: string) => new Date(iso);

describe("seasonal themes", () => {
  const d = { season_theme: "newyear", season_starts: "2026-12-20", season_ends: "2027-01-02", season_message: null, background_color: "#101828", foreground_color: "#FFFFFF", label_color: "#C6F36B", accent_color: "#C6F36B" };

  it("is on between both days included, in Tunisia time", () => {
    expect(activeSeason(d, at("2026-12-19T22:59:00Z"))).toBeNull(); // 23:59 in Tunis
    expect(activeSeason(d, at("2026-12-19T23:00:00Z"))).toBe("newyear"); // midnight in Tunis
    expect(activeSeason(d, at("2027-01-02T22:00:00Z"))).toBe("newyear");
    expect(activeSeason(d, at("2027-01-02T23:00:00Z"))).toBeNull();
    expect(tunisToday(at("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
  });

  it("overrides only the colours while on, and keeps the merchant design otherwise", () => {
    expect(withSeason(d, at("2026-12-25T12:00:00Z"))).toMatchObject({ background_color: "#7A1426", season: "newyear" });
    expect(withSeason(d, at("2026-11-25T12:00:00Z"))).toMatchObject({ background_color: "#101828", season: null });
    expect(withSeason({ ...d, season_theme: "bogus" }, at("2026-12-25T12:00:00Z"))?.season).toBeNull();
    expect(withSeason(null)).toBeNull();
  });

  it("uses the merchant's message, else the theme's in the card language", () => {
    expect(seasonMessage(d, "ar", at("2026-12-25T12:00:00Z"))).toContain("عام سعيد");
    expect(seasonMessage({ ...d, season_message: "  -20% ce soir  " }, "fr", at("2026-12-25T12:00:00Z"))).toBe("-20% ce soir");
    expect(seasonMessage(d, "fr", at("2026-11-25T12:00:00Z"))).toBeNull();
  });

  it("suggests the next period, starting today if it already began", () => {
    expect(suggestedPeriod("newyear", "2026-12-09")).toEqual({ starts: "2026-12-20", ends: "2027-01-02" });
    expect(suggestedPeriod("newyear", "2026-12-24")).toEqual({ starts: "2026-12-24", ends: "2027-01-02" });
    expect(suggestedPeriod("newyear", "2027-01-01")).toEqual({ starts: "2027-01-01", ends: "2027-01-02" });
    expect(suggestedPeriod("valentine", "2026-12-09")).toEqual({ starts: "2027-02-07", ends: "2027-02-14" });
    expect(suggestedPeriod("summer", "2026-09-01")).toEqual({ starts: "2027-07-01", ends: "2027-08-31" });
    expect(suggestedPeriod("ramadan", "2026-12-09").starts).toBe("2027-02-07");
  });
});
