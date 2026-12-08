import type { Metadata } from "next";
import { MushafReciter } from "@/components/quranlab-test/mushaf-reciter";
import { TestPagePwa } from "@/components/quranlab-test/test-pwa";

// This branch builds the Android app, and the app is the recitation page and
// nothing else: the root route is the test page, with no shell and no navigation.
export const metadata: Metadata = {
  title: "تسميع — سعي",
  robots: { index: false, follow: false },
  manifest: "/quranlab-test.webmanifest",
  appleWebApp: { capable: true, title: "سعي", statusBarStyle: "default" },
};

export default function Page() {
  return (
    <>
      <TestPagePwa />
      <MushafReciter />
    </>
  );
}
