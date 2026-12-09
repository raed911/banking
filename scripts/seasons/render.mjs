/**
 * Renders the seasonal Wallet banners (Apple strip @3x = 1125×369) into public/seasons/:
 *   <id>.png     banner with its greeting (points cards, Google Wallet, previews)
 *   <id>-bg.png  same art without text (drawn behind the stamps on stamp cards)
 * Run: node scripts/seasons/render.mjs   (needs Playwright's Chromium; output is committed)
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const stars = (n, c, seed, h = 112) => { let s = "", r = seed; for (let i = 0; i < n; i++) { r = (r * 97 + 31) % 1000; const x = r % 340; r = (r * 97 + 31) % 1000; const y = r % h; r = (r * 97 + 31) % 1000; s += `<circle cx="${x}" cy="${y}" r="${0.6 + (r % 10) / 8}" fill="${c}" opacity="${0.4 + (r % 6) / 10}"/>`; } return s; };
const flake = (x, y, s, c) => `<g transform="translate(${x} ${y}) scale(${s})" stroke="${c}" stroke-width="1.4" stroke-linecap="round" fill="none">${[0, 60, 120].map((a) => `<g transform="rotate(${a})"><line x1="-8" y1="0" x2="8" y2="0"/><line x1="5" y1="0" x2="7" y2="-2"/><line x1="5" y1="0" x2="7" y2="2"/><line x1="-5" y1="0" x2="-7" y2="-2"/><line x1="-5" y1="0" x2="-7" y2="2"/></g>`).join("")}</g>`;
const lantern = (x, len, s, c) => `<g transform="translate(${x} 0)"><line x1="0" y1="0" x2="0" y2="${len}" stroke="${c}" stroke-width="1"/><g transform="translate(0 ${len}) scale(${s})"><path d="M-4 0h8l2 4h-12z" fill="${c}"/><path d="M-8 4h16l-3 22h-10z" fill="#F7D774" opacity=".95"/><path d="M-8 4h16l-3 22h-10z" fill="none" stroke="${c}" stroke-width="1.5"/><line x1="0" y1="4" x2="0" y2="26" stroke="${c}" stroke-width="1"/><path d="M-5 26h10l-2 4h-6z" fill="${c}"/></g></g>`;
const heart = (x, y, s, c, o = 1) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 6C-6-1-12 3-9 9-7 13 0 17 0 17S7 13 9 9C12 3 6-1 0 6z" fill="${c}" opacity="${o}"/>`;
const star8 = (x, y, r, c) => { let p = ""; for (let i = 0; i < 16; i++) { const a = (i * Math.PI) / 8, rr = i % 2 ? r * 0.55 : r; p += `${x + rr * Math.cos(a)},${y + rr * Math.sin(a)} `; } return `<polygon points="${p}" fill="none" stroke="${c}" stroke-width="1" opacity=".55"/>`; };
const serif = `font-family="Georgia,'DejaVu Serif',serif"`;
const arabic = `font-family="'Noto Naskh Arabic','Amiri','DejaVu Sans',serif"`;

const ART = {
  newyear: {
    art: `<defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0F3B2E"/><stop offset="1" stop-color="#145A43"/></linearGradient></defs><rect width="340" height="112" fill="url(#a)"/>${stars(40, "#fff", 3)}
<path d="M0 10 Q42 34 85 12 T170 12 T255 12 T340 10" stroke="#2E7D5B" stroke-width="3" fill="none"/>${[20, 55, 95, 135, 175, 215, 255, 295, 325].map((x, i) => `<circle cx="${x}" cy="${i % 2 ? 22 : 18}" r="4" fill="${["#F2C46D", "#E8505B", "#FFF1C1"][i % 3]}"/>`).join("")}
${flake(30, 70, 1.2, "#fff")}${flake(300, 78, 1.6, "#fff")}${flake(255, 48, 0.8, "#fff")}${flake(72, 95, 0.7, "#fff")}`,
    text: `<text x="170" y="74" text-anchor="middle" ${serif} font-size="26" fill="#F2C46D" font-style="italic">Bonne Année !</text>`,
  },
  ramadan: {
    art: `<defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0A1330"/><stop offset="1" stop-color="#1D2E63"/></linearGradient></defs><rect width="340" height="112" fill="url(#b)"/>${stars(55, "#fff", 7)}
<circle cx="282" cy="46" r="26" fill="#E7C36A"/><circle cx="293" cy="39" r="23" fill="#13214A"/>
${lantern(36, 30, 1, "#C99A3B")}${lantern(70, 14, 0.8, "#C99A3B")}${lantern(225, 22, 0.75, "#C99A3B")}
<path d="M0 112V96h40v-8a10 10 0 0 1 20 0v8h30V80l8-10 8 10v16h40v-6a14 14 0 0 1 28 0v6h40v-8a10 10 0 0 1 20 0v8h106v16z" fill="#0A1330" opacity=".9"/>`,
    text: `<text x="150" y="62" text-anchor="middle" ${arabic} font-size="26" fill="#E7C36A">رمضان كريم</text>`,
  },
  eid: {
    art: `<rect width="340" height="112" fill="#0C3D38"/>${[0, 1, 2, 3, 4, 5, 6].map((i) => [0, 1, 2].map((j) => star8(i * 56 + (j % 2 ? 28 : 0), j * 48 + 10, 18, "#E9C77B")).join("")).join("")}`,
    text: `<rect x="60" y="28" width="220" height="56" rx="28" fill="#0F4C45" stroke="#E9C77B" stroke-width="1.5"/><text x="170" y="65" text-anchor="middle" ${arabic} font-size="25" fill="#E9C77B">عيدكم مبروك</text>`,
  },
  valentine: {
    art: `<defs><linearGradient id="c" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F8B4C8"/><stop offset="1" stop-color="#E8507A"/></linearGradient></defs><rect width="340" height="112" fill="url(#c)"/>
${heart(30, 20, 1.4, "#fff", 0.5)}${heart(290, 14, 2.2, "#fff", 0.35)}${heart(250, 70, 1.1, "#fff", 0.6)}${heart(60, 72, 0.9, "#B4235A", 0.5)}${heart(315, 80, 1, "#B4235A", 0.45)}${heart(110, 8, 0.7, "#fff", 0.7)}`,
    text: `<text x="170" y="66" text-anchor="middle" ${serif} font-size="27" font-style="italic" fill="#fff">Saint-Valentin</text>`,
  },
  summer: {
    art: `<defs><linearGradient id="d" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7FD3F5"/><stop offset=".62" stop-color="#C9EEFB"/><stop offset=".62" stop-color="#1D8FC4"/><stop offset="1" stop-color="#0B5F8A"/></linearGradient></defs><rect width="340" height="112" fill="url(#d)"/>
<circle cx="40" cy="32" r="16" fill="#FFD36E"/>
<path d="M240 70V40a20 20 0 0 1 40 0v30z" fill="#fff"/><path d="M246 70V42a14 14 0 0 1 28 0v28z" fill="#1F6FB5"/><circle cx="269" cy="56" r="1.6" fill="#FFD36E"/><path d="M220 70h80" stroke="#fff" stroke-width="3"/>
<path d="M0 84q20-6 40 0t40 0 40 0 40 0 40 0 40 0 40 0 40 0 40 0v4H0z" fill="#fff" opacity=".5"/><path d="M0 98q20-6 40 0t40 0 40 0 40 0 40 0 40 0 40 0 40 0 40 0v4H0z" fill="#fff" opacity=".35"/>`,
    text: `<text x="140" y="46" text-anchor="middle" ${serif} font-size="25" font-style="italic" fill="#0B5F8A">Bel été !</text>`,
  },
};

  const out = path.join(__dirname, "../../public/seasons");
  const b = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  const p = await b.newPage({ viewport: { width: 1125, height: 369 }, deviceScaleFactor: 1 });
  for (const [id, a] of Object.entries(ART)) {
    for (const [suffix, body] of [["", a.art + a.text], ["-bg", a.art]]) {
      await p.setContent(`<html><body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" width="1125" height="369" viewBox="0 0 340 112" preserveAspectRatio="xMidYMid slice">${body}</svg></body></html>`);
      await p.screenshot({ path: path.join(out, `${id}${suffix}.png`), clip: { x: 0, y: 0, width: 1125, height: 369 } });
    }
  }
  await b.close();
