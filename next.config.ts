import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // lets the local Supabase auth redirect (127.0.0.1) load the dev server
  allowedDevOrigins: ["127.0.0.1"],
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
