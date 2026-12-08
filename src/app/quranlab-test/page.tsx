import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { MushafReciter } from "@/components/quranlab-test/mushaf-reciter";

// Temporary test page for a recitation model. It is not linked from the navigation
// and it is not the memorisation feature; delete the route when the test is over.
export const metadata: Metadata = {
  title: "تجربة التسميع — سعي",
  robots: { index: false, follow: false },
};

export default function QuranLabTestRoute() {
  return (
    <AppShell>
      <MushafReciter />
    </AppShell>
  );
}
