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
      <body suppressHydrationWarning>
        <ThemeProvider><ServiceWorkerRegistration />{children}</ThemeProvider>
      </body>
    </html>
  );
}
