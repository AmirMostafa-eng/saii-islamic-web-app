import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { HadithCard, HadithUnavailable, Pager, arabicNumber } from "@/components/hadith-card";
import { Icon } from "@/components/icons";
import { PAGE_SIZE, collections, findCollection, hadithInstalled, search } from "@/lib/hadith-data";

export const dynamic = "force-dynamic";
export const metadata = { title: "البحث في الحديث · سعي" };

export default async function HadithSearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; c?: string; g?: string; page?: string }>;
}) {
  const params = await searchParams;
  const q = (params.q ?? "").trim().slice(0, 120);
  const collection = params.c && findCollection(params.c) ? params.c : "";
  // Sahih and hasan only is the default. ?g=all shows every grade.
  const sahihOnly = params.g !== "all";
  const installed = hadithInstalled();
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const result = installed && q ? search(q, { collection: collection || undefined, sahihOnly, page }) : null;
  const pages = result ? Math.max(1, Math.ceil(result.total / PAGE_SIZE)) : 1;

  const url = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams();
    const merged: Record<string, string | null> = { q, c: collection || null, g: sahihOnly ? null : "all", ...changes };
    for (const [key, value] of Object.entries(merged)) if (value) next.set(key, value);
    return `/hadith/search?${next.toString()}`;
  };
  const chip = (active: boolean) =>
    `inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-semibold ${
      active
        ? "border-gold bg-gold-light text-gold dark:border-[#E8B04A]/60 dark:bg-surface-night-high dark:text-[#E8B04A]"
        : "border-outline bg-surface text-primary-700 dark:border-outline-night dark:bg-surface-night dark:text-primary-300"
    }`;

  return (
    <AppShell>
    <div className="mx-auto max-w-4xl space-y-5">
      <Link
        href="/hadith"
        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-outline bg-surface px-4 text-sm font-semibold text-ink-muted transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night dark:text-ink-night-muted"
      >
        <Icon name="chevron" className="size-4" /> الحديث النبوي
      </Link>

      <form action="/hadith/search" method="get" role="search" className="flex items-center gap-2">
        {collection ? <input type="hidden" name="c" value={collection} /> : null}
        {sahihOnly ? null : <input type="hidden" name="g" value="all" />}
        <label htmlFor="q" className="sr-only">
          ابحث في كتب الحديث
        </label>
        <input
          id="q"
          name="q"
          defaultValue={q}
          type="search"
          enterKeyHint="search"
          placeholder="ابحث في كتب الحديث"
          className="min-h-12 min-w-0 flex-1 rounded-[14px] border border-outline bg-surface-canvas px-4 text-sm text-ink outline-none transition hover:border-gold/60 focus:border-gold focus:ring-2 focus:ring-gold/25 dark:border-outline-night dark:bg-surface-night-canvas dark:text-ink-night dark:hover:border-gold/50"
        />
        <button type="submit" className="min-h-12 shrink-0 rounded-full bg-primary-700 px-5 text-sm font-bold text-white transition hover:bg-primary-900">
          بحث
        </button>
      </form>

      {!installed ? <HadithUnavailable /> : null}

      {installed && !q ? (
        <p className="py-10 text-center text-sm leading-7 text-ink-muted dark:text-ink-night-muted">
          اكتب كلمة أو عبارة ثم اضغط بحث. يشمل البحث نص الحديث وعنوان الباب في الكتب الخمسة عشر.
        </p>
      ) : null}

      {result ? (
        <>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" aria-label="تصفية حسب الكتاب">
            <Link href={url({ c: null, page: null })} className={chip(!collection)}>
              الكل · {arabicNumber(Object.values(result.perCollection).reduce((sum, value) => sum + value, 0))}
            </Link>
            {collections
              .filter((entry) => result.perCollection[entry.name])
              .map((entry) => (
                <Link key={entry.name} href={url({ c: entry.name, page: null })} className={chip(collection === entry.name)}>
                  {entry.titleAr} · {arabicNumber(result.perCollection[entry.name])}
                </Link>
              ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-ink-muted dark:text-ink-night-muted">
            <p>
              {result.total
                ? `${arabicNumber(result.total)} نتيجة لـ «${q}»`
                : `لا توجد نتائج لـ «${q}»`}
            </p>
            <Link href={url({ g: sahihOnly ? "all" : null, page: null })} className="min-h-11 py-3 font-semibold text-primary-700 underline dark:text-primary-300">
              {sahihOnly ? "عرض كل الدرجات" : "الصحيح والحسن فقط"}
            </Link>
          </div>

          {result.hits.map((hit) => {
            const meta = findCollection(hit.collection);
            const book = meta?.books.find((item) => item.number === hit.book);
            return (
              <HadithCard
                key={`${hit.collection}-${hit.hadith.u}-${hit.hadith.n}`}
                hadith={hit.hadith}
                collection={hit.collection}
                collectionTitle={meta?.titleAr ?? hit.collection}
                context={[book?.nameAr, hit.hadith.cn].filter(Boolean).join(" · ")}
              />
            );
          })}

          <Pager page={Math.min(page, pages)} pages={pages} href={(target) => url({ page: String(target) })} />
        </>
      ) : null}
    </div>
    </AppShell>
  );
}
