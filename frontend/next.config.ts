import type { NextConfig } from "next";

// The browser demo is a static site under a sub-path; everything else is the normal server build.
const demo = process.env.NEXT_PUBLIC_DEMO === "1";

const nextConfig: NextConfig = {
  ...(demo ? { output: "export", basePath: process.env.NEXT_PUBLIC_BASE_PATH, trailingSlash: true } : { output: "standalone" }),
  poweredByHeader: false,
  reactStrictMode: true,
};

export default nextConfig;
