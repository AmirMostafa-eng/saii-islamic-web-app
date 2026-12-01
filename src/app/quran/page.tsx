import { AppShell } from "@/components/app-shell";
import { QuranExperience } from "@/components/quran-experience";
import { Suspense } from "react";

export default function QuranPage() {
  return <AppShell><Suspense fallback={<div className="py-24 text-center text-sm text-ink-muted">جارٍ فتح القرآن الكريم…</div>}><QuranExperience /></Suspense></AppShell>;
}
