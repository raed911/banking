/**
 * A one-page PDF that holds one JPEG, full page: what a print shop expects, without a PDF library.
 * The JPEG bytes are stored as they are (DCTDecode), so the poster is not compressed a second time.
 */
export const PDF_PAGES = { A4: [595.28, 841.89], A5: [419.53, 595.28], A6: [297.64, 419.53] } as const;
export type PdfPage = keyof typeof PDF_PAGES;

const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);
/** A PDF text string as UTF-16BE hex, so accents and Arabic survive in the document title. */
const hexString = (s: string) => `<FEFF${Array.from(s, (c) => c.charCodeAt(0).toString(16).padStart(4, "0")).join("").toUpperCase()}>`;

/** Width, height and number of colour components of a JPEG, read from its frame header. Null when the bytes are not a JPEG. */
export function jpegInfo(bytes: Uint8Array): { width: number; height: number; components: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) { i++; continue; }
    const marker = bytes[i + 1]!;
    if (marker === 0xff) { i++; continue; }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const length = (bytes[i + 2]! << 8) | bytes[i + 3]!;
    // SOF0…SOF15, except DHT (C4), JPG (C8) and DAC (CC)
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: (bytes[i + 5]! << 8) | bytes[i + 6]!, width: (bytes[i + 7]! << 8) | bytes[i + 8]!, components: bytes[i + 9]! };
    }
    i += 2 + length;
  }
  return null;
}

export function jpegToPdf(jpeg: Uint8Array, opts: { page?: PdfPage; title?: string } = {}): Uint8Array {
  const info = jpegInfo(jpeg);
  if (!info || !info.width || !info.height) throw new Error("not a JPEG image");
  const [pw, ph] = PDF_PAGES[opts.page ?? "A4"];
  // the image keeps its proportions and is centred on the page; a rounding pixel of difference fills the page instead of leaving a hairline
  const fits = Math.abs(info.width / info.height / (pw / ph) - 1) < 0.005, s = Math.min(pw / info.width, ph / info.height);
  const w = fits ? pw : info.width * s, h = fits ? ph : info.height * s, x = (pw - w) / 2, y = (ph - h) / 2;
  const f = (n: number) => n.toFixed(2);
  const content = `q ${f(w)} 0 0 ${f(h)} ${f(x)} ${f(y)} cm /Im0 Do Q`;
  const colour = info.components === 1 ? "/DeviceGray" : info.components === 4 ? "/DeviceCMYK" : "/DeviceRGB";
  const objects: (string | [string, Uint8Array])[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(pw)} ${f(ph)}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`,
    [`<< /Type /XObject /Subtype /Image /Width ${info.width} /Height ${info.height} /ColorSpace ${colour} /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg],
    [`<< /Length ${content.length} >>`, ascii(content)],
    `<< /Title ${hexString(opts.title ?? "Affiche")} /Producer (VAYRO) >>`,
  ];
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let size = 0;
  const push = (chunk: Uint8Array) => { parts.push(chunk); size += chunk.length; };
  // the comment line of four high bytes tells tools the file is binary
  push(ascii("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n"));
  objects.forEach((o, i) => {
    offsets.push(size);
    push(ascii(`${i + 1} 0 obj\n`));
    if (typeof o === "string") push(ascii(`${o}\n`));
    else { push(ascii(`${o[0]}\nstream\n`)); push(o[1]); push(ascii("\nendstream\n")); }
    push(ascii("endobj\n"));
  });
  const xref = size;
  push(ascii(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
