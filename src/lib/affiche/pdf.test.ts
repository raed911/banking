import { describe, expect, it } from "vitest";
import { jpegInfo, jpegToPdf, PDF_PAGES } from "./pdf";

/** The smallest useful JPEG skeleton: SOI, an APP0 segment, a baseline frame header of the given size, EOI. */
function fakeJpeg(width: number, height: number, components = 3) {
  const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00];
  const sof = [0xff, 0xc0, 0x00, 8 + 3 * components, 0x08, height >> 8, height & 255, width >> 8, width & 255, components, ...Array.from({ length: components }, (_, i) => [i + 1, 0x11, 0]).flat()];
  return Uint8Array.from([0xff, 0xd8, ...app0, ...sof, 0xff, 0xd9]);
}
const latin1 = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join("");

describe("jpegInfo", () => {
  it("reads the size and the colour components from the frame header", () => {
    expect(jpegInfo(fakeJpeg(2480, 3508))).toEqual({ width: 2480, height: 3508, components: 3 });
    expect(jpegInfo(fakeJpeg(10, 20, 1))).toEqual({ width: 10, height: 20, components: 1 });
  });
  it("refuses what is not a JPEG", () => {
    expect(jpegInfo(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 5, 6, 7, 8]))).toBeNull();
    expect(jpegInfo(new Uint8Array())).toBeNull();
  });
});

describe("jpegToPdf", () => {
  const jpeg = fakeJpeg(2480, 3508);
  const pdf = jpegToPdf(jpeg, { title: "Affiche — Café des Délices" });
  const s = latin1(pdf);

  it("is a well-formed one-page PDF", () => {
    expect(s.startsWith("%PDF-1.4\n")).toBe(true);
    expect(s.endsWith("%%EOF\n")).toBe(true);
    expect(s).toContain("/Type /Catalog");
    expect(s).toContain("/Count 1");
    expect(s).toContain(`/MediaBox [0 0 ${PDF_PAGES.A4[0].toFixed(2)} ${PDF_PAGES.A4[1].toFixed(2)}]`);
  });
  it("points every cross-reference entry at its object", () => {
    const xref = Number(/startxref\n(\d+)\n%%EOF/.exec(s)![1]);
    expect(s.slice(xref, xref + 4)).toBe("xref");
    const entries = [...s.slice(xref).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]));
    expect(entries).toHaveLength(6);
    entries.forEach((offset, i) => expect(s.slice(offset, offset + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
  });
  it("stores the JPEG bytes untouched, with the right length and size", () => {
    expect(s).toContain(`/Width 2480 /Height 3508 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`);
    const start = s.indexOf("stream\n") + 7;
    expect(Array.from(pdf.slice(start, start + jpeg.length))).toEqual(Array.from(jpeg));
    expect(s.slice(start + jpeg.length, start + jpeg.length + 10)).toBe("\nendstream");
  });
  it("fills the page when the image has the A ratio, and centres it otherwise", () => {
    const placed = (doc: string) => /q ([\d.]+) 0 0 ([\d.]+) ([\d.]+) ([\d.]+) cm \/Im0 Do Q/.exec(doc)!.slice(1).map(Number) as [number, number, number, number];
    // 2480 × 3508 and the poster's own 2480 × 3507 both cover the whole A4 page, edge to edge
    for (const doc of [s, latin1(jpegToPdf(fakeJpeg(2480, 3507)))]) expect(placed(doc)).toEqual([595.28, 841.89, 0, 0]);
    const [w2, h2, x2, y2] = placed(latin1(jpegToPdf(fakeJpeg(2000, 1000), { page: "A5" })));
    expect(w2).toBeCloseTo(419.53, 1); expect(h2).toBeCloseTo(209.77, 1); expect(x2).toBeCloseTo(0, 1); expect(y2).toBeCloseTo(192.76, 1);
    expect(h2 / w2).toBeCloseTo(0.5, 3);
  });
  it("writes the title as UTF-16 so accents survive", () => {
    expect(s).toContain("/Title <FEFF0041006600660069006300680065002020140020004300610066");
  });
  it("throws on bytes that are not a JPEG", () => {
    expect(() => jpegToPdf(Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]))).toThrow();
  });
});
