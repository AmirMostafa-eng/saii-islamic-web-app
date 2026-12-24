import { AppShell } from "@/components/app-shell";
import { Tasmee3Page } from "@/components/tasmee3-page";

export const metadata = { title: "التسميع · سعي" };

export default function Tasmee3Route() {
  return (
    <AppShell>
      <Tasmee3Page />
    </AppShell>
  );
}
