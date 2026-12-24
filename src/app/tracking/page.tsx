import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { TrackingPage } from "@/components/tracking-page";

export const metadata: Metadata = {
  title: "متابعة الصلاة والصيام — سعي",
  description: "علّم على صلوات اليوم الخمس، وتابع قضاء الصلوات الفائتة وسجل صيام رمضان والقضاء والتطوع، محفوظة على جهازك.",
};

export default function TrackingRoute() {
  return (
    <AppShell>
      <TrackingPage />
    </AppShell>
  );
}
