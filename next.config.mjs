// The app ships as a static bundle inside the Android shell, so the production build
// has to be exportable. That is off by default because the Quran pages, fonts, audio,
// cities, tafsir and location-name still come from route handlers under src/app/api,
// and a static export cannot contain them. Set SAII_STATIC_EXPORT=1 to try it; it
// fails today on those routes, and that list is the remaining work for the offline app.
const staticExport = process.env.SAII_STATIC_EXPORT === "1";

const nextConfig = {
  ...(staticExport ? { output: "export", trailingSlash: true } : {}),
  images: { unoptimized: staticExport },
};

export default nextConfig;
