/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck — drawing code: dense coordinate arithmetic over arrays, ported from the design tool. Typed at its edge
// (styles.ts) and covered by styles.test.ts, which renders every style at every step count and rejects NaN/undefined.
import type { Pal } from "./styles";
type Fn = (n: number, k: number, p: Pal) => string;
type Pt = [number, number];
export const W = 1125, H = 369;
const f = (v: number) => +v.toFixed(1);
const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
export const mix = (a: string, b: string, t: number) => '#' + hex(a).map((v, i) => Math.round(v + (hex(b)[i]! - v) * t).toString(16).padStart(2, '0')).join('');
const rnd = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const ghost = (p: Pal) => mix(p.bg, p.fg, 0.32);
const pol = (cx: number, cy: number, r: number, a: number): Pt => [f(cx + Math.cos(a) * r), f(cy + Math.sin(a) * r)];

const STYLES1: Record<string, Fn> = {
  // a glass that fills up
  fill(n, k, p) {
    const cx = W / 2, top = 34, bot = 336, wt = 118, wb = 84; const lvl = bot - 14 - (bot - top - 40) * (k / n);
    const glass = `M${cx - wt} ${top}L${cx - wb} ${bot - 18}Q${cx - wb + 2} ${bot} ${cx - wb + 22} ${bot}H${cx + wb - 22}Q${cx + wb - 2} ${bot} ${cx + wb} ${bot - 18}L${cx + wt} ${top}`;
    let s = `<defs><clipPath id="gl"><path d="${glass}Z"/></clipPath><linearGradient id="liq" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.liquid2 || mix(p.accent, '#ffffff', 0.25)}"/><stop offset="1" stop-color="${p.liquid || p.accent}"/></linearGradient></defs>`;
    s += `<path d="${glass}Z" fill="${mix(p.bg, p.fg, 0.06)}"/>`;
    s += `<g clip-path="url(#gl)"><rect x="${cx - 140}" y="${f(lvl)}" width="280" height="${f(bot - lvl + 4)}" fill="url(#liq)"/><path d="M${cx - 140} ${f(lvl)}q35 -14 70 0t70 0 70 0 70 0v22h-280z" fill="${p.foam || mix(p.accent, '#ffffff', 0.7)}"/>`;
    const r = rnd(5); for (let i = 0; i < 9; i++) { const y = lvl + 34 + r() * (bot - lvl - 50); if (y < bot - 12) s += `<circle cx="${f(cx - 70 + r() * 140)}" cy="${f(y)}" r="${f(3 + r() * 6)}" fill="#fff" opacity="0.28"/>`; }
    s += `</g><path d="${glass}" fill="none" stroke="${p.fg}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path d="M${cx - wt + 26} ${top + 26}L${cx - wb + 22} ${bot - 60}" stroke="#fff" stroke-opacity="0.35" stroke-width="7" stroke-linecap="round"/>`;
    for (let i = 1; i <= n; i++) { const y = bot - 14 - (bot - top - 40) * (i / n); const on = i <= k; const x0 = cx + wt + 26 - (y - top) * 0.11; s += `<path d="M${f(x0)} ${f(y)}h${i === n ? 46 : 26}" stroke="${on ? p.accent : ghost(p)}" stroke-width="${on ? 6 : 4}" stroke-linecap="round"/>`; }
    // straw + a few drops on the other side
    s += `<path d="M${cx + 34} ${top - 26}L${cx + 4} ${f(Math.max(lvl + 30, top + 60))}" stroke="${p.straw || p.label}" stroke-width="12" stroke-linecap="round"/>`;
    for (let i = 0; i < n; i++) { const x = cx - wt - 70 - (i % 2) * 44, y = bot - 22 - i * ((bot - top - 30) / n); const on = i < k; s += `<path d="M${x} ${f(y - 16)}c9 11 13 17 13 22a13 13 0 0 1-26 0c0-5 4-11 13-22z" fill="${on ? p.accent : 'none'}" stroke="${on ? p.accent : ghost(p)}" stroke-width="3.500"/>`; }
    return s;
  },
  // a pizza completed slice by slice
  slices(n, k, p) {
    const cx = W / 2, cy = H / 2 + 4, R = 158; let s = `<circle cx="${cx}" cy="${cy + 6}" r="${R + 14}" fill="#000" opacity="0.14"/><circle cx="${cx}" cy="${cy}" r="${R + 12}" fill="${p.plate || mix(p.bg, '#ffffff', 0.9)}"/><circle cx="${cx}" cy="${cy}" r="${R + 12}" fill="none" stroke="${mix(p.bg, '#000000', 0.12)}" stroke-width="3"/>`;
    const r = rnd(8);
    for (let i = 0; i < n; i++) { const a0 = -Math.PI / 2 + (i / n) * Math.PI * 2 + 0.03, a1 = -Math.PI / 2 + ((i + 1) / n) * Math.PI * 2 - 0.03; const am = (a0 + a1) / 2; const off = i < k ? 0 : 0; const ox = cx + Math.cos(am) * off, oy = cy + Math.sin(am) * off;
      const arc = (rr) => `M${f(ox)} ${f(oy)}L${pol(ox, oy, rr, a0)}A${rr} ${rr} 0 0 1 ${pol(ox, oy, rr, a1)}Z`;
      if (i < k) { s += `<path d="${arc(R)}" fill="${p.crust || '#D9993F'}"/><path d="${arc(R - 20)}" fill="${p.cheese || '#F6C453'}"/><path d="${arc(R - 20)}" fill="${p.sauce || '#D9482B'}" opacity="0.2"/>`;
        for (let j = 0; j < 3; j++) { const [x, y] = pol(ox, oy, 46 + j * 34 + r() * 8, a0 + (a1 - a0) * (0.28 + r() * 0.44)); s += `<circle cx="${x}" cy="${y}" r="${f(11 + r() * 3)}" fill="${p.sauce || '#C53A22'}"/><circle cx="${f(x - 3)}" cy="${f(y - 3)}" r="3" fill="#fff" opacity="0.25"/>`; }
        const [bx, by] = pol(ox, oy, 96, a0 + (a1 - a0) * 0.8); s += `<path d="M${bx} ${by}q6 -9 13 -3q-5 8 -13 3z" fill="${p.leaf || '#3E8A4A'}"/>`;
      } else s += `<path d="${arc(R)}" fill="none" stroke="${ghost(p)}" stroke-width="3.500" stroke-dasharray="9 9" stroke-linejoin="round"/>`; }
    return s;
  },
  // a burger built layer by layer (6 layers)
  stack(n, k, p) {
    const cx = W / 2; const Wd = 330; const x0 = cx - Wd / 2; const L = [
      { h: 44, d: (y) => `<path d="M${x0} ${y}h${Wd}v14a30 30 0 0 1-30 30H${x0 + 30}a30 30 0 0 1-30-30z" fill="FILL"/>`, c: p.bun || '#E0A458' },
      { h: 40, d: (y) => `<rect x="${x0 - 8}" y="${y + 2}" width="${Wd + 16}" height="36" rx="18" fill="FILL"/>`, c: p.patty || '#6B3A22' },
      { h: 18, d: (y) => `<path d="M${x0 - 14} ${y}h${Wd + 28}l-40 22l-34-12l-40 16l-44-14l-38 14l-46-16l-40 12z" fill="FILL"/>`, c: p.cheese || '#F6C453' },
      { h: 26, d: (y) => `<path d="M${x0 - 16} ${y + 16}q20 -22 44 -6t44 0 44 0 44 0 44 0 44 0 44 0 44 0q10 8 8 16H${x0 - 16}z" fill="FILL"/>`, c: p.salad || '#5FA84F' },
      { h: 26, d: (y) => `<rect x="${x0 + 4}" y="${y + 2}" width="${Wd - 8}" height="22" rx="11" fill="FILL"/>`, c: p.tomato || '#D9482B' },
      { h: 92, d: (y) => `<path d="M${x0} ${y + 90}v-8C${x0} ${y + 20} ${cx - 70} ${y} ${cx} ${y}s${Wd / 2} 20 ${Wd / 2} 82v8z" fill="FILL"/>` + [[-70, 34], [-20, 20], [40, 26], [84, 44], [-104, 56], [10, 50]].map(([dx, dy]) => `<ellipse cx="${cx + dx}" cy="${y + dy}" rx="8" ry="4" fill="SEED" transform="rotate(-20 ${cx + dx} ${y + dy})"/>`).join(''), c: p.bun || '#E0A458' },
    ];
    const use = L.length; const per = n / use; let y = 344; let s = `<ellipse cx="${cx}" cy="346" rx="${Wd / 2 + 40}" ry="12" fill="#000" opacity="0.16"/>`;
    for (let i = 0; i < use; i++) { const l = L[i]; y -= l.h + 3; const on = k >= Math.round((i + 1) * per); const shape = l.d(y);
      s += on ? shape.replaceAll('FILL', l.c).replaceAll('SEED', '#FBE9C4') : shape.replaceAll('fill="FILL"', `fill="none" stroke="${ghost(p)}" stroke-width="3.500" stroke-dasharray="9 8"`).replaceAll('fill="SEED"', 'fill="none"'); }
    // step dots on the side
    for (let i = 0; i < n; i++) { const yy = 322 - i * (270 / Math.max(1, n - 1)); const on = i < k; s += `<circle cx="${cx + Wd / 2 + 96}" cy="${f(yy)}" r="${on ? 11 : 9}" fill="${on ? p.accent : 'none'}" stroke="${on ? p.accent : ghost(p)}" stroke-width="3.500"/>`; }
    return s;
  },
  // ten nails painted one after the other
  nails(n, k, p) {
    const hs = [150, 214, 238, 218, 132]; const heights = [...hs, ...hs.slice().reverse()]; const fw = 66, gap = 22, mid = 70; const total = 10 * fw + 8 * gap + mid; let x = (W - total) / 2; let s = '';
    for (let i = 0; i < 10; i++) { const h = heights[i]; const top = 350 - h; const on = i < Math.round(k * 10 / n); const skin = p.skin || '#F2CDB4';
      s += `<path d="M${x} 372V${top + fw / 2}a${fw / 2} ${fw / 2} 0 0 1 ${fw} 0V372z" fill="${skin}"/><path d="M${x + 12} ${top + 96}h${fw - 24}" stroke="${mix(skin, '#000000', 0.14)}" stroke-width="3" stroke-linecap="round"/>`;
      const nx = x + 11, nw = fw - 22, ny = top + 10; const nail = `M${nx} ${ny + 58}V${ny + nw / 2}a${nw / 2} ${nw / 2} 0 0 1 ${nw} 0V${ny + 58}q-${nw / 2} 9 -${nw} 0z`;
      s += on ? `<path d="${nail}" fill="${col(p, i)}"/><path d="M${nx + 9} ${ny + 16}v26" stroke="#fff" stroke-opacity="0.55" stroke-width="5" stroke-linecap="round"/>` : `<path d="${nail}" fill="${mix(skin, '#ffffff', 0.55)}" stroke="${mix(skin, '#000000', 0.12)}" stroke-width="2"/>`;
      x += fw + (i === 4 ? mid : gap); }
    return s;
  },
  // weight plates added on a barbell
  plates(n, k, p) {
    const cy = H / 2; const half = Math.ceil(n / 2); let s = `<rect x="70" y="${cy - 9}" width="${W - 140}" height="18" rx="9" fill="${p.bar || '#C9CED6'}"/><rect x="${W / 2 - 150}" y="${cy - 11}" width="300" height="22" rx="6" fill="${p.grip || '#8D95A3'}"/>`;
    for (let x = W / 2 - 140; x < W / 2 + 140; x += 14) s += `<path d="M${x} ${cy - 10}l8 20" stroke="${mix(p.grip || '#8D95A3', '#000000', 0.25)}" stroke-width="2"/>`;
    for (const sd of [-1, 1]) { s += `<rect x="${W / 2 + sd * 190 - 9}" y="${cy - 30}" width="18" height="60" rx="6" fill="${p.bar || '#C9CED6'}"/>`;
      for (let j = 0; j < half; j++) { const idx = j * 2 + (sd > 0 ? 1 : 0); if (idx >= n) continue; const on = idx < k; const hgt = 280 - j * 34, wd = 44; const x = W / 2 + sd * (224 + j * 54) - wd / 2; const tint = col(p, j);
        s += on ? `<rect x="${x}" y="${cy - hgt / 2}" width="${wd}" height="${hgt}" rx="14" fill="${tint}"/><rect x="${x + 8}" y="${cy - hgt / 2 + 12}" width="7" height="${hgt - 24}" rx="3.500" fill="#fff" opacity="0.28"/>` : `<rect x="${x}" y="${cy - hgt / 2}" width="${wd}" height="${hgt}" rx="14" fill="none" stroke="${ghost(p)}" stroke-width="3.500" stroke-dasharray="9 8"/>`; } }
    return s;
  },
  // a tube filling with balls (padel, tennis)
  tube(n, k, p) {
    const r = Math.min(52, (W - 200) / (n * 2 + 0.6)); const len = n * r * 2 + 28; const x0 = (W - len) / 2, cy = H / 2; let s = `<rect x="${f(x0 - 6)}" y="${cy - r - 16}" width="${f(len + 12)}" height="${r * 2 + 32}" rx="${r + 16}" fill="${mix(p.bg, '#ffffff', 0.1)}" stroke="${p.fg}" stroke-opacity="0.75" stroke-width="5"/><rect x="${f(x0 + len - 26)}" y="${cy - r - 22}" width="34" height="${r * 2 + 44}" rx="12" fill="${p.label}"/>`;
    for (let i = 0; i < n; i++) { const cx = x0 + 14 + r + i * r * 2; if (i < k) s += `<circle cx="${f(cx)}" cy="${cy}" r="${r - 4}" fill="${p.ball || '#D7F03C'}"/><path d="M${f(cx - r * 0.72)} ${f(cy - r * 0.5)}q${f(r * 0.5)} ${f(r * 0.5)} 0 ${f(r)}M${f(cx + r * 0.72)} ${f(cy - r * 0.5)}q-${f(r * 0.5)} ${f(r * 0.5)} 0 ${f(r)}" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/><circle cx="${f(cx - r * 0.25)}" cy="${f(cy - r * 0.38)}" r="${f(r * 0.16)}" fill="#fff" opacity="0.4"/>`;
      else s += `<circle cx="${f(cx)}" cy="${cy}" r="${r - 6}" fill="none" stroke="${ghost(p)}" stroke-width="3.500" stroke-dasharray="8 8"/>`; }
    s += `<path d="M${f(x0 + 30)} ${cy - r - 6}h${f(len * 0.5)}" stroke="#fff" stroke-opacity="0.3" stroke-width="6" stroke-linecap="round"/>`;
    return s;
  },
  // a lotus opening petal by petal
  petals(n, k, p) {
    const cx = W / 2, cy = 318; let s = ''; const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => Math.abs(a - (n - 1) / 2) - Math.abs(b - (n - 1) / 2));
    const draw = (i, on) => { const a = -Math.PI / 2 + ((i - (n - 1) / 2) / (n - 1 || 1)) * 2.5; const len = 262 - Math.abs(i - (n - 1) / 2) * 13, wd = 62; const [tx, ty] = pol(cx, cy, len, a); const [lx, ly] = pol(cx, cy, len * 0.55, a - wd / len * 1.25); const [rx, ry] = pol(cx, cy, len * 0.55, a + wd / len * 1.25);
      const d = `M${cx} ${cy}Q${lx} ${ly} ${tx} ${ty}Q${rx} ${ry} ${cx} ${cy}Z`; return on ? `<path d="${d}" fill="url(#pt)" stroke="${p.bg}" stroke-width="3"/><path d="M${cx} ${cy}L${pol(cx, cy, len * 0.8, a)}" stroke="#fff" stroke-opacity="0.3" stroke-width="2.500"/>` : `<path d="${d}" fill="none" stroke="${ghost(p)}" stroke-width="3.200" stroke-dasharray="8 8"/>`; };
    s += `<defs><linearGradient id="pt" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${p.petal2 || mix(p.accent, '#000000', 0.2)}"/><stop offset="1" stop-color="${p.petal || p.accent}"/></linearGradient></defs>`;
    const onSet = new Set(order.slice(0, k)); for (let i = 0; i < n; i++) if (!onSet.has(i)) s += draw(i, false); for (const i of [...onSet].sort((a, b) => Math.abs(b - (n - 1) / 2) - Math.abs(a - (n - 1) / 2))) s += draw(i, true);
    s += `<path d="M${cx - 300} 330q150 -26 300 0t300 0" fill="none" stroke="${p.label}" stroke-opacity="0.6" stroke-width="4" stroke-linecap="round"/><path d="M${cx - 200} 350q100 -18 200 0t200 0" fill="none" stroke="${p.label}" stroke-opacity="0.35" stroke-width="4" stroke-linecap="round"/>`;
    return s;
  },
  // a barber pole that fills with stripes
  pole(n, k, p) {
    const x0 = 150, len = W - 300, cy = H / 2, hh = 92; const fillW = len * (k / n); let s = `<defs><clipPath id="pc"><rect x="${x0}" y="${cy - hh / 2}" width="${len}" height="${hh}" rx="14"/></clipPath><clipPath id="pf"><rect x="${x0}" y="${cy - hh / 2}" width="${f(fillW)}" height="${hh}"/></clipPath><linearGradient id="sh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.5"/><stop offset="0.35" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.28"/></linearGradient></defs>`;
    s += `<g clip-path="url(#pc)"><rect x="${x0}" y="${cy - hh / 2}" width="${len}" height="${hh}" fill="${mix(p.bg, p.fg, 0.14)}"/><g clip-path="url(#pf)"><rect x="${x0}" y="${cy - hh / 2}" width="${len}" height="${hh}" fill="#FBF6EC"/>`;
    for (let x = x0 - 120, i = 0; x < x0 + len + 120; x += 46, i++) s += `<path d="M${x} ${cy + hh / 2 + 4}l${hh + 8} -${hh + 8}" stroke="${i % 2 ? (p.stripe2 || '#1F4E9A') : (p.stripe || '#D2372B')}" stroke-width="16"/>`;
    s += `</g><rect x="${x0}" y="${cy - hh / 2}" width="${len}" height="${hh}" fill="url(#sh)"/></g>`;
    for (let i = 1; i < n; i++) s += `<path d="M${f(x0 + (len * i) / n)} ${cy - hh / 2 - 12}v10" stroke="${i <= k ? p.accent : ghost(p)}" stroke-width="4" stroke-linecap="round"/>`;
    for (const sx of [x0 - 46, x0 + len]) s += `<rect x="${sx}" y="${cy - hh / 2 - 14}" width="46" height="${hh + 28}" rx="12" fill="${p.cap || '#D9DDE3'}"/><rect x="${sx + 8}" y="${cy - hh / 2 - 6}" width="8" height="${hh + 12}" rx="4" fill="#fff" opacity="0.55"/>`;
    s += `<circle cx="${x0 - 76}" cy="${cy}" r="30" fill="${p.cap || '#D9DDE3'}"/><circle cx="${x0 + len + 76}" cy="${cy}" r="30" fill="${p.cap || '#D9DDE3'}"/><circle cx="${x0 - 84}" cy="${cy - 9}" r="8" fill="#fff" opacity="0.6"/><circle cx="${x0 + len + 68}" cy="${cy - 9}" r="8" fill="#fff" opacity="0.6"/>`;
    return s;
  },
  // a cake that grows tier by tier
  tiers(n, k, p) {
    const cx = W / 2; const th = Math.min(62, 268 / n); let s = `<rect x="${cx - 250}" y="336" width="500" height="12" rx="6" fill="${p.label}"/><path d="M${cx - 40} 348h80l16 16h-112z" fill="${p.label}" opacity="0.7"/>`;
    for (let i = 0; i < n; i++) { const wd = 420 - i * (300 / n); const y = 336 - (i + 1) * th; const on = i < k; const tint = col(p, i);
      if (on) { s += `<rect x="${f(cx - wd / 2)}" y="${f(y)}" width="${f(wd)}" height="${f(th)}" rx="12" fill="${tint}"/>`; let d = `M${f(cx - wd / 2)} ${f(y + 12)}V${f(y + 12)}`; const drops = Math.floor(wd / 36); d = `M${f(cx - wd / 2)} ${f(y + 10)}`; for (let j = 0; j < drops; j++) d += `q${f(wd / drops / 2)} ${j % 2 ? 26 : 14} ${f(wd / drops)} 0`; d += `V${f(y)}a0 0 0 0 0 0 0H${f(cx - wd / 2)}z`; s += `<path d="${d}" fill="${p.icing || '#FFF6EE'}"/><rect x="${f(cx - wd / 2)}" y="${f(y)}" width="${f(wd)}" height="12" rx="6" fill="${p.icing || '#FFF6EE'}"/>`; }
      else s += `<rect x="${f(cx - wd / 2)}" y="${f(y + 2)}" width="${f(wd)}" height="${f(th - 4)}" rx="12" fill="none" stroke="${ghost(p)}" stroke-width="3.500" stroke-dasharray="9 8"/>`; }
    const ty = 336 - n * th; const done = k >= n; s += `<rect x="${cx - 5}" y="${f(ty - 34)}" width="10" height="34" rx="4" fill="${done ? p.accent : 'none'}" stroke="${done ? p.accent : ghost(p)}" stroke-width="3"/>` + (done ? `<path d="M${cx} ${f(ty - 62)}c9 10 9 18 0 26c-9-8-9-16 0-26z" fill="#FFC94A"/>` : '');
    return s;
  },
  // a road with a marker that moves on and a gift at the end
  road(n, k, p) {
    const pts = Array.from({ length: n }, (_, i) => { const t = i / (n - 1 || 1); return [110 + t * (W - 220), H / 2 + Math.sin(t * Math.PI * 2.2) * 82]; });
    const path = (arr) => arr.map(([x, y], i) => { if (!i) return `M${f(x)} ${f(y)}`; const [px, py] = arr[i - 1]; const mx = (px + x) / 2; return `C${f(mx)} ${f(py)} ${f(mx)} ${f(y)} ${f(x)} ${f(y)}`; }).join('');
    let s = `<path d="${path(pts)}" fill="none" stroke="${mix(p.bg, p.fg, 0.16)}" stroke-width="34" stroke-linecap="round"/><path d="${path(pts)}" fill="none" stroke="${ghost(p)}" stroke-width="4" stroke-dasharray="12 14" stroke-linecap="round"/>`;
    if (k > 1) s += `<path d="${path(pts.slice(0, k))}" fill="none" stroke="${p.accent}" stroke-width="34" stroke-linecap="round"/><path d="${path(pts.slice(0, k))}" fill="none" stroke="#fff" stroke-opacity="0.55" stroke-width="4" stroke-dasharray="12 14" stroke-linecap="round"/>`;
    pts.forEach(([x, y], i) => { const on = i < k; const last = i === n - 1; if (last) { s += `<g transform="translate(${f(x - 30)} ${f(y - 34)}) scale(2.500)" fill="none" stroke="${on ? p.accent : p.label}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="4" rx="1" fill="${p.bg}"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" fill="${p.bg}"/><path d="M7.500 8a2.500 2.500 0 0 1 0-5A4.800 8 0 0 1 12 8a4.800 8 0 0 1 4.500-5 2.500 2.500 0 0 1 0 5"/></g>`; return; }
      s += `<circle cx="${f(x)}" cy="${f(y)}" r="${on ? 13 : 11}" fill="${on ? '#fff' : p.bg}" stroke="${on ? p.accent : ghost(p)}" stroke-width="4"/>`; });
    if (k > 0 && k < n) { const [x, y] = pts[k - 1]; s += `<path d="M${f(x)} ${f(y - 14)}c-22-26-34-42-34-60a34 34 0 0 1 68 0c0 18-12 34-34 60z" fill="${p.pin || p.fg}"/><circle cx="${f(x)}" cy="${f(y - 74)}" r="14" fill="${p.bg}"/>`; }
    return s;
  },
  // lashes added one by one
  lashes(n, k, p) {
    const cx = W / 2, cy = 120, rx = 330, ry = 150; let s = `<path d="M${cx - rx} ${cy}Q${cx} ${cy + ry * 2} ${cx + rx} ${cy}" fill="none" stroke="${p.fg}" stroke-width="12" stroke-linecap="round"/>`;
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; const x = cx - rx + t * rx * 2; const y = cy + 4 * t * (1 - t) * ry; const a = (t - 0.5) * 1.5; const len = 84 + Math.sin(Math.PI * t) * 44; const dx = Math.sin(a), dy = Math.cos(a); const on = i < k;
      const d = `M${f(x)} ${f(y)}Q${f(x + dx * len * 0.2)} ${f(y + dy * len * 0.78)} ${f(x + dx * len * 1.05)} ${f(y + dy * len * 0.9)}`; s += on ? `<path d="${d}" fill="none" stroke="${p.accent}" stroke-width="12" stroke-linecap="round"/>` : `<path d="${d}" fill="none" stroke="${ghost(p)}" stroke-width="4" stroke-dasharray="7 9" stroke-linecap="round"/>`; }
    s += `<path d="M${cx - rx + 40} ${cy - 62}Q${cx} ${cy - 150} ${cx + rx - 40} ${cy - 62}" fill="none" stroke="${p.label}" stroke-opacity="0.55" stroke-width="16" stroke-linecap="round"/>`;
    return s;
  },
  // the moon from new to full
  moons(n, k, p) {
    const r = Math.min(54, (W - 160) / n / 2 - 8); const step = (W - 160) / n; let s = '';
    for (let i = 0; i < n; i++) { const cx = 80 + step * (i + 0.5), cy = H / 2 - Math.sin((i / (n - 1 || 1)) * Math.PI) * 44 + 22; const on = i < k; const ph = (i + 1) / n; const id = `mm${i}`;
      s += `<defs><clipPath id="${id}"><circle cx="${f(cx)}" cy="${f(cy)}" r="${r}"/></clipPath></defs>`;
      if (on) { s += `<circle cx="${f(cx)}" cy="${f(cy)}" r="${r + 9}" fill="${p.accent}" opacity="0.16"/><circle cx="${f(cx)}" cy="${f(cy)}" r="${r}" fill="${mix(p.bg, p.fg, 0.14)}"/><g clip-path="url(#${id})"><circle cx="${f(cx)}" cy="${f(cy)}" r="${r}" fill="${p.accent}"/><circle cx="${f(cx - r * 2 * ph - (ph >= 1 ? r : 0))}" cy="${f(cy)}" r="${r}" fill="${mix(p.bg, p.fg, 0.14)}"/></g>`; if (ph > 0.5) s += `<circle cx="${f(cx + r * 0.3)}" cy="${f(cy - r * 0.2)}" r="${f(r * 0.14)}" fill="#000" opacity="0.1"/><circle cx="${f(cx + r * 0.45)}" cy="${f(cy + r * 0.35)}" r="${f(r * 0.1)}" fill="#000" opacity="0.1"/>`; }
      else s += `<circle cx="${f(cx)}" cy="${f(cy)}" r="${r - 2}" fill="none" stroke="${ghost(p)}" stroke-width="3.500" stroke-dasharray="8 8"/>`; }
    const rr = rnd(3); for (let i = 0; i < 26; i++) { const x = rr() * W, y = rr() * H, q = 3 + rr() * 6; s += `<path d="M${f(x)} ${f(y - q)}Q${f(x)} ${f(y)} ${f(x + q)} ${f(y)}Q${f(x)} ${f(y)} ${f(x)} ${f(y + q)}Q${f(x)} ${f(y)} ${f(x - q)} ${f(y)}Q${f(x)} ${f(y)} ${f(x)} ${f(y - q)}Z" fill="${p.label}" opacity="${f(0.25 + rr() * 0.4)}"/>`; }
    return s;
  },
};

