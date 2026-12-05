import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Static export: builds plain files into `out/` for Cloudflare Pages (.pages.dev)
  output: "export",
  images: { unoptimized: true },
  // The homepage is Shreyansh's site (public/index.html, built by scripts/build-site.mjs).
  // Cloudflare serves it at "/" automatically; in `next dev` this rewrite does the same.
  ...(process.env.NODE_ENV === "development"
    ? {
        rewrites: async () => [
          { source: "/", destination: "/index.html" },
          { source: "/simulator", destination: "/simulator/index.html" },
        ],
      }
    : {}),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
