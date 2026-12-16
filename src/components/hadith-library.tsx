"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icons";

type Book = { number: string; nameAr: string; hadithCount: number };

type Collection = {
  name: string;
  titleAr: string;
  authorAr: string;
  hadithCount: number;
  cover: string | null;
  coverAuthor: string | null;
  coverLicense: string | null;
  coverSource: string | null;
  books: Book[];
};

type Payload = { collections: Collection[] };

// Arabic-Indic digits with the separator on the baseline: ٧،٢٧٧ rather than ٧٬٢٧٧.
function count(value: number) {
  const digits = value.toLocaleString("ar-EG", { useGrouping: false });
  const groups: string[] = [];
  for (let end = digits.length; end > 0; end -= 3) groups.unshift(digits.slice(Math.max(0, end - 3), end));
  return groups.join("،");
}

export function HadithLibrary() {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const router = useRouter();

  useEffect(() => {
    let active = true;
    fetch("/data/hadith.json")
      .then((response) => {
        if (!response.ok) throw new Error("hadith data");
        return response.json() as Promise<Payload>;
      })
      .then((payload) => {
        if (!payload || !Array.isArray(payload.collections)) throw new Error("hadith data");
        if (active) setData(payload);
      })
      .catch(() => {
        if (active) setError("تعذّر تحميل كتب الحديث. تحقق من اتصالك ثم أعد المحاولة.");
      });
    return () => {
      active = false;
    };
  }, []);

  const collections = useMemo(() => data?.collections ?? [], [data]);
  const credits = useMemo(() => {
    const byLicense = new Map<string, string[]>();
    for (const collection of collections) {
      if (!collection.coverAuthor || !collection.coverLicense) continue;
      const list = byLicense.get(collection.coverLicense) ?? [];
      if (!list.includes(collection.coverAuthor)) list.push(collection.coverAuthor);
      byLicense.set(collection.coverLicense, list);
    }
    return Array.from(byLicense.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [collections]);
  const visible = collections;

  return (
    <div className="mx-auto max-w-5xl space-y-6 lg:space-y-8">
      <div className="flex flex-col items-start gap-3 pb-5 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
        <div>
          <p className="mb-1 text-[11px] font-semibold text-gold dark:text-[#E8B04A]">المكتبة</p>
          <h1 className="font-messiri text-[26px] font-semibold leading-[1.34] text-primary-900 dark:text-ink-night">الحديث النبوي</h1>
          <p className="mt-1 max-w-xl text-sm leading-7 text-ink-muted dark:text-ink-night-muted">
            خمسة عشر كتاباً من كتب الحديث والسنن والمسانيد والأذكار، كل كتاب مرتّب على أبوابه. اختر كتاباً لعرض أبوابه وعدد أحاديث كل باب.
          </p>
        </div>
        {collections.length ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2 text-[11px] font-semibold">
            <span className="rounded-full border border-gold/30 bg-gold-light px-2.5 py-1 text-gold dark:border-[#E8B04A]/30 dark:bg-surface-night-high dark:text-[#E8B04A]">
              {collections.length.toLocaleString("ar-EG")} كتاباً
            </span>
            <span className="rounded-full border border-gold/30 bg-gold-light px-2.5 py-1 text-gold dark:border-[#E8B04A]/30 dark:bg-surface-night-high dark:text-[#E8B04A]">
              {count(collections.reduce((total, collection) => total + collection.hadithCount, 0))} حديث
            </span>
          </div>
        ) : null}
      </div>

      <section className="rounded-[22px] border border-outline bg-surface p-5 shadow-calm dark:border-outline-night dark:bg-surface-night sm:p-6">
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            const term = query.trim();
            if (term) router.push(`/hadith/search?q=${encodeURIComponent(term)}`);
          }}
        >
          <div className="flex items-center gap-2">
            <span className="relative block min-w-0 flex-1">
              <label htmlFor="hadith-search" className="sr-only">
                ابحث في كتب الحديث
              </label>
              <Icon
                name="search"
                className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-ink-muted dark:text-ink-night-muted"
              />
              <input
                id="hadith-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                type="search"
                enterKeyHint="search"
                placeholder="ابحث في كتب الحديث"
                className="min-h-12 w-full rounded-[14px] border border-outline bg-surface-canvas ps-11 pe-4 text-sm text-ink outline-none transition placeholder:text-ink-muted/70 hover:border-gold/60 focus:border-gold focus:ring-2 focus:ring-gold/25 dark:border-outline-night dark:bg-surface-night-canvas dark:text-ink-night dark:hover:border-gold/50"
              />
            </span>
            <button
              type="submit"
              className="min-h-12 shrink-0 rounded-full bg-primary-700 px-5 text-sm font-bold text-white transition hover:bg-primary-900"
            >
              بحث
            </button>
          </div>
          <p className="mt-2 text-[11px] leading-5 text-ink-muted dark:text-ink-night-muted">يبحث في نص الأحاديث وعناوين الأبواب، والنتائج تظهر بعد الضغط على بحث</p>
        </form>
      </section>

      {error ? (
        <div className="rounded-[22px] border border-outline bg-surface p-6 text-center shadow-calm dark:border-outline-night dark:bg-surface-night">
          <p className="font-semibold">{error}</p>
        </div>
      ) : null}

      {!data && !error ? (
        <div className="py-16 text-center text-sm text-ink-muted dark:text-ink-night-muted">جارٍ تحميل الكتب…</div>
      ) : null}

      {visible.length ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((collection) => (
            <Link
              key={collection.name}
              href={`/hadith/${collection.name}`}
              className="group block rounded-[22px] border border-outline p-[3px] transition duration-200 hover:-translate-y-0.5 hover:border-gold/60 dark:border-outline-night dark:hover:border-gold/50"
            >
              <div className="flex min-h-[8.5rem] items-stretch gap-3 rounded-[16px] border border-outline bg-surface p-3 dark:border-outline-night dark:bg-surface-night">
                <div className="relative w-[84px] shrink-0 overflow-hidden rounded-xl bg-surface-high dark:bg-surface-night-high">
                  {collection.cover ? (
                    <Image
                      src={collection.cover}
                      alt={`غلاف ${collection.titleAr}`}
                      fill
                      sizes="84px"
                      className="object-cover transition duration-500 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div aria-hidden="true" className="grid h-full w-full place-items-center bg-primary-900 text-primary-300 dark:bg-surface-night-high">
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 opacity-[0.18]"
                        style={{
                          backgroundImage: "radial-gradient(circle at 1px 1px, currentColor 1.2px, transparent 0)",
                          backgroundSize: "12px 12px",
                        }}
                      />
                      <Icon name="book" className="relative size-7" />
                    </div>
                  )}
                </div>
                <div className="flex min-w-0 flex-1 flex-col justify-center text-start">
                  <p className="font-amiri text-[18px] leading-7 text-primary-900 dark:text-ink-night">
                    {collection.titleAr}
                  </p>
                  <p className="mt-1 font-amiri text-[13px] text-ink-muted dark:text-ink-night-muted">{collection.authorAr}</p>
                  <p className="mt-1 text-xs font-semibold text-primary-700 dark:text-primary-300">
                    {count(collection.hadithCount)} حديث
                  </p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      ) : null}

      {credits.length ? (
        <p className="px-1 text-[11px] leading-6 text-ink-muted dark:text-ink-night-muted">
          أغلفة الكتب من{" "}
          <a href="https://commons.wikimedia.org" target="_blank" rel="noreferrer" className="font-semibold text-primary-700 underline dark:text-primary-300">
            ويكيميديا كومنز
          </a>
          {credits.map(([license, names], index) => (
            <span key={license}>
              {index === 0 ? ": " : "، "}
              {names.join("، ")} (رخصة{" "}
              <a
                href={license.includes("4.0") ? "https://creativecommons.org/licenses/by-sa/4.0/" : "https://creativecommons.org/licenses/by-sa/3.0/"}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-primary-700 underline dark:text-primary-300"
              >
                {license}
              </a>
              )
            </span>
          ))}
          . الصور معدّلة بالقص والتصغير.
        </p>
      ) : null}

    </div>
  );
}