const cols = (p: Pal): string[] => p.cols || [p.accent];
const col = (p: Pal, i: number): string => cols(p)[i % cols(p).length]!;
const dash = (p: Pal, w = 3.5) => `fill="none" stroke="${ghost(p)}" stroke-width="${w}" stroke-dasharray="9 8" stroke-linecap="round" stroke-linejoin="round"`;
const dark = (c: string, t = 0.25) => mix(c, '#000000', t), lite = (c: string, t = 0.35) => mix(c, '#ffffff', t);
const spark = (x: number, y: number, q: number, c: string, o = 1) => `<path d="M${f(x)} ${f(y - q)}Q${f(x)} ${f(y)} ${f(x + q)} ${f(y)}Q${f(x)} ${f(y)} ${f(x)} ${f(y + q)}Q${f(x)} ${f(y)} ${f(x - q)} ${f(y)}Q${f(x)} ${f(y)} ${f(x)} ${f(y - q)}Z" fill="${c}" opacity="${o}"/>`;

// a vessel (bottle, jar, glass) that fills: shape = { d (closed path), top, bot, x0, x1, deco(level) }
type Vessel = { d: string; top: number; bot: number; x0: number; x1: number; back?: string; front?: string; inside?: (lvl: number) => string };
function vessel(n: number, k: number, p: Pal, sh: Vessel, id: string) {
  const lvl = sh.bot - (sh.bot - sh.top) * (k / n); const liq = p.liquid || p.accent;
  let s = `<defs><clipPath id="v${id}"><path d="${sh.d}"/></clipPath><linearGradient id="vl${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${lite(liq, 0.3)}"/><stop offset="1" stop-color="${liq}"/></linearGradient></defs>`;
  s += (sh.back || '') + `<path d="${sh.d}" fill="${mix(p.bg, p.fg, 0.07)}"/><g clip-path="url(#v${id})">`;
  if (k > 0) { s += `<rect x="${sh.x0 - 10}" y="${f(lvl)}" width="${sh.x1 - sh.x0 + 20}" height="${f(sh.bot - lvl + 30)}" fill="url(#vl${id})"/>`; let w = `M${sh.x0 - 10} ${f(lvl)}`; for (let x = sh.x0 - 10; x < sh.x1 + 10; x += 60) w += 'q15 -10 30 0t30 0'; s += `<path d="${w}v14H${sh.x0 - 10}z" fill="${p.foam || lite(liq, 0.6)}"/>`; s += sh.inside ? sh.inside(lvl) : ''; }
  s += `</g><path d="${sh.d}" fill="none" stroke="${p.fg}" stroke-width="6" stroke-linejoin="round"/>` + (sh.front || '');
  const tx = sh.x1 + 34; for (let i = 1; i <= n; i++) { const y = sh.bot - (sh.bot - sh.top) * (i / n); const on = i <= k; s += `<path d="M${tx} ${f(y)}h${i === n ? 44 : 24}" stroke="${on ? p.accent : ghost(p)}" stroke-width="${on ? 6 : 4}" stroke-linecap="round"/>`; }
  s += spark(tx + 62, sh.top, 13, k >= n ? p.accent : ghost(p));
  for (let i = 0; i < n; i++) { const x = sh.x0 - 78 - (i % 2) * 50, y = sh.bot - 14 - i * ((sh.bot - sh.top - 10) / n); s += spark(x, y, i < k ? 17 : 12, i < k ? p.accent : ghost(p)); }
  return s;
}

