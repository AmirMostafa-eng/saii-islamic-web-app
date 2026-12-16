"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";

type Book = { number: string; nameAr: string; hadithCount: number };

type Collection = {
  name: string;
  titleAr: string;
  hadithCount: number;
  books: Book[];
};

type Payload = { collections: Collection[] };

export function HadithBooks({ collection }: { collection: string }) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/data/hadith.json", { cache: "force-cache" })
      .then((response) => {
        if (!response.ok) throw new Error("hadith data");
        return response.json() as Promise<Payload>;
      })
      .then((payload) => {
        if (!payload || !Array.isArray(payload.collections)) throw new Error("hadith data");
        if (active) setData(payload);
      })
      .catch(() => {
        if (active) setError("تعذّر تحميل أبواب الكتاب. تحقق من اتصالك ثم أعد المحاولة.");
      });
    return () => {
      active = false;
    };
  }, []);

  const current = data?.collections.find((entry) => entry.name === collection) ?? null;

  return (
    <div className="mx-auto max-w-4xl space-y-6 lg:space-y-8">
      <div>
        <Link
          href="/hadith"
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-outline bg-surface px-4 text-sm font-semibold text-ink-muted transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night dark:text-ink-night-muted"
        >
          <Icon name="chevron" className="size-4" /> الحديث النبوي
        </Link>
      </div>

      {error ? (
        <div className="rounded-[22px] border border-outline bg-surface p-6 text-center shadow-calm dark:border-outline-night dark:bg-surface-night">
          <p className="font-semibold">{error}</p>
        </div>
      ) : null}

      {!data && !error ? <div className="py-16 text-center text-sm text-ink-muted dark:text-ink-night-muted">جارٍ تحميل الأبواب…</div> : null}

      {data && !current ? (
        <div className="rounded-[22px] border border-outline bg-surface p-6 text-center shadow-calm dark:border-outline-night dark:bg-surface-night">
          <p className="font-semibold">هذا الكتاب غير متاح.</p>
          <Link href="/hadith" className="mt-3 inline-flex min-h-11 items-center font-bold text-primary-700 dark:text-primary-300">
            العودة إلى المكتبة
          </Link>
        </div>
      ) : null}

      {current ? (
        <>
          <header className="pb-5">
            <h1 className="font-messiri text-[26px] font-semibold leading-[1.34] text-primary-900 dark:text-ink-night">{current.titleAr}</h1>
            <p className="mt-1 text-sm leading-7 text-ink-muted dark:text-ink-night-muted">
              {current.books.length.toLocaleString("ar-EG")} كتاباً · {current.hadithCount.toLocaleString("ar-EG")} حديث
            </p>
          </header>

          <ol className="divide-y divide-outline overflow-hidden rounded-[22px] border border-outline bg-surface shadow-calm dark:divide-outline-night dark:border-outline-night dark:bg-surface-night">
            {current.books.map((book) => (
              <li key={book.number}>
                <Link
                  href={`/hadith/${current.name}/${book.number}`}
                  className="flex min-h-14 items-center justify-between gap-4 px-4 py-3.5 transition hover:bg-surface-high sm:px-5 dark:hover:bg-surface-night-high"
                >
                  <span className="min-w-0 font-semibold leading-7 text-primary-900 dark:text-ink-night">{book.nameAr}</span>
                  <span className="shrink-0 text-xs tabular-nums text-ink-muted dark:text-ink-night-muted">
                    {book.hadithCount.toLocaleString("ar-EG")} حديث
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </div>
  );
}
