import { AppShell } from "@/components/app-shell";
import { HadithBooks } from "@/components/hadith-books";

export const metadata = {
  title: "أبواب الكتاب · سعي",
};

export default async function HadithCollectionPage({ params }: { params: Promise<{ collection: string }> }) {
  const { collection } = await params;
  return (
    <AppShell>
      <HadithBooks collection={collection} />
    </AppShell>
  );
}
