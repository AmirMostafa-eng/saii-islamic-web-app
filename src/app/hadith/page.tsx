import { AppShell } from "@/components/app-shell";
import { HadithLibrary } from "@/components/hadith-library";

export const metadata = {
  title: "الحديث النبوي · سعي",
  description: "كتب السنة الستة، مرتّبة على الأبواب، مع عدد أحاديث كل كتاب.",
};

export default function HadithPage() {
  return (
    <AppShell>
      <HadithLibrary />
    </AppShell>
  );
}
