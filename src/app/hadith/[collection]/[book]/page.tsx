import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { HadithCard, HadithUnavailable, Pager, arabicNumber } from "@/components/hadith-card";
import { Icon } from "@/components/icons";
import { PAGE_SIZE, findCollection, hadithInstalled, isSahihOrHasan, loadBook } from "@/lib/hadith-data";

export const dynamic = "force-dynamic";
export const metadata = { title: "الحديث النبوي · سعي" };

export default async function HadithBookPage({
  params,
  searchParams,
}: {
  params: Promise<{ collection: string; book: string }>;
  searchParams: Promise<{ page?: string; g?: string }>;
}) {
  const { collection, book } = await params;
  const query = await searchParams;
  const meta = findCollection(collection);
  const entry = meta?.books.find((item) => item.number === book);
  if (!meta || !entry) notFound();

  // Sahih and hasan only is the default. ?g=all shows every grade.
  const sahihOnly = query.g !== "all";
  const rows = hadithInstalled() ? loadBook(collection, book) : null;
  const shown = rows ? (sahihOnly ? rows.filter(isSahihOrHasan) : rows) : [];
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number.parseInt(query.page ?? "1", 10) || 1));
  const slice = shown.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const index = meta.books.findIndex((item) => item.number === book);
  const previous = meta.books[index - 1];
  const next = meta.books[index + 1];
  const here = `/hadith/${collection}/${book}`;
  const href = (target: number) => `${here}?${sahihOnly ? "" : "g=all&"}page=${target}`;

  return (
    <AppShell>
    <div className="mx-auto max-w-4xl space-y-5">
      <Link
        href={`/hadith/${collection}`}
        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-outline bg-surface px-4 text-sm font-semibold text-ink-muted transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night dark:text-ink-night-muted"
      >
        <Icon name="chevron" className="size-4" /> {meta.titleAr}
      </Link>

      <header className="pb-5">
        <h1 className="font-messiri text-[26px] font-semibold leading-[1.34] text-primary-900 dark:text-ink-night">{entry.nameAr}</h1>
        <p className="mt-1 text-sm leading-7 text-ink-muted dark:text-ink-night-muted">
          {meta.titleAr} · {arabicNumber(entry.hadithCount)} حديث
          {sahihOnly && rows ? ` · المعروض ${arabicNumber(shown.length)} صحيح وحسن` : ""}
        </p>
        <div className="mt-3">
          <Link
            href={sahihOnly ? `${here}?g=all` : here}
            className="inline-flex min-h-11 items-center rounded-full border border-outline bg-surface px-4 text-sm font-semibold text-primary-700 transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night dark:text-primary-300"
          >
            {sahihOnly ? "عرض كل الأحاديث" : "عرض الصحيح والحسن فقط"}
          </Link>
        </div>
      </header>

      {!rows ? <HadithUnavailable /> : null}

      {slice.map((hadith, position) => {
        const before = position > 0 ? slice[position - 1] : null;
        const newChapter = !before || before.c !== hadith.c || before.cn !== hadith.cn;
        return (
          <div key={`${hadith.u}-${hadith.n}`} className="space-y-3">
            {newChapter && hadith.cn ? (
              <h2 className="px-1 pt-2 font-messiri text-[17px] font-semibold leading-8 text-primary-700 dark:text-primary-300">{hadith.cn}</h2>
            ) : null}
            <HadithCard hadith={hadith} collection={collection} collectionTitle={meta.titleAr} />
          </div>
        );
      })}

      {rows && !slice.length ? (
        <p className="py-10 text-center text-sm text-ink-muted dark:text-ink-night-muted">لا توجد أحاديث بهذا الشرط في هذا الكتاب.</p>
      ) : null}

      <Pager page={page} pages={pages} href={href} />

      <nav aria-label="الكتب" className="flex items-center justify-between gap-2 border-t border-outline pt-4 dark:border-outline-night">
        {previous ? (
          <Link href={`/hadith/${collection}/${previous.number}`} className="min-h-11 py-2 text-sm font-semibold text-primary-700 dark:text-primary-300">
            ← {previous.nameAr}
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link href={`/hadith/${collection}/${next.number}`} className="min-h-11 py-2 text-end text-sm font-semibold text-primary-700 dark:text-primary-300">
            {next.nameAr} →
          </Link>
        ) : null}
      </nav>
    </div>
    </AppShell>
  );
}
