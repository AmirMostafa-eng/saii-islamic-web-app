import type { NextConfig } from "next";

// The hadith text is read from disk by the server routes, so the traced bundle must carry it.
const hadithData = ["./.hadith-data/**/*"];

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/hadith/[collection]/[book]": hadithData,
    "/hadith/search": hadithData,
  },
};

export default nextConfig;
