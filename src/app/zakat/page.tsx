import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { ZakatPage } from "@/components/zakat-page";

export const metadata: Metadata = {
  title: "حاسبة الزكاة — سعي",
  description: "احسب زكاة مالك: النصاب، والوعاء الزكوي، والمقدار الواجب ٢٫٥٪.",
};

export default function ZakatRoute() {
  return (
    <AppShell>
      <ZakatPage />
    </AppShell>
  );
}
