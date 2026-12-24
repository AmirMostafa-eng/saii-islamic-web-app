import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { RamadanPage } from "@/components/ramadan-page";

export const metadata: Metadata = {
  title: "رمضان والتاريخ الهجري — سعي",
  description: "التاريخ الهجري، والعد التنازلي لرمضان والسحور والإفطار من مواقيتك المحلية، وتذكير العشر الأواخر وسورة الكهف يوم الجمعة.",
};

export default function RamadanRoute() {
  return (
    <AppShell>
      <RamadanPage />
    </AppShell>
  );
}
