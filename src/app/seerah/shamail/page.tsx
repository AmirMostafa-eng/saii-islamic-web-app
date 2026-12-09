import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { ShamailPage } from "@/components/shamail-page";

export const metadata: Metadata = {
  title: "شمائله وصفاته — سعي",
  description: "صفة النبي ﷺ وخلقه في ثمانية عشر باباً، من البداية والنهاية لابن كثير.",
};

export default function ShamailRoute() {
  return (
    <AppShell>
      <ShamailPage />
    </AppShell>
  );
}
