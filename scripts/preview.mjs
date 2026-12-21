// Builds a static preview in ./out whose asset paths are relative,
// so it can be opened from any folder or preview host.
import { execSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync, statSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";

// A static export cannot hold server routes, so set app/api aside while building.
// The live card screen then shows that it needs the server.
renameSync("app/api", ".preview-api");
try {
  execSync("next build", { stdio: "inherit", env: { ...process.env, PREVIEW_EXPORT: "1" } });
} finally {
  renameSync(".preview-api", "app/api");
}

const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
for (const f of walk("out")) {
  if (!/\.(html|js|css|txt)$/.test(f)) continue;
  const s = readFileSync(f, "utf8");
  if (!s.includes("/__rel__")) continue;
  // CSS files live in _next/static/css, so their font links point one folder up.
  const out = f.endsWith(".css") ? s.replaceAll("/__rel__/_next/static/", "../") : s.replaceAll("/__rel__/", "./").replaceAll("/__rel__", ".");
  writeFileSync(f, out);
}
// The preview host reserves names that start with "_": move _next to next
// and drop the files an app-router page never loads.
for (const f of walk("out")) {
  if (!/\.(html|js|txt)$/.test(f)) continue;
  const s = readFileSync(f, "utf8");
  if (s.includes("./_next/")) writeFileSync(f, s.replaceAll("./_next/", "./next/"));
}
renameSync("out/_next", "out/next");
for (const f of walk("out")) if (/(^|\/)_/.test(f.slice(4))) rmSync(f);
rmSync("out/next/static/chunks/app/_not-found", { recursive: true, force: true });
rmSync("out/next/static/chunks/pages", { recursive: true, force: true });

// Description for the preview host's search.
const idx = "out/index.html";
const meta = '<meta name="claude:search" content="A mobile banking app prototype called Bank App, in a dark navy look with a yellow accent. You can see a balance, deposit crypto with a QR code, top up with a card, view and freeze a virtual Visa card and see activity. Similar to crypto card and neobank apps.">';
writeFileSync(idx, readFileSync(idx, "utf8").replace("</title>", "</title>" + meta));
console.log("Preview ready in ./out");
