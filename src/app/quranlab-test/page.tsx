import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { MushafReciter } from "@/components/quranlab-test/mushaf-reciter";
import { TestPagePwa } from "@/components/quranlab-test/test-pwa";

// Temporary test page for a recitation model. It is not linked from the navigation
// and it is not the memorisation feature; delete the route when the test is over.
export const metadata: Metadata = {
  title: "تجربة التسميع — سعي",
  robots: { index: false, follow: false },
  manifest: "/quranlab-test.webmanifest",
  appleWebApp: { capable: true, title: "سعي", statusBarStyle: "default" },
};

export default function QuranLabTestRoute() {
  return (
    <AppShell>
      <TestPagePwa />
      <MushafReciter />
    </AppShell>
  );
}
