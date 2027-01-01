import { describe, expect, it } from "vitest";
import { afficheTheme, contrast, hex, luminance, mix, rgba, saturation } from "./theme";

describe("colour helpers", () => {
  it("normalises hex colours and falls back on anything else", () => {
    expect(hex("#c6f36b", "#000000")).toBe("#C6F36B");
    expect(hex("fff", "#000000")).toBe("#FFFFFF");
    expect(hex("red", "#101828")).toBe("#101828");
    expect(hex(null, "#101828")).toBe("#101828");
    expect(hex("#12345", "#101828")).toBe("#101828");
  });
  it("measures luminance, saturation and contrast", () => {
    expect(luminance("#FFFFFF")).toBeCloseTo(1, 5);
    expect(luminance("#000000")).toBe(0);
    expect(contrast("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrast("#FFFFFF", "#000000")).toBeCloseTo(21, 5);
    expect(saturation("#808080")).toBe(0);
    expect(saturation("#FF0000")).toBe(1);
  });
  it("mixes and makes translucent colours", () => {
    expect(mix("#000000", "#FFFFFF", 0.5)).toBe("#808080");
    expect(mix("#101828", "#FFFFFF", 0)).toBe("#101828");
    expect(rgba("#C6F36B", 0.2)).toBe("rgba(198,243,107,0.2)");
  });
});

describe("afficheTheme", () => {
  it("keeps VAYRO's navy and lime for the default card", () => {
    const t = afficheTheme(null);
    expect(t).toMatchObject({ ink: "#101828", brand: "#C6F36B", onBrand: "#101828", brandOnInk: "#C6F36B", onBrandOnInk: "#101828", hi: "#C6F36B", onHi: "#101828", onBg: "#FFFFFF", qr: "#101828" });
  });
  it("takes the text colour as ink and the label as brand on a light card", () => {
    const t = afficheTheme({ bg: "#FAF7F0", fg: "#1B1B1B", label: "#8A6D3B", accent: "#1B1B1B" });
    expect(t.ink).toBe("#1B1B1B");
    expect(t.brand).toBe("#8A6D3B");
    expect(t.hi).toBe("#8A6D3B");
    expect(t.onHi).toBe("#FAF7F0");
    expect(t.onBg).toBe("#1B1B1B");
  });
  it("stays readable on a black and white card", () => {
    const t = afficheTheme({ bg: "#FFFFFF", fg: "#000000", label: "#000000", accent: "#000000" });
    expect(t.brand).toBe(t.ink);
    expect(t.onBrand).toBe("#FFFFFF");
    expect(t.brandOnInk).toBe("#FFFFFF");
    expect(t.tint).toBe("#F2F4F7");
  });
  it("uses white highlights when the card has one colour only", () => {
    const t = afficheTheme({ bg: "#0B5D4B", fg: "#FFFFFF", label: "#FFFFFF", accent: "#FFFFFF" });
    expect(t.ink).toBe("#0B5D4B");
    expect(t.brand).toBe("#0B5D4B");
    expect(t.brandOnInk).toBe("#FFFFFF");
    expect(t.onBrandOnInk).toBe("#0B5D4B");
  });
  it("never prints the QR code in a colour too light to scan", () => {
    for (const bg of ["#0B5D4B", "#2563EB", "#B42318", "#7A1F2B", "#101828", "#FAF7F0", "#FFD400", "#8A8A8A", "#F8E1E7"]) {
      for (const fg of ["#FFFFFF", "#1B1B1B", "#FFE9A8"]) {
        const t = afficheTheme({ bg, fg, label: fg, accent: fg });
        expect(contrast(t.qr, "#FFFFFF"), `${bg}/${fg}`).toBeGreaterThanOrEqual(9);
      }
    }
  });
  it("keeps every text readable on its surface, whatever the card colours", () => {
    const palette = ["#101828", "#FFFFFF", "#C6F36B", "#FAF7F0", "#1B1B1B", "#8A6D3B", "#F8E1E7", "#B4446C", "#7A1F2B", "#F3C96B", "#0B5D4B", "#FFD400", "#2563EB", "#8A8A8A", "#3B1F2B"];
    for (const bg of palette) for (const fg of palette) for (const accent of palette) {
      const t = afficheTheme({ bg, fg, label: accent, accent });
      const id = `${bg} ${fg} ${accent}`;
      expect(contrast(t.ink, "#FFFFFF"), `ink ${id}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.onBrand, t.brand), `onBrand ${id}`).toBeGreaterThanOrEqual(3);
      expect(contrast(t.brandOnInk, t.ink), `brandOnInk ${id}`).toBeGreaterThan(2.5);
      expect(contrast(t.onBrandOnInk, t.brandOnInk), `onBrandOnInk ${id}`).toBeGreaterThanOrEqual(4.2);
      expect(contrast(t.onBg, t.bg), `onBg ${id}`).toBeGreaterThanOrEqual(3);
      expect(contrast(t.hi, t.bg), `hi ${id}`).toBeGreaterThan(2.4);
      expect(contrast(t.onHi, t.hi), `onHi ${id}`).toBeGreaterThanOrEqual(4.2);
    }
  });
});
