import { AppShell } from "@/components/app-shell";
import { ListenPage } from "@/components/listen-page";

export const metadata = { title: "الاستماع للقرآن · سعي" };

export default function ListenRoute() {
  return (
    <AppShell>
      <ListenPage />
    </AppShell>
  );
}
