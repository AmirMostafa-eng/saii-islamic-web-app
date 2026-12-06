"use client";

import { useMemo, useState } from "react";
import { normalizeArabic } from "@/lib/arabic-search";
import { nawawiHadiths } from "@/lib/hadith-nawawi";

const LONG = 700;
const digits = (value: number) => value.toLocaleString("ar-EG", { useGrouping: false });

export function HadithPage() {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const term = normalizeArabic(query);
  const list = useMemo(
    () => (term ? nawawiHadiths.filter((item) => normalizeArabic(`${item.title} ${item.text}`).includes(term)) : nawawiHadiths),
    [term],
  );

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-primary-900 dark:text-ink-night lg:text-3xl">الأحاديث</h1>
        <p className="mt-1 text-sm leading-7 text-ink-muted dark:text-ink-night-muted">من الأربعين النووية، ما رواه البخاري أو مسلم فقط.</p>
      </header>

      <label className="block">
        <span className="sr-only">ابحث في الأحاديث</span>
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ابحث في الأحاديث" className="min-h-12 w-full rounded-xl border border-outline bg-surface px-4 text-sm dark:border-outline-night dark:bg-surface-night" />
      </label>

      {list.length === 0 ? <p role="status" className="py-8 text-center text-sm text-ink-muted dark:text-ink-night-muted">لا توجد نتائج</p> : null}

      <div className="space-y-3">
        {list.map((item) => {
          const long = item.text.length > LONG;
          const expanded = open === item.n;
          return (
            <article key={item.n} className="rounded-2xl border border-outline bg-surface p-4 shadow-calm dark:border-outline-night dark:bg-surface-night sm:p-5">
              <h2 className="font-bold text-primary-900 dark:text-ink-night">{digits(item.n)}. {item.title}</h2>
              <p lang="ar" className={`mt-3 font-quran text-lg leading-[2.2] text-primary-900 dark:text-ink-night sm:text-xl ${long && !expanded ? "line-clamp-5" : ""}`}>{item.text}</p>
              {long ? (
                <button type="button" onClick={() => setOpen(expanded ? null : item.n)} aria-expanded={expanded} className="mt-1 min-h-11 text-sm font-semibold text-primary-700 dark:text-primary-300">{expanded ? "إخفاء" : "قراءة المزيد"}</button>
              ) : null}
              <p className="mt-2 text-xs leading-6 text-ink-muted dark:text-ink-night-muted">
                الأربعون النووية، حديث {digits(item.n)} · رواه {item.source} · {item.grade}<br />{item.book} · {item.referenceLabel} ·{" "}
                <a href={item.url} target="_blank" rel="noreferrer" className="font-semibold text-primary-700 underline dark:text-primary-300">المصدر</a>
              </p>
              <p className="mt-1 text-xs leading-6 text-ink-muted dark:text-ink-night-muted">{item.wordingNote} <a href={`https://sunnah.com/nawawi40:${item.n}`} target="_blank" rel="noreferrer" className="underline">لفظ النووي</a></p>
            </article>
          );
        })}
      </div>
    </div>
  );
}
