import type { NextConfig } from "next";

// PREVIEW_EXPORT=1 builds a static copy (paths made relative by scripts/preview.mjs), used for the phone preview link.
const preview = process.env.PREVIEW_EXPORT === "1";

const nextConfig: NextConfig = preview ? { output: "export", assetPrefix: "/__rel__", images: { unoptimized: true } } : {};

export default nextConfig;
