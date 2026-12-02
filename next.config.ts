import type { NextConfig } from "next";

// Export statique : le site se publie gratuitement sur n'importe quel hébergeur
// (Cloudflare Pages, GitHub Pages, Firebase Hosting...). Le backend est Supabase.
const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  trailingSlash: true,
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
