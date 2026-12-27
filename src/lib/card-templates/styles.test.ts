import { describe, expect, it } from "vitest";
import { PROGRESS_STYLES, progressStripSvg, safePalette } from "./styles";
import { FIELDS, FIELD_IDS, templateById, templatesFor } from "./catalog";

const pal = safePalette({ bg: "#17202E", fg: "#FFFFFF", accent: "#F7941D", label: "#9FB4D8" }, { glow: true, cols: ["#F7941D", "#E5483B"] });

describe("progress styles", () => {
  it("draws every style at every step count without broken numbers", () => {
    expect(PROGRESS_STYLES.length).toBeGreaterThan(30);
    for (const style of PROGRESS_STYLES) for (let n = 1; n <= 20; n++) for (const k of [0, 1, Math.ceil(n / 2), n]) {
      const svg = progressStripSvg(style, n, k, pal);
      expect(svg.startsWith("<svg"), `${style} ${k}/${n}`).toBe(true);
      expect(/NaN|undefined|Infinity|=>|function|\[object/.test(svg), `${style} ${k}/${n}`).toBe(false);
    }
  });
  it("shows progress: the drawing changes between an empty and a full card", () => {
    for (const style of PROGRESS_STYLES) expect(progressStripSvg(style, 8, 0, pal), style).not.toBe(progressStripSvg(style, 8, 8, pal));
  });
  it("keeps anything that is not a hex colour out of the markup", () => {
    const p = safePalette({ bg: '"><script>', fg: null, accent: "red", label: "#abcdef" }, { glow: "url(x)", cols: ["#112233", "</svg>"], liquid: "#445566", evil: "x" });
    expect(p).toEqual({ bg: "#101828", fg: "#FFFFFF", accent: "#C6F36B", label: "#abcdef", glow: p.glow, cols: ["#112233"], liquid: "#445566" });
    expect(p.glow).toMatch(/^#[0-9a-f]{6}$/i); // computed from the checked background, never taken from the input
    expect(progressStripSvg("nope", 8, 3, p)).not.toContain("script");
  });
  it("follows the card's own colours when a merchant recolours a template", () => {
    const extra = { glow: true, cols: "theme" };
    const a = safePalette({ bg: "#101828", fg: "#FFFFFF", accent: "#E0447C", label: "#B0486A" }, extra);
    const b = safePalette({ bg: "#FBE7EE", fg: "#4A1730", accent: "#1E5AA8", label: "#1E5AA8" }, extra);
    expect(a.cols![0]).toBe("#E0447C");
    expect(b.cols![0]).toBe("#1E5AA8");
    expect(a.glow).not.toBe(b.glow);
    expect(progressStripSvg("nails", 10, 6, b)).toContain("#1E5AA8");
    expect(progressStripSvg("nails", 10, 6, b)).not.toContain("#E0447C");
  });
  it("clamps odd numbers", () => {
    expect(progressStripSvg("ring", 500, 900, pal)).toBe(progressStripSvg("ring", 20, 20, pal));
    expect(progressStripSvg("ring", 0, -4, pal)).toBe(progressStripSvg("ring", 1, 0, pal));
  });
});

describe("template catalogue", () => {
  it("offers 20 different templates in every field", () => {
    expect(FIELD_IDS.length).toBeGreaterThanOrEqual(20);
    for (const id of FIELD_IDS) {
      const list = templatesFor(id);
      expect(list.length, id).toBe(20);
      expect(new Set(list.map((t) => t.id)).size, id).toBe(20);
      for (const t of list) {
        expect(PROGRESS_STYLES, t.id).toContain(t.style);
        expect(t.steps).toBeGreaterThan(1);
        expect(t.reward.length).toBeGreaterThan(3);
        expect(templateById(t.id)?.id).toBe(t.id);
        expect(safePalette({ bg: t.colors.bg, fg: t.colors.fg, accent: t.colors.accent, label: t.colors.label }, t.extra).bg).toBe(t.colors.bg);
      }
      expect(FIELDS[id]!.fr.length).toBeGreaterThan(2);
    }
  });
  it("does not know an unknown id", () => { expect(templateById("x-y-z")).toBeNull(); expect(templatesFor("nope")).toEqual([]); });
});
