import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { STAMP_ICON_GROUPS, STAMP_ICON_SVG, isStampIcon } from "./stamp-icons";
import { stampStripSvg } from "./apple-pass";
import { designSchema } from "@/features/programs/schemas";

describe("stamp icon catalogue", () => {
  it("keeps the ids stored on existing cards", () => {
    for (const id of ["coffee", "croissant", "pizza", "scissors", "bag", "star", "heart", "sparkles", "icecream", "dumbbell"]) expect(isStampIcon(id)).toBe(true);
  });

  it("has 100+ icons, each in exactly one group, as plain SVG shapes", () => {
    const grouped = Object.values(STAMP_ICON_GROUPS).flat();
    expect(grouped.length).toBeGreaterThanOrEqual(100);
    expect(new Set(grouped).size).toBe(grouped.length);
    expect(grouped.sort()).toEqual(Object.keys(STAMP_ICON_SVG).sort());
    for (const svg of Object.values(STAMP_ICON_SVG)) expect(svg).toMatch(/^(<(path|circle|rect|line|polyline|polygon|ellipse)\b[^<]*><\/\2>)+$/);
  });

  it("draws every icon on the Apple Wallet strip", async () => {
    for (const icon of Object.keys(STAMP_ICON_SVG)) {
      const png = await sharp(Buffer.from(stampStripSvg({ required: 4, balance: 2, background: "#101828", filled: "#C6F36B", empty: "#FFFFFF", icon }))).png().toBuffer();
      expect(png.length).toBeGreaterThan(1000);
    }
  }, 60000);

  it("the designer accepts catalogue icons only", () => {
    const base = { background_color: "#101828", foreground_color: "#FFFFFF", label_color: "#C6F36B", accent_color: "#C6F36B" };
    expect(designSchema.safeParse({ ...base, stamp_icon: "paw-print" }).success).toBe(true);
    expect(designSchema.safeParse({ ...base, stamp_icon: "<script>" }).success).toBe(false);
  });
});
