import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: "http://127.0.0.1:4000/api/:path*",
      },
    ];
  },
  experimental: {
    // Loading a long YouTube video can exceed the 30s default proxy timeout.
    proxyTimeout: 10 * 60 * 1000,
    // Rewrites buffer only 10MB by default; the backend accepts covers up to 100MB.
    proxyClientMaxBodySize: "110mb",
  },
  cacheComponents: true,
  partialPrefetching: true,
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
