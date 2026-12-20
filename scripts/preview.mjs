// Builds a static preview in ./out whose asset paths are relative,
// so it can be opened from any folder or preview host.
import { execSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join } from "node:path";

execSync("next build", { stdio: "inherit", env: { ...process.env, PREVIEW_EXPORT: "1" } });

const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
for (const f of walk("out")) {
  if (!/\.(html|js|css|txt)$/.test(f)) continue;
  const s = readFileSync(f, "utf8");
  if (!s.includes("/__rel__")) continue;
  // CSS files live in _next/static/css, so their font links point one folder up.
  const out = f.endsWith(".css") ? s.replaceAll("/__rel__/_next/static/", "../") : s.replaceAll("/__rel__/", "./").replaceAll("/__rel__", ".");
  writeFileSync(f, out);
}
// Description for the preview host's search.
const idx = "out/index.html";
const meta = '<meta name="claude:search" content="A mobile banking app prototype called Bank App, in a dark navy look with a yellow accent. You can see a balance, deposit crypto with a QR code, top up with a card, view and freeze a virtual Visa card and see activity. Similar to crypto card and neobank apps.">';
writeFileSync(idx, readFileSync(idx, "utf8").replace("</title>", "</title>" + meta));
console.log("Preview ready in ./out");
