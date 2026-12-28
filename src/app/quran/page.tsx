import { AppShell } from "@/components/app-shell";
import { QuranView } from "@/components/quran-view";
import { Suspense } from "react";

export default function QuranPage() {
  return <AppShell><Suspense fallback={<div className="py-24 text-center text-sm text-ink-muted">جارٍ فتح القرآن الكريم…</div>}><QuranView /></Suspense></AppShell>;
}
