import { AppShell } from "@/components/app-shell";
import { TajweedPage } from "@/components/tajweed-page";

export const metadata = { title: "أحكام التلاوة · سعي" };

export default function TajweedRoute() {
  return (
    <AppShell>
      <TajweedPage />
    </AppShell>
  );
}
