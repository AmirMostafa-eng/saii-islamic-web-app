import type { Metadata, Viewport } from "next";
import "./globals.css";
import { LanguageProvider } from "@/components/language-provider";
import { LocaleMetadata } from "@/components/locale-metadata";
import { ThemeProvider } from "@/components/theme-provider";
import { ServiceWorkerRegistration } from "@/components/service-worker";

// Absolute URLs for the share card. A custom domain goes in NEXT_PUBLIC_SITE_URL;
// otherwise Vercel's own environment supplies the deployment host, so the card
// resolves correctly on the default vercel.app domain with nothing to configure.
const siteUrl = (() => {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return explicit.startsWith("http") ? explicit : `https://${explicit}`;
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;
  if (vercel) return `https://${vercel}`;
  return "http://localhost:3000";
})();

const shareTitle = "سعي — عبادتك اليومية في مكان واحد";
const shareDescription = "سعي رفيقك اليومي لمواقيت الصلاة والقبلة والأذكار وقراءة القرآن الكريم.";
const shareImage = { url: "/og.png", width: 1200, height: 630, alt: "سعي — عبادتك اليومية في مكان واحد" };

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: shareTitle,
  description: shareDescription,
  applicationName: "سعي",
  icons: { icon: "/favicon.svg", apple: "/apple-icon.png" },
  manifest: "/manifest.webmanifest",
  openGraph: {
    type: "website",
    locale: "ar_EG",
    url: "/",
    siteName: "سعي",
    title: shareTitle,
    description: shareDescription,
    images: [shareImage],
  },
  twitter: {
    card: "summary_large_image",
    title: shareTitle,
    description: shareDescription,
    images: [shareImage],
  },
};

// Runs before the first paint so a saved dark theme never flashes light and a
// saved English locale never flashes Arabic RTL. Reads the same keys the
// providers read (sakina:v1:settings in src/lib/storage.ts and
// sakina:v1:language in src/lib/i18n.ts) and applies the same rules: the saved
// theme, otherwise light; the saved language, otherwise Arabic.
const themeBootstrap = `(function(){try{var raw=localStorage.getItem("sakina:v1:settings");var saved=raw?JSON.parse(raw).theme:null;if(saved==="dark"){document.documentElement.classList.add("dark")}else{document.documentElement.classList.remove("dark")}var lang=localStorage.getItem("sakina:v1:language");if(lang==="en"){document.documentElement.lang="en";document.documentElement.dir="ltr"}else{document.documentElement.lang="ar";document.documentElement.dir="rtl"}}catch(e){}})();`;

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F8F2E2" },
    { media: "(prefers-color-scheme: dark)", color: "#071A20" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning data-scroll-behavior="smooth">
      <head>
        <script id="theme-bootstrap" dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
      </head>
      <body suppressHydrationWarning>
        <ThemeProvider><LanguageProvider><LocaleMetadata /><ServiceWorkerRegistration />{children}</LanguageProvider></ThemeProvider>
      </body>
    </html>
  );
}
