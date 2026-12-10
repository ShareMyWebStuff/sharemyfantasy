import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Development action traces include arguments. Keep private messages and
  // report explanations out of those logs as well as application logs.
  logging: { serverFunctions: false },
  images: {
    // Authenticated photo routes must never enter the shared image optimiser.
    localPatterns: [{ pathname: "/branding/**", search: "" }],
  },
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
