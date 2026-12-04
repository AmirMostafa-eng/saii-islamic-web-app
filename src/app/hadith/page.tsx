import { AppShell } from "@/components/app-shell";
import { HadithPage } from "@/components/hadith-page";

export const metadata = { title: "الأحاديث · سعي" };

export default function HadithRoute() {
  return (
    <AppShell>
      <HadithPage />
    </AppShell>
  );
}
