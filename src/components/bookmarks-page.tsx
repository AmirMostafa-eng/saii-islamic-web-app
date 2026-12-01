"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getBookmarks, removeBookmark, type Bookmark } from "@/lib/storage";

export function BookmarksPage() {
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  useEffect(() => { const frame = requestAnimationFrame(() => setBookmarks(getBookmarks())); return () => cancelAnimationFrame(frame); }, []);
  return <div className="mx-auto max-w-3xl"><header className="mb-7"><Link href="/quran" className="mb-3 inline-flex min-h-10 items-center text-sm font-semibold text-primary-700 dark:text-primary-300">القرآن الكريم</Link><h1 className="text-3xl font-bold text-primary-900 dark:text-primary-200">الآيات المحفوظة</h1><p className="mt-2 text-sm text-ink-muted dark:text-ink-night-muted">تظهر الآيات التي حفظتها من قائمة رقم الآية.</p></header>{bookmarks.length ? <div className="space-y-3">{bookmarks.map((item) => <article key={item.verseKey} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-outline bg-surface p-4 dark:border-outline-night dark:bg-surface-night"><div><p className="font-bold">الآية {item.verseKey} · الصفحة {item.page}</p><time className="mt-1 block text-xs text-ink-muted dark:text-ink-night-muted" dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleDateString("ar-EG")}</time></div><div className="flex gap-2"><Link href={`/quran?page=${item.page}&verse=${encodeURIComponent(item.verseKey)}`} className="flex min-h-11 items-center rounded-xl bg-primary-900 px-4 text-sm font-bold text-white">افتح الآية</Link><button onClick={() => { removeBookmark(item.verseKey); setBookmarks(getBookmarks()); }} className="min-h-11 rounded-xl border border-outline px-4 text-sm dark:border-outline-night">إزالة</button></div></article>)}</div> : <div className="rounded-2xl border border-outline bg-surface p-6 text-center dark:border-outline-night dark:bg-surface-night"><p className="font-semibold">لا توجد آيات محفوظة بعد.</p><Link href="/quran" className="mt-3 inline-flex min-h-11 items-center font-bold text-primary-700 dark:text-primary-300">افتح المصحف</Link></div>}</div>;
}
