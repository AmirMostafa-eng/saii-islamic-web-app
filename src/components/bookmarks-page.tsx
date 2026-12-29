"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { getBookmarks, removeBookmark, type Bookmark } from "@/lib/storage";
import { surahName } from "@/lib/surah-names";
import { formatMessage, intlLocale } from "@/lib/i18n";

export function BookmarksPage() {
  const { locale, t } = useLanguage();
  const copy = t.pages.misc.bookmarks;
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  useEffect(() => { const frame = requestAnimationFrame(() => setBookmarks(getBookmarks())); return () => cancelAnimationFrame(frame); }, []);
  const numbers = (value: number) => value.toLocaleString(intlLocale(locale));

  return (
    <div className="mx-auto max-w-3xl">
      <header className="mb-7">
        <Link href="/quran" className="mb-3 inline-flex min-h-10 items-center text-sm font-semibold text-primary-700 dark:text-primary-300">{copy.backToQuran}</Link>
        <h1 className="text-3xl font-bold text-primary-900 dark:text-primary-200">{copy.title}</h1>
        <p className="mt-2 text-sm text-ink-muted dark:text-ink-night-muted">{copy.subtitle}</p>
      </header>
      {bookmarks.length ? (
        <div className="space-y-3">
          {bookmarks.map((item) => {
            const surah = Number(item.verseKey.split(":")[0]);
            const name = surahName(surah, locale);
            const key = item.verseKey.split(":").map((part) => numbers(Number(part))).join(":");
            const meta = [
              name ? formatMessage(copy.surahPrefix, { name }) : null,
              `${copy.ayahLabel} ${key}`,
              `${copy.pageLabel} ${numbers(item.page)}`,
            ].filter(Boolean).join(" · ");
            return (
              <article key={item.verseKey} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-outline bg-surface p-4 dark:border-outline-night dark:bg-surface-night">
                <div>
                  <p className="font-bold">{meta}</p>
                  <time className="mt-1 block text-xs text-ink-muted dark:text-ink-night-muted" dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleDateString(intlLocale(locale))}</time>
                </div>
                <div className="flex gap-2">
                  <Link href={`/quran?page=${item.page}&verse=${encodeURIComponent(item.verseKey)}`} className="flex min-h-11 items-center rounded-xl bg-primary-900 px-4 text-sm font-bold text-white">{copy.openAyah}</Link>
                  <button onClick={() => { removeBookmark(item.verseKey); setBookmarks(getBookmarks()); }} className="min-h-11 rounded-xl border border-outline px-4 text-sm dark:border-outline-night">{t.common.remove}</button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-outline bg-surface p-6 text-center dark:border-outline-night dark:bg-surface-night">
          <p className="font-semibold">{copy.empty}</p>
          <Link href="/quran" className="mt-3 inline-flex min-h-11 items-center font-bold text-primary-700 dark:text-primary-300">{copy.openMushaf}</Link>
        </div>
      )}
    </div>
  );
}
