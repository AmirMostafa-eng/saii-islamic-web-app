import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { SeerahPage } from "@/components/seerah-page";

export const metadata: Metadata = {
  title: "السيرة النبوية — سعي",
  description: "محطات من حياة النبي ﷺ من المولد إلى الوفاة، بنصوص ابن هشام وابن كثير.",
};

export default function SeerahRoute() {
  return (
    <AppShell>
      <SeerahPage />
    </AppShell>
  );
}
