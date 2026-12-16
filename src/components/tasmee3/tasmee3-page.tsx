"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ensurePageFont, qcfFamily } from "@/components/quran-experience";
import { getTasmee3LastPage, saveTasmee3LastPage } from "@/lib/storage";

type Word = {
  verse_key?: string;
  surah_number?: number;
  ayah_number?: number;
  text_uthmani?: string;
  code_v2?: string;
  line_number: number;
  char_type_name: string;
};

type Payload = {
  verses?: Array<{ verse_key?: string; verse_number: number; words?: Word[] }>;
  data?: { words?: Word[] };
};

function flatten(payload: Payload | null): Word[] {
  if (!payload) return [];
  if (payload.verses) {
    return payload.verses.flatMap((verse) =>
      (verse.words ?? []).map((word) => ({
        ...word,
        verse_key: word.verse_key ?? verse.verse_key,
        ayah_number: word.ayah_number ?? verse.verse_number,
        surah_number: word.surah_number ?? (verse.verse_key ? Number(verse.verse_key.split(":")[0]) : undefined),
      })),
    );
  }
  return payload.data?.words ?? [];
}

function byLine(words: Word[]) {
  const lines = new Map<number, Word[]>();
  words.forEach((word) => {
    const items = lines.get(word.line_number) ?? [];
    items.push(word);
    lines.set(word.line_number, items);
  });
  return [...lines.entries()].sort(([a], [b]) => a - b);
}

function ayahNumber(verseKey: string) {
  return Number(verseKey.split(":")[1] ?? 0);
}

/**
 * التسميع: hide and reveal, without any model.
 *
 * The page draws a Mushaf page with every word hidden and the ayah numbers
 * showing. Tapping an ayah number reveals that ayah and everything before it on
 * the page; tapping it again hides it and everything after it. The status line
 * gives the position on the page, never the word.
 */