const STYLES2: Record<string, Fn> = {
  // perfume bottle
  bottle(n, k, p) { const cx = W / 2 - 20; const d = `M${cx - 96} 126q0 -20 20 -20h152q20 0 20 20v186q0 22 -22 22h-148q-22 0 -22 -22z`;
    return vessel(n, k, p, { d, top: 122, bot: 330, x0: cx - 96, x1: cx + 96, back: `<rect x="${cx - 30}" y="70" width="60" height="38" rx="6" fill="${p.label}"/><rect x="${cx - 44}" y="24" width="88" height="50" rx="12" fill="${p.cap || p.fg}"/><rect x="${cx - 34}" y="32" width="10" height="34" rx="5" fill="#fff" opacity="0.35"/>`, front: `<path d="M${cx - 72} 140v150" stroke="#fff" stroke-opacity="0.35" stroke-width="8" stroke-linecap="round"/><rect x="${cx - 46}" y="196" width="92" height="58" rx="6" fill="${p.bg}" opacity="0.85"/><path d="M${cx - 26} 216h52M${cx - 16} 234h32" stroke="${p.label}" stroke-width="5" stroke-linecap="round"/>` }, 'b'); },
  // a jar (coffee beans, honey, sweets)
  jar(n, k, p) { const cx = W / 2 - 20; const d = `M${cx - 84} 92h168q0 26 26 40v176q0 26 -26 26h-168q-26 0 -26 -26v-176q26 -14 26 -40z`; const r = rnd(4);
    return vessel(n, k, p, { d, top: 112, bot: 330, x0: cx - 110, x1: cx + 110, back: `<rect x="${cx - 96}" y="40" width="192" height="52" rx="12" fill="${p.cap || p.label}"/><path d="M${cx - 96} 66h192" stroke="${dark(p.cap || p.label, 0.2)}" stroke-width="4"/>`,
      inside: (lvl) => Array.from({ length: 70 }, () => { const x = cx - 104 + r() * 208, y = lvl + 18 + r() * (330 - lvl); return y > 326 ? '' : `<ellipse cx="${f(x)}" cy="${f(y)}" rx="13" ry="9" fill="${p.bean || dark(p.accent, 0.35)}" transform="rotate(${f(r() * 180)} ${f(x)} ${f(y)})"/>`; }).join(''),
      front: `<path d="M${cx - 86} 150v140" stroke="#fff" stroke-opacity="0.3" stroke-width="8" stroke-linecap="round"/>` }, 'j'); },
  // Tunisian tea glass with mint
  tea(n, k, p) { const cx = W / 2 - 20; const d = `M${cx - 82} 60q10 70 -6 120q-10 34 0 78q8 40 8 66q0 12 12 12h136q12 0 12 -12q0 -26 8 -66q10 -44 0 -78q-16 -50 -6 -120z`;
    return vessel(n, k, p, { d, top: 84, bot: 330, x0: cx - 96, x1: cx + 96, front: `<path d="M${cx - 62} 84q8 60 -8 100" fill="none" stroke="#fff" stroke-opacity="0.35" stroke-width="7" stroke-linecap="round"/><g transform="translate(${cx + 30} 52)"><path d="M0 40q-34 -8 -40 -44q36 2 40 44zM0 40q30 -14 30 -52q-34 10 -30 52zM0 40q-6 -40 -16 -62" fill="${p.leaf || '#4FA35A'}" stroke="${dark(p.leaf || '#4FA35A')}" stroke-width="2.500"/></g>` }, 't'); },
  // protein shaker
  shaker(n, k, p) { const cx = W / 2 - 20; const d = `M${cx - 78} 110h156l-12 208q-1 18 -19 18h-94q-18 0 -19 -18z`;
    return vessel(n, k, p, { d, top: 126, bot: 332, x0: cx - 78, x1: cx + 78, back: `<path d="M${cx - 84} 110h168v-34q0 -14 -14 -14h-140q-14 0 -14 14z" fill="${p.cap || p.fg}"/><rect x="${cx - 26}" y="28" width="52" height="36" rx="10" fill="${p.label}"/>`, front: `<path d="M${cx - 56} 136l8 170" stroke="#fff" stroke-opacity="0.3" stroke-width="8" stroke-linecap="round"/>` }, 's'); },
  // nail polish bottle
  polish(n, k, p) { const cx = W / 2 - 20; const d = `M${cx - 70} 176q0 -30 30 -30h80q30 0 30 30v130q0 30 -30 30h-80q-30 0 -30 -30z`;
    return vessel(n, k, p, { d, top: 160, bot: 332, x0: cx - 70, x1: cx + 70, back: `<path d="M${cx - 30} 146v-106q0 -14 14 -14h32q14 0 14 14v106z" fill="${p.cap || p.fg}"/><rect x="${cx - 20}" y="36" width="8" height="96" rx="4" fill="#fff" opacity="0.3"/>`, front: `<path d="M${cx - 48} 184v110" stroke="#fff" stroke-opacity="0.4" stroke-width="8" stroke-linecap="round"/>` }, 'p'); },
  // ice-cream scoops piling up in a cup
  scoops(n, k, p) { let b = 1; while ((b * (b + 1)) / 2 < n) b++; const r = b >= 4 ? 40 : 46; const cx = W / 2; let s = ''; const pos = []; for (let row = 0; row < b; row++) for (let i = 0; i < b - row; i++) pos.push([cx + (i - (b - row - 1) / 2) * r * 1.72, 262 - row * r * 1.42]);
    pos.slice(0, n).forEach(([x, y], i) => { s = (i < k ? `<circle cx="${f(x)}" cy="${f(y)}" r="${r}" fill="${col(p, i)}"/><path d="M${f(x - r)} ${f(y + 6)}q${f(r / 3)} 16 ${f(r * 0.66)} 0t${f(r * 0.66)} 0 ${f(r * 0.66)} 0" fill="none" stroke="${dark(col(p, i), 0.14)}" stroke-width="5" stroke-linecap="round"/><ellipse cx="${f(x - r * 0.3)}" cy="${f(y - r * 0.4)}" rx="${f(r * 0.3)}" ry="${f(r * 0.18)}" fill="#fff" opacity="0.4" transform="rotate(-30 ${f(x - r * 0.3)} ${f(y - r * 0.4)})"/>` : `<circle cx="${f(x)}" cy="${f(y)}" r="${r - 3}" ${dash(p)}/>`) + s; });
    const bw = b * r * 0.95 + 40; s += `<path d="M${cx - bw} 274h${bw * 2}q0 60 -${f(bw - 50)} 66h-100q-${f(bw - 50)} -6 -${f(bw - 50)} -66z" fill="${p.cup || p.fg}"/><path d="M${cx - bw + 20} 290h${bw * 2 - 40}" stroke="${p.bg}" stroke-opacity="0.3" stroke-width="6" stroke-linecap="round"/><rect x="${cx - 70}" y="338" width="140" height="14" rx="7" fill="${p.cup || p.fg}"/>`; return s; },
  // pieces threaded on a skewer
  skewer(n, k, p) { const x0 = 150, x1 = W - 150, cy = H / 2; const step = (x1 - x0 - 120) / n; let s = `<path d="M${x0 - 60} ${cy}H${x1 + 30}" stroke="${p.stick || '#D8B98A'}" stroke-width="9" stroke-linecap="round"/><path d="M${x1 + 30} ${cy}l40 0" stroke="${p.stick || '#D8B98A'}" stroke-width="4" stroke-linecap="round"/><circle cx="${x0 - 74}" cy="${cy}" r="16" fill="none" stroke="${p.stick || '#D8B98A'}" stroke-width="8"/>`;
    for (let i = 0; i < n; i++) { const x = x0 + 30 + step * (i + 0.5); const on = i < k; const t = i % 4; const c = col(p, t); const w = Math.min(step - 14, 88), h = [118, 96, 104, 86][t];
      if (!on) { s += `<rect x="${f(x - w / 2)}" y="${cy - h / 2}" width="${f(w)}" height="${h}" rx="${t % 2 ? h / 2 : 18}" ${dash(p)}/>`; continue; }
      s += `<rect x="${f(x - w / 2)}" y="${cy - h / 2}" width="${f(w)}" height="${h}" rx="${t % 2 ? h / 2 : 18}" fill="${c}"/><rect x="${f(x - w / 2 + 8)}" y="${cy - h / 2 + 10}" width="9" height="${h - 20}" rx="4.500" fill="#fff" opacity="0.28"/>`;
      if (t % 2 === 0) s += `<path d="M${f(x - w / 4)} ${cy - h / 2 + 14}v${h - 28}M${f(x + w / 4)} ${cy - h / 2 + 14}v${h - 28}" stroke="${dark(c, 0.3)}" stroke-width="5" stroke-linecap="round" opacity="0.6"/>`; }
    return s; },
  // sushi on a board
  sushi(n, k, p) { const rows = n <= 6 ? 1 : 2, per = Math.ceil(n / rows); const r = rows === 1 ? 62 : 52; const gap = 26; const bw = per * (r * 2 + gap) + 50; let s = `<rect x="${f(W / 2 - bw / 2)}" y="${rows === 1 ? 98 : 40}" width="${f(bw)}" height="${rows === 1 ? 180 : 276}" rx="26" fill="${p.board || '#C99A63'}"/><rect x="${f(W / 2 - bw / 2 + 60)}" y="${rows === 1 ? 278 : 316}" width="56" height="20" rx="6" fill="${dark(p.board || '#C99A63')}"/><rect x="${f(W / 2 + bw / 2 - 116)}" y="${rows === 1 ? 278 : 316}" width="56" height="20" rx="6" fill="${dark(p.board || '#C99A63')}"/>`;
    for (let i = 0; i < n; i++) { const row = Math.floor(i / per), inRow = row === rows - 1 ? n - per * (rows - 1) : per; const x = W / 2 + ((i % per) - (inRow - 1) / 2) * (r * 2 + gap), y = rows === 1 ? 188 : 112 + row * (r * 2 + 28); const on = i < k;
      s += on ? `<circle cx="${f(x)}" cy="${y}" r="${r}" fill="#1E2A26"/><circle cx="${f(x)}" cy="${y}" r="${r - 9}" fill="#FBF8F0"/><circle cx="${f(x)}" cy="${y}" r="${f(r * 0.42)}" fill="${col(p, i)}"/><circle cx="${f(x - r * 0.14)}" cy="${f(y - r * 0.14)}" r="${f(r * 0.12)}" fill="#fff" opacity="0.5"/>` : `<circle cx="${f(x)}" cy="${y}" r="${r - 4}" fill="none" stroke="${dark(p.board || '#C99A63', 0.3)}" stroke-width="3.500" stroke-dasharray="9 8"/>`; }
    return s; },
  // a round table, one plate served per visit
  table(n, k, p) { const cx = W / 2, cy = H / 2; const R = 150; let s = `<ellipse cx="${cx}" cy="${cy + 8}" rx="${R * 2.300}" ry="${R + 16}" fill="#000" opacity="0.12"/><rect x="${cx - R * 2.300}" y="${cy - R - 8}" width="${R * 4.600}" height="${R * 2 + 16}" rx="${R + 8}" fill="${p.table || mix(p.bg, p.fg, 0.14)}"/>`;
    const per = Math.ceil(n / 2); const pr = Math.min(64, (R * 4.2) / per / 2 - 6);
    for (let i = 0; i < n; i++) { const row = Math.floor(i / per), inRow = row ? n - per : per; const x = cx + ((i % per) - (inRow - 1) / 2) * (pr * 2 + 14), y = cy + (row ? 1 : -1) * (pr + 8); const on = i < k;
      s += on ? `<circle cx="${f(x)}" cy="${f(y)}" r="${pr}" fill="#FDFBF6"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(pr * 0.72)}" fill="none" stroke="${mix('#FDFBF6', '#000000', 0.1)}" stroke-width="3"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(pr * 0.5)}" fill="${col(p, i)}"/><circle cx="${f(x - pr * 0.16)}" cy="${f(y - pr * 0.12)}" r="${f(pr * 0.16)}" fill="${lite(col(p, i + 1), 0.2)}"/><circle cx="${f(x + pr * 0.18)}" cy="${f(y + pr * 0.14)}" r="${f(pr * 0.12)}" fill="${lite(col(p, i + 2), 0.3)}"/>` : `<circle cx="${f(x)}" cy="${f(y)}" r="${pr - 3}" ${dash(p)}/>`; }
    return s; },
  // a bouquet, one flower blooms per visit
  bouquet(n, k, p) { const cx = W / 2, by = 300; let s = ''; const heads = [];
    for (let i = 0; i < n; i++) { const t = n === 1 ? 0.5 : i / (n - 1 || 1); const a = -Math.PI / 2 + (t - 0.5) * 2.300; const len = 200 + (i % 2) * 42 - Math.abs(t - 0.5) * 60; const x = cx + Math.cos(a) * len * 1.500, y = by + Math.sin(a) * len; heads.push([x, y, i]); s += `<path d="M${cx} ${by}Q${f(cx + (x - cx) * 0.35)} ${f(y + 70)} ${f(x)} ${f(y)}" fill="none" stroke="${p.stem || '#4E9A5B'}" stroke-width="5" stroke-linecap="round"/>`; }
    for (const [x, y, i] of heads) { if (i >= k) { s += `<circle cx="${f(x)}" cy="${f(y)}" r="30" fill="${p.bg}"/><circle cx="${f(x)}" cy="${f(y)}" r="30" ${dash(p)}/>`; continue; } const c = col(p, i); for (let j = 0; j < 6; j++) { const a = (j / 6) * Math.PI * 2; s += `<circle cx="${f(x + Math.cos(a) * 20)}" cy="${f(y + Math.sin(a) * 20)}" r="17" fill="${c}"/>`; } s += `<circle cx="${f(x)}" cy="${f(y)}" r="13" fill="${p.heart || '#FFD166'}"/>`; }
    s += `<path d="M${cx - 62} ${by - 26}l124 0l-26 92h-72z" fill="${p.wrap || p.fg}"/><path d="M${cx - 50} ${by + 4}h100" stroke="${p.accent}" stroke-width="10" stroke-linecap="round"/>`; return s; },
  // a blister pack of capsules
  blister(n, k, p) { const rows = n <= 5 ? 1 : 2, per = Math.ceil(n / rows); const cw = 104, ch = rows === 1 ? 150 : 118; const bw = per * (cw + 22) + 44, bh = rows * (ch + 22) + 40; const x0 = W / 2 - bw / 2, y0 = H / 2 - bh / 2;
    let s = `<rect x="${f(x0)}" y="${f(y0 + 6)}" width="${f(bw)}" height="${f(bh)}" rx="26" fill="#000" opacity="0.15"/><rect x="${f(x0)}" y="${f(y0)}" width="${f(bw)}" height="${f(bh)}" rx="26" fill="${p.foil || '#DDE2E8'}"/><rect x="${f(x0 + 10)}" y="${f(y0 + 10)}" width="${f(bw - 20)}" height="${f(bh - 20)}" rx="18" fill="none" stroke="#fff" stroke-opacity="0.7" stroke-width="2.500" stroke-dasharray="3 7"/>`;
    for (let i = 0; i < n; i++) { const row = Math.floor(i / per), inRow = row === rows - 1 ? n - per * (rows - 1) : per; const x = W / 2 + ((i % per) - (inRow - 1) / 2) * (cw + 22), y = y0 + 20 + ch / 2 + row * (ch + 22) + 11; const on = i < k; const pw = 44, ph = ch - 26;
      s += `<rect x="${f(x - cw / 2)}" y="${f(y - ch / 2)}" width="${cw}" height="${ch}" rx="24" fill="${mix(p.foil || '#DDE2E8', '#000000', 0.08)}"/>`;
      if (on) s += `<rect x="${f(x - pw / 2)}" y="${f(y - ph / 2)}" width="${pw}" height="${ph}" rx="${pw / 2}" fill="#FBFBFD"/><path d="M${f(x - pw / 2)} ${f(y)}v${f(-ph / 2 + pw / 2)}a${pw / 2} ${pw / 2} 0 0 1 ${pw} 0v${f(ph / 2 - pw / 2)}z" fill="${col(p, i)}"/><rect x="${f(x - pw / 2 + 8)}" y="${f(y - ph / 2 + 16)}" width="7" height="${f(ph - 32)}" rx="3.500" fill="#fff" opacity="0.45"/>`;
      else s += `<path d="M${f(x - 22)} ${f(y - 16)}l44 32M${f(x + 22)} ${f(y - 16)}l-44 32" stroke="${mix(p.foil || '#DDE2E8', '#000000', 0.22)}" stroke-width="3" stroke-linecap="round"/>`; }
    return s; },
  // clothes on a rail
  hangers(n, k, p) { const x0 = 90, x1 = W - 90; const step = (x1 - x0) / n; let s = `<path d="M${x0 - 30} 52H${x1 + 30}" stroke="${p.rail || p.label}" stroke-width="10" stroke-linecap="round"/><path d="M${x0 - 10} 52v290M${x1 + 10} 52v290" stroke="${p.rail || p.label}" stroke-width="8" stroke-linecap="round" opacity="0.5"/>`;
    for (let i = 0; i < n; i++) { const x = x0 + step * (i + 0.5); const on = i < k; const w = Math.min(step - 12, 100) / 2; const c = col(p, i); const hook = `<path d="M${f(x)} 96v-22a11 11 0 1 0 -11 -11" fill="none" stroke="${on ? p.fg : ghost(p)}" stroke-width="4.500" stroke-linecap="round"/>`;
      if (!on) { s += hook + `<path d="M${f(x)} 96l${f(w)} 34h${f(-w * 2)}z" ${dash(p)}/>`; continue; }
      const dress = i % 3 === 1; s += hook + (dress ? `<path d="M${f(x - w * 0.5)} 100q${f(w * 0.5)} 26 ${f(w)} 0l${f(w * 0.2)} 70l${f(w * 0.36)} 130h${f(-w * 2.120)}l${f(w * 0.36)} -130z" fill="${c}"/><path d="M${f(x - w * 0.7)} 170h${f(w * 1.400)}" stroke="${dark(c, 0.2)}" stroke-width="6"/>` : `<path d="M${f(x - w * 0.36)} 100q${f(w * 0.36)} 24 ${f(w * 0.72)} 0l${f(w * 0.64)} 26l${f(-w * 0.2)} 46l${f(-w * 0.28)} -10v${i % 3 ? 130 : 110}h${f(-w * 1.520)}v-${i % 3 ? 130 : 110}l${f(-w * 0.28)} 10l${f(-w * 0.2)} -46z" fill="${c}"/>`) + `<path d="M${f(x - w * 0.3)} 150v${dress ? 120 : 80}" stroke="#fff" stroke-opacity="0.25" stroke-width="6" stroke-linecap="round"/>`; }
    return s; },
  // books on a shelf
  books(n, k, p) { const bw = Math.min(84, (W - 240) / n - 8); const total = n * (bw + 8); const x0 = W / 2 - total / 2; const base = 312; let s = `<rect x="${f(x0 - 50)}" y="${base}" width="${f(total + 100)}" height="16" rx="6" fill="${p.shelf || p.label}"/><rect x="${f(x0 - 30)}" y="${base + 16}" width="14" height="28" fill="${p.shelf || p.label}" opacity="0.6"/><rect x="${f(x0 + total + 16)}" y="${base + 16}" width="14" height="28" fill="${p.shelf || p.label}" opacity="0.6"/>`;
    const hs = [230, 262, 204, 248, 220, 270, 196, 240, 256, 212, 236, 226];
    for (let i = 0; i < n; i++) { const x = x0 + i * (bw + 8) + 4, h = hs[i % hs.length], y = base - h; const on = i < k; const c = col(p, i);
      s += on ? `<rect x="${f(x)}" y="${y}" width="${f(bw)}" height="${h}" rx="7" fill="${c}"/><rect x="${f(x)}" y="${y + 22}" width="${f(bw)}" height="10" fill="${lite(c, 0.45)}"/><rect x="${f(x)}" y="${y + h - 40}" width="${f(bw)}" height="10" fill="${lite(c, 0.45)}"/><rect x="${f(x + bw / 2 - 5)}" y="${y + 56}" width="10" height="${h - 120}" rx="5" fill="${dark(c, 0.22)}"/><rect x="${f(x + 6)}" y="${y + 6}" width="6" height="${h - 12}" rx="3" fill="#fff" opacity="0.2"/>` : `<rect x="${f(x + 2)}" y="${y + 2}" width="${f(bw - 4)}" height="${h - 4}" rx="7" ${dash(p)}/>`; }
    return s; },
  // paw prints walking to a bowl
  paws(n, k, p) { let s = ''; const x0 = 110, x1 = W - 200; for (let i = 0; i < n; i++) { const t = i / (n - 1 || 1); const x = x0 + t * (x1 - x0), y = H / 2 + (i % 2 ? 52 : -52) + Math.sin(t * 3.14) * -10; const on = i < k; const rot = (i % 2 ? 78 : 102); const c = on ? `fill="${col(p, 0)}"` : dash(p, 3);
      s += `<g transform="translate(${f(x)} ${f(y)}) rotate(${rot}) scale(${on ? 1.150 : 1})"><ellipse cx="0" cy="12" rx="23" ry="19" ${c}/><ellipse cx="-27" cy="-9" rx="9.500" ry="12" ${c} transform="rotate(-24 -27 -9)"/><ellipse cx="-10" cy="-24" rx="9.500" ry="13" ${c}/><ellipse cx="10" cy="-24" rx="9.500" ry="13" ${c}/><ellipse cx="27" cy="-9" rx="9.500" ry="12" ${c} transform="rotate(24 27 -9)"/></g>`; }
    const bx = W - 110, done = k >= n; s += `<path d="M${bx - 62} ${H / 2 - 4}h124l-14 62q-2 10 -12 10h-72q-10 0 -12 -10z" fill="${done ? p.accent : 'none'}" stroke="${done ? p.accent : p.label}" stroke-width="5" stroke-linejoin="round"/><path d="M${bx - 26} ${H / 2 - 30}a13 13 0 1 1 10 -22h32a13 13 0 1 1 10 22a13 13 0 1 1 -10 22h-32a13 13 0 1 1 -10 -22z" fill="${done ? p.fg : 'none'}" stroke="${done ? p.fg : p.label}" stroke-width="4" transform="translate(0 -26)"/>`; return s; },
  // balancing stones
  stones(n, k, p) { const cx = W / 2; const hh = Math.min(40, 292 / n); let y = 336; let s = `<ellipse cx="${cx}" cy="340" rx="330" ry="13" fill="${p.label}" opacity="0.3"/>`; const r = rnd(12);
    for (let i = 0; i < n; i++) { const w = 300 - i * (210 / n) + (r() - 0.5) * 24; const off = (r() - 0.5) * 22; y -= hh; const on = i < k; const c = col(p, i);
      s += on ? `<rect x="${f(cx - w / 2 + off)}" y="${f(y + 1)}" width="${f(w)}" height="${f(hh - 2)}" rx="${f(hh / 2)}" fill="${c}"/><rect x="${f(cx - w / 2 + off + 18)}" y="${f(y + 7)}" width="${f(w * 0.36)}" height="5" rx="2.500" fill="#fff" opacity="0.35"/>` : `<rect x="${f(cx - w / 2 + off)}" y="${f(y + 2)}" width="${f(w)}" height="${f(hh - 4)}" rx="${f(hh / 2)}" ${dash(p, 3)}/>`; }
    for (const sd of [-1, 1]) s += `<path d="M${cx + sd * 250} 338q${sd * 6} -90 ${sd * 60} -120M${cx + sd * 250} 338q${sd * 30} -60 ${sd * 96} -64M${cx + sd * 250} 338q${-sd * 4} -70 ${sd * 16} -150" fill="none" stroke="${p.leaf || p.label}" stroke-width="5" stroke-linecap="round" opacity="0.7"/>`; return s; },
  // steps up to a trophy
  stairs(n, k, p) { const x0 = 130, sw = (W - 330) / n, base = 338, sh = 250 / n; let s = '';
    for (let i = 0; i < n; i++) { const x = x0 + i * sw, h = sh * (i + 1); const on = i < k; s += on ? `<rect x="${f(x)}" y="${f(base - h)}" width="${f(sw - 6)}" height="${f(h)}" rx="8" fill="${mix(p.accent, p.bg, 0.5 - (i / n) * 0.5)}"/><rect x="${f(x)}" y="${f(base - h)}" width="${f(sw - 6)}" height="9" rx="4.500" fill="${lite(p.accent, 0.4)}"/>` : `<rect x="${f(x + 2)}" y="${f(base - h + 2)}" width="${f(sw - 10)}" height="${f(h - 4)}" rx="8" ${dash(p, 3)}/>`; }
    if (k > 0) { const x = x0 + (k - 1) * sw + sw / 2 - 3, y = base - sh * k; s += `<path d="M${f(x)} ${f(y)}v-54" stroke="${p.fg}" stroke-width="5" stroke-linecap="round"/><path d="M${f(x)} ${f(y - 54)}l36 12l-36 14z" fill="${p.fg}"/>`; }
    const tx = x0 + n * sw + 64, ty = 70, done = k >= n, c = done ? p.accent : ghost(p); s += `<g fill="none" stroke="${c}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><path d="M${tx - 36} ${ty}h72v36a36 36 0 0 1 -72 0z" ${done ? `fill="${p.accent}"` : ''}/><path d="M${tx - 36} ${ty + 12}h-20q0 34 26 40M${tx + 36} ${ty + 12}h20q0 34 -26 40M${tx} ${ty + 72}v26M${tx - 26} ${ty + 100}h52"/></g>`; return s; },
  // string lights
  garland(n, k, p) { let s = ''; const pts = []; const x0 = 60, x1 = W - 60; for (let i = 0; i <= 60; i++) { const t = i / 60; pts.push([x0 + t * (x1 - x0), 70 + Math.sin(t * Math.PI) * 60 + Math.sin(t * Math.PI * 4) * 16]); }
    s += `<path d="${pts.map(([x, y], i) => `${i ? 'L' : 'M'}${f(x)} ${f(y)}`).join('')}" fill="none" stroke="${p.wire || p.label}" stroke-width="4.500" stroke-linecap="round"/>`;
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; const [x, y] = pts[Math.round(t * 60)]; const on = i < k; const c = col(p, i); const by = y + 20;
      s += `<rect x="${f(x - 11)}" y="${f(y - 2)}" width="22" height="22" rx="5" fill="${p.wire || p.label}"/>`;
      s += on ? `<circle cx="${f(x)}" cy="${f(by + 52)}" r="72" fill="${c}" opacity="0.14"/><path d="M${f(x - 12)} ${f(by)}h24q26 26 26 54a38 38 0 0 1 -76 0q0 -28 26 -54z" fill="${c}"/><path d="M${f(x - 16)} ${f(by + 40)}q0 -14 10 -24" fill="none" stroke="#fff" stroke-opacity="0.6" stroke-width="6" stroke-linecap="round"/>` : `<path d="M${f(x - 12)} ${f(by)}h24q26 26 26 54a38 38 0 0 1 -76 0q0 -28 26 -54z" ${dash(p, 3)}/>`; }
    return s; },
  // a battery charging
  battery(n, k, p) { const bw = 720, bh = 190, x0 = W / 2 - bw / 2 - 16, y0 = H / 2 - bh / 2; const cw = (bw - 36) / n; let s = `<rect x="${x0}" y="${y0}" width="${bw}" height="${bh}" rx="34" fill="none" stroke="${p.fg}" stroke-width="8"/><rect x="${x0 + bw + 8}" y="${H / 2 - 40}" width="28" height="80" rx="12" fill="${p.fg}"/>`;
    for (let i = 0; i < n; i++) { const x = x0 + 20 + i * cw; const on = i < k; s += on ? `<rect x="${f(x)}" y="${y0 + 20}" width="${f(cw - 8)}" height="${bh - 40}" rx="14" fill="${mix(p.accent, cols(p)[1] || p.accent, i / n)}"/><rect x="${f(x + 7)}" y="${y0 + 30}" width="6" height="${bh - 60}" rx="3" fill="#fff" opacity="0.3"/>` : `<rect x="${f(x)}" y="${y0 + 20}" width="${f(cw - 8)}" height="${bh - 40}" rx="14" fill="${mix(p.bg, p.fg, 0.09)}"/>`; }
    const bx = x0 + 20 + Math.max(0, k - 0.5) * cw - 4; if (k > 0) s += `<path d="M${f(bx + 10)} ${H / 2 - 40}l-30 46h26l-12 36l34 -50h-26z" fill="${p.bg}" opacity="0.85"/>`; return s; },
  // a dial with a needle
  gauge(n, k, p) { const cx = W / 2, cy = 326, R = 268; let s = ''; const A = (i) => Math.PI + (i / n) * Math.PI; const P = (r, a) => `${f(cx + Math.cos(a) * r)} ${f(cy + Math.sin(a) * r)}`;
    for (let i = 0; i < n; i++) { const a0 = A(i) + 0.02, a1 = A(i + 1) - 0.02; const on = i < k; s += `<path d="M${P(R, a0)}A${R} ${R} 0 0 1 ${P(R, a1)}L${P(R - 54, a1)}A${R - 54} ${R - 54} 0 0 0 ${P(R - 54, a0)}Z" fill="${on ? mix(p.accent, cols(p)[1] || p.accent, i / n) : mix(p.bg, p.fg, 0.12)}"/>`; }
    for (let i = 0; i <= n; i++) s += `<path d="M${P(R - 68, A(i))}L${P(R - 86, A(i))}" stroke="${p.label}" stroke-width="4" stroke-linecap="round" opacity="0.7"/>`;
    const a = A(Math.max(0.15, k - 0.5)); s += `<path d="M${P(R - 96, a)}L${P(16, a + 1.57)}L${P(16, a - 1.57)}Z" fill="${p.fg}"/><circle cx="${cx}" cy="${cy}" r="30" fill="${p.fg}"/><circle cx="${cx}" cy="${cy}" r="11" fill="${p.bg}"/>`; return s; },
  // stars joining into a constellation
  constellation(n, k, p) { const r = rnd(p.seed || 21); const pts = Array.from({ length: n }, (_, i) => [110 + (i / (n - 1 || 1)) * (W - 220), 80 + r() * 210]); let s = '';
    for (let i = 0; i < 40; i++) s += `<circle cx="${f(r() * W)}" cy="${f(r() * H)}" r="${f(1 + r() * 2.200)}" fill="${p.label}" opacity="${f(0.2 + r() * 0.5)}"/>`;
    for (let i = 1; i < n; i++) { const on = i < k; s += `<path d="M${f(pts[i - 1][0])} ${f(pts[i - 1][1])}L${f(pts[i][0])} ${f(pts[i][1])}" stroke="${on ? p.accent : ghost(p)}" stroke-width="${on ? 4 : 2.500}" ${on ? '' : 'stroke-dasharray="5 10"'} stroke-linecap="round" opacity="${on ? 0.8 : 1}"/>`; }
    pts.forEach(([x, y], i) => { const on = i < k; s += on ? `<circle cx="${f(x)}" cy="${f(y)}" r="44" fill="${p.accent}" opacity="0.14"/>` + spark(x, y, 34, p.accent) + `<circle cx="${f(x)}" cy="${f(y)}" r="6" fill="#fff"/>` : `<circle cx="${f(x)}" cy="${f(y)}" r="12" fill="${p.bg}" stroke="${ghost(p)}" stroke-width="3"/>`; }); return s; },
  // honeycomb cells filling with honey
  honeycomb(n, k, p) { const rows = n <= 5 ? 1 : 2, per = Math.ceil(n / rows); const R = rows === 1 ? 92 : 78; const hw = R * 0.866; let s = '';
    for (let i = 0; i < n; i++) { const row = Math.floor(i / per); const x = W / 2 + ((i % per) - (per - 1) / 2) * hw * 2 + (rows === 2 ? (row ? hw / 2 : -hw / 2) : 0), y = H / 2 + (rows === 2 ? (row ? R * 0.75 : -R * 0.75) : 0); const on = i < k; const d = Array.from({ length: 6 }, (_, j) => { const a = Math.PI / 6 + (j * Math.PI) / 3; return `${j ? 'L' : 'M'}${f(x + Math.cos(a) * (R - 6))} ${f(y + Math.sin(a) * (R - 6))}`; }).join('') + 'Z';
      s += on ? `<path d="${d}" fill="${col(p, 0)}" stroke="${dark(col(p, 0), 0.18)}" stroke-width="5" stroke-linejoin="round"/><path d="M${f(x - R * 0.36)} ${f(y - R * 0.3)}q${f(R * 0.14)} -${f(R * 0.2)} ${f(R * 0.4)} -${f(R * 0.22)}" fill="none" stroke="#fff" stroke-opacity="0.6" stroke-width="7" stroke-linecap="round"/>` : `<path d="${d}" ${dash(p, 3)}/>`; }
    return s; },
  // a comb whose teeth colour in
  comb(n, k, p) { const x0 = 150, x1 = W - 150, y0 = 96; const tw = (x1 - x0 - 40) / n; let s = `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="78" rx="24" fill="${p.handle || p.fg}"/><rect x="${x0 + 22}" y="${y0 + 14}" width="${x1 - x0 - 44}" height="8" rx="4" fill="${p.bg}" opacity="0.25"/>`;
    for (let i = 0; i < n; i++) { const x = x0 + 20 + i * tw; const on = i < k; const w = tw * 0.46, xx = x + (tw - w) / 2; s += on ? `<path d="M${f(xx)} ${y0 + 60}h${f(w)}v150q0 ${f(w / 2)} -${f(w / 2)} ${f(w / 2 + 14)}q-${f(w / 2)} -14 -${f(w / 2)} -${f(w / 2 + 14)}z" fill="${col(p, 0)}"/><rect x="${f(xx + 6)}" y="${y0 + 84}" width="5" height="120" rx="2.500" fill="#fff" opacity="0.35"/>` : `<path d="M${f(xx)} ${y0 + 80}h${f(w)}v130q0 ${f(w / 2)} -${f(w / 2)} ${f(w / 2 + 14)}q-${f(w / 2)} -14 -${f(w / 2)} -${f(w / 2 + 14)}z" ${dash(p, 3)}/>`; }
    return s; },
  // a ring that closes around the gift
  ring(n, k, p) { const cx = W / 2, cy = H / 2, R = 144; let s = ''; const P = (r, a) => `${f(cx + Math.cos(a) * r)} ${f(cy + Math.sin(a) * r)}`;
    for (let i = 0; i < n; i++) { const a0 = -Math.PI / 2 + (i / n) * Math.PI * 2 + 0.035, a1 = -Math.PI / 2 + ((i + 1) / n) * Math.PI * 2 - 0.035; const on = i < k; s += `<path d="M${P(R, a0)}A${R} ${R} 0 0 1 ${P(R, a1)}" fill="none" stroke="${on ? mix(p.accent, cols(p)[1] || p.accent, i / n) : mix(p.bg, p.fg, 0.14)}" stroke-width="30" stroke-linecap="round"/>`; }
    const done = k >= n, c = done ? p.accent : p.label; s += `<g transform="translate(${cx - 60} ${cy - 64}) scale(5)" fill="none" stroke="${c}" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.500 8a2.500 2.500 0 0 1 0-5A4.800 8 0 0 1 12 8a4.800 8 0 0 1 4.500-5 2.500 2.500 0 0 1 0 5"/></g>`;
    for (const sd of [-1, 1]) for (let j = 0; j < 3; j++) s += spark(cx + sd * (250 + j * 78), cy + (j % 2 ? -62 : 54) * sd, 20 - j * 4, p.accent, 0.55 - j * 0.12); return s; },
  // a padel court seen from above
  court(n, k, p) { const cw = 760, chh = 286, x0 = W / 2 - cw / 2, y0 = H / 2 - chh / 2; const line = p.line || '#FFFFFF'; let s = `<rect x="${x0}" y="${y0}" width="${cw}" height="${chh}" rx="10" fill="${p.court || mix(p.bg, p.accent, 0.25)}"/><g fill="none" stroke="${line}" stroke-width="5"><rect x="${x0}" y="${y0}" width="${cw}" height="${chh}" rx="10"/><path d="M${x0 + 130} ${y0}v${chh}M${x0 + cw - 130} ${y0}v${chh}M${x0 + 130} ${H / 2}H${x0 + cw - 130}"/></g><path d="M${W / 2} ${y0 - 14}v${chh + 28}" stroke="${line}" stroke-width="7" stroke-dasharray="4 7"/>`;
    const per = Math.ceil(n / 2); for (let i = 0; i < n; i++) { const row = Math.floor(i / per), inRow = row ? n - per : per; const x = W / 2 + ((i % per) - (inRow - 1) / 2) * Math.min(120, 560 / per), y = H / 2 + (row ? 72 : -72); const on = i < k; const r = 40;
      s += on ? `<circle cx="${f(x)}" cy="${f(y + 5)}" r="${r}" fill="#000" opacity="0.2"/><circle cx="${f(x)}" cy="${f(y)}" r="${r}" fill="${p.ball || '#D7F03C'}"/><path d="M${f(x - r * 0.7)} ${f(y - r * 0.5)}q${r * 0.5} ${r * 0.5} 0 ${r}M${f(x + r * 0.7)} ${f(y - r * 0.5)}q-${r * 0.5} ${r * 0.5} 0 ${r}" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>` : `<circle cx="${f(x)}" cy="${f(y)}" r="${r - 3}" fill="none" stroke="${line}" stroke-opacity="0.55" stroke-width="3.500" stroke-dasharray="8 8"/>`; }
    return s; },
};

export const DRAW: Record<string, Fn> = { ...STYLES1, ...STYLES2 };
