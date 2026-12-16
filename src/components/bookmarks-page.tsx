"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { getBookmarks, removeBookmark, type Bookmark } from "@/lib/storage";
import { surahNames } from "@/lib/surah-names";

export function BookmarksPage() {
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  useEffect(() => { const frame = requestAnimationFrame(() => setBookmarks(getBookmarks())); return () => cancelAnimationFrame(frame); }, []);
  return (
    <div className="mx-auto max-w-3xl space-y-6 lg:space-y-8">
      <div className="flex flex-col items-start gap-3 pb-5 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
        <div>
          <h1 className="font-messiri text-[26px] font-semibold leading-[1.34] text-primary-900 dark:text-ink-night">الآيات المحفوظة</h1>
          <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">تظهر الآيات التي حفظتها من قائمة رقم الآية.</p>
        </div>
        <Link href="/quran" className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-outline bg-surface px-4 text-sm font-semibold text-primary-900 transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night dark:text-primary-300">القرآن الكريم <Icon name="arrow" className="size-4 rotate-180" /></Link>
      </div>
      {bookmarks.length ? (
        <div className="space-y-3">
          {bookmarks.map((item) => (
            <article key={item.verseKey} className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-outline bg-surface p-5 shadow-calm dark:border-outline-night dark:bg-surface-night">
              <div>
                <p className="font-messiri text-[15px] font-semibold text-primary-900 dark:text-ink-night">{surahNames[Number(item.verseKey.split(":")[0])] ? `سورة ${surahNames[Number(item.verseKey.split(":")[0])]} · ` : ""}الآية {item.verseKey.split(":").map((part) => Number(part).toLocaleString("ar-EG")).join(":")} · الصفحة {item.page.toLocaleString("ar-EG")}</p>
                <time className="mt-1 block text-xs text-ink-muted dark:text-ink-night-muted" dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleDateString("ar-EG")}</time>
              </div>
              <div className="flex gap-2">
                <Link href={`/quran?page=${item.page}&verse=${encodeURIComponent(item.verseKey)}`} className="inline-flex min-h-11 items-center justify-center rounded-full bg-primary-700 px-4 text-sm font-bold text-white transition hover:bg-primary-900">افتح الآية</Link>
                <button onClick={() => { removeBookmark(item.verseKey); setBookmarks(getBookmarks()); }} className="inline-flex min-h-11 items-center justify-center rounded-full border border-outline bg-surface px-4 text-sm font-semibold text-primary-900 transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night dark:text-primary-300">إزالة</button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="rounded-[22px] border border-outline bg-surface p-6 text-center shadow-calm dark:border-outline-night dark:bg-surface-night">
          <p className="font-messiri text-[15px] font-semibold text-primary-900 dark:text-ink-night">لا توجد آيات محفوظة بعد.</p>
          <Link href="/quran" className="mt-3 inline-flex min-h-11 items-center font-bold text-primary-700 dark:text-primary-300">افتح المصحف</Link>
        </div>
      )}
    </div>
  );
}