export function Tasmee3Page() {
  const [page, setPage] = useState(1);
  const [payload, setPayload] = useState<Payload | null>(null);
  const [fontReady, setFontReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [revealedTo, setRevealedTo] = useState("");

  const words = useMemo(() => flatten(payload), [payload]);
  const ayahs = useMemo(
    () => [...new Set(words.map((word) => word.verse_key).filter((key): key is string => Boolean(key)))],
    [words],
  );
  const revealedIndex = ayahs.indexOf(revealedTo);

  const loadPage = useCallback(async (target: number) => {
    const safe = Math.max(1, Math.min(604, target));
    setPage(safe);
    saveTasmee3LastPage(safe);
    setRevealedTo("");
    setLoading(true);
    setFontReady(false);
    setPayload(null);
    void ensurePageFont(safe).then(() => setFontReady(true));
    try {
      const response = await fetch(`/api/quran/page/${safe}`, { cache: "force-cache" });
      if (!response.ok) throw new Error("تعذر تحميل الصفحة");
      const data = (await response.json()) as Payload;
      setPayload(data);
    } catch {
      setPayload(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requested = Number(params.get("page"));
    const start = requested >= 1 && requested <= 604 ? requested : getTasmee3LastPage();
    void loadPage(start);
  }, [loadPage]);

  const toggleAyah = (verseKey: string) => {
    const index = ayahs.indexOf(verseKey);
    if (index < 0) return;
    setRevealedTo(index === revealedIndex ? ayahs[index - 1] ?? "" : verseKey);
  };

  const shown = revealedIndex + 1;
  const status = revealedTo
    ? `الآية ${ayahNumber(revealedTo).toLocaleString("ar-EG")} من ${ayahs.length.toLocaleString("ar-EG")} على هذه الصفحة`
    : ayahs.length
      ? `لم يظهر شيء بعد — اضغط رقم آية ليظهر ما قبله`
      : "";

  return (
    <div dir="rtl" className="mx-auto max-w-5xl">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="mb-2 text-xs font-bold text-gold">تسميع من الحفظ</p>
          <h1 className="text-3xl font-bold text-primary-900 dark:text-primary-200">التسميع</h1>
        </div>
        <div className="flex gap-2">
          <select
            aria-label="اختر سورة"
            className="min-h-11 rounded-xl border border-outline bg-surface px-3 dark:border-outline-night dark:bg-surface-night"
            value=""
            onChange={(event) =>
              fetch(`/api/quran/locate/${event.target.value}`)
                .then((r) => r.json())
                .then((data) => void loadPage(data.verses?.[0]?.page_number ?? page))
                .catch(() => undefined)
            }
          >
            <option value="">اختر سورة</option>
            {Array.from({ length: 114 }, (_, i) => i + 1).map((number) => (
              <option key={number} value={number}>
                {number}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor="tasmee3-page">
            رقم الصفحة
          </label>
          <input
            id="tasmee3-page"
            type="number"
            min={1}
            max={604}
            value={page}
            onChange={(event) => void loadPage(Number(event.target.value))}
            className="h-11 w-24 rounded-xl border border-outline bg-surface text-center dark:border-outline-night dark:bg-surface-night"
          />
        </div>
      </header>

      <section className="rounded-[1.75rem] border border-gold/30 bg-surface-paper p-3 shadow-sm sm:p-8 dark:bg-surface-night-paper">
        {loading && (
          <p role="status" className="py-16 text-center text-sm">
            جارٍ تحميل الصفحة…
          </p>
        )}
        {!loading && words.length === 0 && (
          <p role="alert" className="py-16 text-center text-sm">
            تعذر تحميل هذه الصفحة. تحقق من الاتصال ثم أعد المحاولة.
          </p>
        )}
        {!loading && words.length > 0 && !fontReady && (
          <p role="status" className="py-16 text-center text-sm">
            جارٍ تحميل خط الصفحة…
          </p>
        )}
        {!loading && words.length > 0 && fontReady && (
          <div
            dir="rtl"
            className="mx-auto max-w-3xl text-center"
            style={{ fontFamily: `${qcfFamily(page)}, Amiri, serif`, fontSize: "1.9rem", lineHeight: 2.15 }}
          >
            {byLine(words).map(([lineNumber, lineWords]) => (
              <div key={lineNumber} className="relative min-h-10">
                {lineWords.map((word, index) => {
                  const verseKey = word.verse_key ?? "";
                  const wordIndex = words.indexOf(word);
                  const endsVerse = wordIndex === words.length - 1 || words[wordIndex + 1]?.verse_key !== verseKey;
                  const visible = ayahs.indexOf(verseKey) >= 0 && ayahs.indexOf(verseKey) <= revealedIndex;
                  return (
                    <span key={`${verseKey}-${lineNumber}-${index}`} className="relative me-[0.05em]">
                      {endsVerse && verseKey && (
                        <button
                          type="button"
                          onClick={() => toggleAyah(verseKey)}
                          aria-pressed={verseKey === revealedTo}
                          aria-label={`الآية ${verseKey}`}
                          className={`z-10 mx-1 inline-grid size-11 place-items-center rounded-full align-middle text-[1rem] ${
                            verseKey === revealedTo ? "bg-gold/20 text-primary-900 dark:text-primary-200" : ""
                          }`}
                          style={{ fontFamily: "Amiri, serif" }}
                        >
                          {ayahNumber(verseKey).toLocaleString("ar-EG")}
                        </button>
                      )}
                      {word.char_type_name === "word" && (
                        <span
                          data-ayah={verseKey}
                          data-word-index={wordIndex}
                          className="inline-block"
                          style={{ opacity: visible ? 1 : 0 }}
                        >
                          {word.code_v2 ?? word.text_uthmani}
                        </span>
                      )}
                    </span>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-sm font-bold text-primary-900 dark:text-primary-200">
          {status}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setRevealedTo("")}
            disabled={!revealedTo}
            className="min-h-12 rounded-xl border border-outline px-4 text-sm disabled:opacity-40 dark:border-outline-night"
          >
            إخفاء الكل
          </button>
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => void loadPage(page - 1)}
            className="min-h-12 rounded-xl border border-outline px-4 text-sm disabled:opacity-40 dark:border-outline-night"
          >
            الصفحة السابقة
          </button>
          <button
            type="button"
            disabled={page >= 604}
            onClick={() => void loadPage(page + 1)}
            className="min-h-12 rounded-xl border border-outline px-4 text-sm disabled:opacity-40 dark:border-outline-night"
          >
            الصفحة التالية
          </button>
        </div>
      </div>

      <p className="mt-4 text-xs text-ink-muted dark:text-ink-night-muted">
        {shown > 0
          ? `ظهر ${shown.toLocaleString("ar-EG")} من ${ayahs.length.toLocaleString("ar-EG")} آية على هذه الصفحة.`
          : "الصفحة مخفية كلها حتى تضغط رقم آية."}{" "}
        <Link className="underline" href="/quran">
          العودة للمصحف
        </Link>
      </p>
    </div>
  );
}
