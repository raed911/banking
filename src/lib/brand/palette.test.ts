import { describe, expect, it } from "vitest";
import { luminance, partnerThemeVars, themeCss } from "./palette";

describe("partner theme", () => {
  it("builds the accent scale and dark surfaces from the partner's colours", () => {
    const v = partnerThemeVars("#4E7DC4", "#3BC4C4");
    expect(v["--color-lime-300"]).toMatch(/^#[0-9a-f]{6}$/);
    expect(luminance(v["--color-lime-300"]!)).toBeGreaterThanOrEqual(0.4); // dark text stays readable on the accent
    expect(luminance(v["--color-lime-50"]!)).toBeGreaterThan(0.85);
    expect(luminance(v["--color-ink-900"]!)).toBeLessThan(0.05); // sidebar / dark cards stay dark with white text
    expect(v["--color-ink-900"]).not.toBe("#101828");
    expect(themeCss({ "--a": "#fff" })).toBe(":root{--a:#fff}");
  });
  it("lightens a dark accent so the dark text on it stays readable", () => {
    expect(luminance(partnerThemeVars("#000000", "#123456")["--color-lime-300"]!)).toBeGreaterThanOrEqual(0.4);
  });
});
