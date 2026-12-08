import type { NextConfig } from "next";

// This branch is built as a static site so the Android app can serve it from
// inside the APK with no server and no network.
const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  trailingSlash: true,
};

export default nextConfig;
