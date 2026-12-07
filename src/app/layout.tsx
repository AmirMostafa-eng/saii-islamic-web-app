import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { ServiceWorkerRegistration } from "@/components/service-worker";

export const metadata: Metadata = {
  title: "سعي — عبادتك اليومية في مكان واحد",
  description:
    "سعي رفيقك اليومي لمواقيت الصلاة والقبلة والأذكار وقراءة القرآن الكريم.",
  applicationName: "سعي",
  icons: { icon: "/favicon.svg", apple: "/apple-icon.png" },
  manifest: "/manifest.webmanifest",
};

// Runs before the first paint so a saved dark theme never flashes light.
// Reads the same key the provider reads (sakina:v1:settings in src/lib/storage.ts)
// and applies the same rule: the saved theme, otherwise light.
const themeBootstrap = `(function(){try{var raw=localStorage.getItem("sakina:v1:settings");var saved=raw?JSON.parse(raw).theme:null;if(saved==="dark"){document.documentElement.classList.add("dark")}else{document.documentElement.classList.remove("dark")}}catch(e){}})();`;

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
        <ThemeProvider><ServiceWorkerRegistration />{children}</ThemeProvider>
      </body>
    </html>
  );
}
