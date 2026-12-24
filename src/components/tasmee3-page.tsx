"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getLocalVerses, type QuranVerse } from "@/lib/arabic-search";
import {
  getTasmee3Mistakes,
  getTasmee3Selection,
  saveTasmee3Mistakes,
  saveTasmee3Selection,
  type Tasmee3Mistake,
} from "@/lib/storage";

type Surah = { number: number; name_arabic: string; name_english: string; verses_count: number };

const digits = (value: number) => value.toLocaleString("ar-EG");
const verseKeyOf = (verse: QuranVerse) => `${verse.chapter}:${verse.verse}`;
const EMPTY_KEYS: ReadonlySet<string> = new Set();
const EMPTY_VERSES: QuranVerse[] = [];

// First-release tasmee3: no model and no microphone. The user recites from
// memory, taps a marker to check an ayah, and marks his own mistakes by hand;
// the collected errors stay on the device (localStorage) for later review.
// Ayah text comes from the local Tanzil snapshot, the same source the Quran
// search and offline reader use, so the page works without the network once
// the snapshot is cached.
export function Tasmee3Page() {
  const [surahs, setSurahs] = useState<Surah[]>([]);
  const [surah, setSurah] = useState(1);
  const [fromAyah, setFromAyah] = useState(1);
  const [toAyah, setToAyah] = useState(7);
  const [surahsError, setSurahsError] = useState("");
  const [reloadCount, setReloadCount] = useState(0);
  // Loaded verses and the reveal/mark state are tagged with the range they
  // belong to, so changing the range resets them by derivation instead of
  // setState calls inside an effect.
  const [loaded, setLoaded] = useState<{ key: string; verses: QuranVerse[]; error: string } | null>(null);
  const [revealedState, setRevealedState] = useState<{ key: string; keys: ReadonlySet<string> }>({ key: "", keys: new Set() });
  const [markedState, setMarkedState] = useState<{ key: string; keys: ReadonlySet<string> }>({ key: "", keys: new Set() });
  const [mistakes, setMistakes] = useState<Tasmee3Mistake[]>([]);
  const restoredRef = useRef(false);
  const verseRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const currentSurah = surahs[surah - 1];
  const versesCount = currentSurah?.verses_count ?? toAyah;
  // The range is clamped by derivation: a restored or edited range can never
  // point past the surah's last ayah or run backwards.
  const safeFrom = Math.min(fromAyah, versesCount);
  const safeTo = Math.max(safeFrom, Math.min(toAyah, versesCount));
  const rangeKey = `${surah}:${safeFrom}:${safeTo}:${reloadCount}`;
  const loading = loaded?.key !== rangeKey;
  const verses = loading ? EMPTY_VERSES : loaded.verses;
  const error = loading ? "" : loaded.error;
  const revealed = revealedState.key === rangeKey ? revealedState.keys : EMPTY_KEYS;
  const sessionMarked = markedState.key === rangeKey ? markedState.keys : EMPTY_KEYS;
  const setRevealed = useCallback(
    (update: (current: ReadonlySet<string>) => ReadonlySet<string>) =>
      setRevealedState((current) => ({ key: rangeKey, keys: update(current.key === rangeKey ? current.keys : EMPTY_KEYS) })),
    [rangeKey],
  );
  const setSessionMarked = useCallback(
    (update: (current: ReadonlySet<string>) => ReadonlySet<string>) =>
      setMarkedState((current) => ({ key: rangeKey, keys: update(current.key === rangeKey ? current.keys : EMPTY_KEYS) })),
    [rangeKey],
  );

  // Restore the saved range and collected errors once, after mount, so the
  // first client render matches the server render.
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setMistakes(getTasmee3Mistakes());
      const saved = getTasmee3Selection();
      if (saved) {
        setSurah(saved.surah);
        setFromAyah(saved.fromAyah);
        setToAyah(saved.toAyah);
      }
      restoredRef.current = true;
    });
    fetch("/data/surahs.json", { cache: "force-cache" })
      .then((response) => {
        if (!response.ok) throw new Error("surahs unavailable");
        return response.json() as Promise<Surah[]>;
      })
      .then(setSurahs)
      .catch(() => setSurahsError("تعذّر تحميل قائمة السور، لكن التسميع يعمل بالنطاق الحالي."));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    let active = true;
    if (restoredRef.current) saveTasmee3Selection({ surah, fromAyah: safeFrom, toAyah: safeTo });
    getLocalVerses(surah, safeFrom, safeTo)
      .then((loadedVerses) => {
        if (!active) return;
        setLoaded({
          key: rangeKey,
          verses: loadedVerses,
          error: loadedVerses.length === 0 ? "لم تظهر آيات لهذا النطاق. اختر سورة ونطاقًا آخر." : "",
        });
      })
      .catch(() => {
        if (active) setLoaded({ key: rangeKey, verses: [], error: "تعذّر تحميل نص الآيات. تحقق من اتصالك ثم أعد المحاولة." });
      });
    return () => {
      active = false;
    };
  }, [surah, safeFrom, safeTo, rangeKey]);

  const chooseSurah = (next: number) => {
    const item = surahs[next - 1];
    setSurah(next);
    setFromAyah(1);
    // A short first chunk for long surahs; the range stays editable below.
    setToAyah(item ? Math.min(item.verses_count, 10) : 1);
  };

  const toggleReveal = useCallback((verseKey: string) => {
    setRevealed((current) => {
      const next = new Set(current);
      if (next.has(verseKey)) next.delete(verseKey);
      else next.add(verseKey);
      return next;
    });
  }, [setRevealed]);

  const revealNext = useCallback(() => {
    const nextVerse = verses.find((verse) => !revealed.has(verseKeyOf(verse)));
    if (!nextVerse) return;
    const verseKey = verseKeyOf(nextVerse);
    setRevealed((current) => new Set(current).add(verseKey));
    verseRefs.current[verseKey]?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [verses, revealed, setRevealed]);

  const showAll = useCallback(() => setRevealed(() => new Set(verses.map(verseKeyOf))), [verses, setRevealed]);
  const hideAll = useCallback(() => setRevealed(() => new Set()), [setRevealed]);

  // Marking is manual: one count per session (per loaded range). Tapping a
  // marked ayah again in the same session undoes that session's mark.
  const toggleMistake = useCallback(
    (verse: QuranVerse) => {
      const verseKey = verseKeyOf(verse);
      const unmarking = sessionMarked.has(verseKey);
      setSessionMarked((current) => {
        const next = new Set(current);
        if (unmarking) next.delete(verseKey);
        else next.add(verseKey);
        return next;
      });
      setMistakes((current) => {
        const existing = current.find((item) => item.verseKey === verseKey);
        let next: Tasmee3Mistake[];
        if (unmarking) {
          next = existing && existing.count > 1
            ? current.map((item) => (item.verseKey === verseKey ? { ...item, count: item.count - 1 } : item))
            : current.filter((item) => item.verseKey !== verseKey);
        } else if (existing) {
          next = current.map((item) =>
            item.verseKey === verseKey
              ? { ...item, text: verse.text, count: item.count + 1, lastMarkedAt: new Date().toISOString() }
              : item,
          );
        } else {
          next = [...current, { verseKey, text: verse.text, count: 1, lastMarkedAt: new Date().toISOString() }];
        }
        saveTasmee3Mistakes(next);
        return next;
      });
    },
    [sessionMarked, setSessionMarked],
  );

  const removeMistake = useCallback((verseKey: string) => {
    setSessionMarked((current) => {
      const next = new Set(current);
      next.delete(verseKey);
      return next;
    });
    setMistakes((current) => {
      const next = current.filter((item) => item.verseKey !== verseKey);
      saveTasmee3Mistakes(next);
      return next;
    });
  }, [setSessionMarked]);

  const clearMistakes = useCallback(() => {
    if (!window.confirm("حذف كل الأخطاء المجمّعة؟")) return;
    setSessionMarked(() => new Set());
    setMistakes([]);
    saveTasmee3Mistakes([]);
  }, [setSessionMarked]);

  const reviewMistake = useCallback((verseKey: string) => {
    const [mistakeSurah, mistakeAyah] = verseKey.split(":").map(Number);
    setSurah(mistakeSurah);
    setFromAyah(mistakeAyah);
    setToAyah(mistakeAyah);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const ayahOptions = useMemo(
    () => Array.from({ length: versesCount }, (_, index) => index + 1),
    [versesCount],
  );
  const revealedCount = verses.filter((verse) => revealed.has(verseKeyOf(verse))).length;
  const allRevealed = verses.length > 0 && revealedCount === verses.length;
  const surahName = useCallback(
    (number: number) => surahs[number - 1]?.name_arabic ?? `سورة ${digits(number)}`,
    [surahs],
  );

  const selectClassName =
    "min-h-11 w-full rounded-xl border border-outline bg-surface px-3 text-sm dark:border-outline-night dark:bg-surface-night";
  const controlClassName =
    "min-h-11 rounded-xl border border-outline bg-surface px-4 text-sm font-semibold transition hover:border-gold disabled:cursor-not-allowed disabled:opacity-50 dark:border-outline-night dark:bg-surface-night";

  const controls = (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={revealNext} disabled={loading || verses.length === 0 || allRevealed} className="min-h-11 rounded-xl bg-primary-900 px-4 text-sm font-bold text-white transition disabled:cursor-not-allowed disabled:opacity-50">
        إظهار التالية
      </button>
      <button type="button" onClick={showAll} disabled={loading || verses.length === 0 || allRevealed} className={controlClassName}>
        إظهار الكل
      </button>
      <button type="button" onClick={hideAll} disabled={loading || revealedCount === 0} className={controlClassName}>
        إخفاء الكل
      </button>
      <span className="text-xs font-semibold text-ink-muted dark:text-ink-night-muted" role="status">
        ظهرت {digits(revealedCount)} من {digits(verses.length)} آية
      </span>
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-3xl">
      <header className="mb-5">
        <h1 className="text-2xl font-bold">التسميع</h1>
        <p className="mt-2 text-sm leading-7 text-ink-muted dark:text-ink-night-muted">
          سمّع من حفظك والآيات مخفية، واضغط علامة الآية لتظهرها وتتحقق، وعلّم بنفسك على مواضع الخطأ لتتجمع هنا للمراجعة.
        </p>
        {surahsError && <p role="status" className="mt-2 text-xs font-semibold text-warning">{surahsError}</p>}
      </header>

      <section aria-label="اختيار السورة والنطاق" className="mb-5 rounded-2xl border border-outline bg-surface p-4 dark:border-outline-night dark:bg-surface-night">
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
          <div>
            <label htmlFor="tasmee3-surah" className="mb-1 block text-xs font-semibold text-ink-muted dark:text-ink-night-muted">السورة</label>
            <select id="tasmee3-surah" value={surah} onChange={(event) => chooseSurah(Number(event.target.value))} className={selectClassName}>
              {surahs.length === 0 && <option value={surah}>{surahName(surah)}</option>}
              {surahs.map((item) => (
                <option key={item.number} value={item.number}>
                  {digits(item.number)}. {item.name_arabic} ({digits(item.verses_count)} آية)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="tasmee3-from" className="mb-1 block text-xs font-semibold text-ink-muted dark:text-ink-night-muted">من آية</label>
            <select id="tasmee3-from" value={safeFrom} onChange={(event) => setFromAyah(Number(event.target.value))} className={selectClassName}>
              {ayahOptions.map((ayah) => (
                <option key={ayah} value={ayah}>{digits(ayah)}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="tasmee3-to" className="mb-1 block text-xs font-semibold text-ink-muted dark:text-ink-night-muted">إلى آية</label>
            <select id="tasmee3-to" value={safeTo} onChange={(event) => setToAyah(Number(event.target.value))} className={selectClassName}>
              {ayahOptions.map((ayah) => (
                <option key={ayah} value={ayah}>{digits(ayah)}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="mt-4">{controls}</div>
      </section>

      {loading && <p role="status" className="py-16 text-center text-sm text-ink-muted dark:text-ink-night-muted">جارٍ تحميل الآيات…</p>}

      {!loading && error && (
        <div className="rounded-2xl border border-outline bg-surface p-6 text-center dark:border-outline-night dark:bg-surface-night">
          <p role="alert" className="text-sm leading-7">{error}</p>
          <button type="button" onClick={() => setReloadCount((count) => count + 1)} className="mt-4 min-h-11 rounded-xl bg-primary-900 px-5 text-sm font-bold text-white">
            إعادة المحاولة
          </button>
        </div>
      )}

      {!loading && !error && verses.length > 0 && (
        <>
          {safeFrom === 1 && surah !== 1 && surah !== 9 && (
            <p className="mb-4 text-center font-amiri text-2xl leading-[2]">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</p>
          )}
          <ol className="space-y-3">
            {verses.map((verse) => {
              const verseKey = verseKeyOf(verse);
              const isRevealed = revealed.has(verseKey);
              const isMarked = sessionMarked.has(verseKey);
              return (
                <li key={verseKey}>
                  <div
                    ref={(element) => {
                      verseRefs.current[verseKey] = element;
                    }}
                    className={`flex items-start gap-3 rounded-2xl border p-4 transition-colors ${
                      isMarked
                        ? "border-error/50 bg-error/5 dark:border-error/60"
                        : "border-outline bg-surface dark:border-outline-night dark:bg-surface-night"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleReveal(verseKey)}
                      aria-expanded={isRevealed}
                      aria-label={`${isRevealed ? "إخفاء" : "إظهار"} الآية ${digits(verse.verse)} من سورة ${surahName(verse.chapter)}`}
                      className={`grid size-11 shrink-0 place-items-center rounded-full border text-sm font-bold transition ${
                        isRevealed
                          ? "border-gold bg-gold-light text-gold dark:border-primary-300/50 dark:bg-primary-300/10 dark:text-primary-300"
                          : "border-outline bg-surface-canvas text-ink-muted hover:border-gold dark:border-outline-night dark:bg-surface-night-canvas dark:text-ink-night-muted"
                      }`}
                    >
                      {digits(verse.verse)}
                    </button>
                    <div className="min-w-0 flex-1">
                      {isRevealed ? (
                        <button
                          type="button"
                          onClick={() => toggleReveal(verseKey)}
                          aria-label={`إخفاء الآية ${digits(verse.verse)}`}
                          className="block w-full text-right font-amiri text-2xl leading-[2.2]"
                        >
                          {verse.text} <span className="text-gold dark:text-primary-300">﴿{digits(verse.verse)}﴾</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => toggleReveal(verseKey)}
                          aria-label={`إظهار الآية ${digits(verse.verse)}`}
                          className="flex min-h-11 w-full items-center gap-3 text-right"
                        >
                          <span aria-hidden="true" className="select-none tracking-[0.35em] text-ink-muted/60 dark:text-ink-night-muted/60">••••••••</span>
                          <span className="text-xs font-semibold text-ink-muted dark:text-ink-night-muted">اضغط للإظهار</span>
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleMistake(verse)}
                      aria-pressed={isMarked}
                      aria-label={`${isMarked ? "إلغاء تعليم" : "تعليم"} الآية ${digits(verse.verse)} كخطأ`}
                      className={`min-h-11 shrink-0 rounded-xl px-3 text-xs font-bold transition ${
                        isMarked
                          ? "bg-error text-white"
                          : "border border-outline text-ink-muted hover:border-error hover:text-error dark:border-outline-night dark:text-ink-night-muted"
                      }`}
                    >
                      {isMarked ? "خطأ ✓" : "علّم خطأ"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="mt-5">{controls}</div>
        </>
      )}

      <section aria-label="الأخطاء المجمّعة" className="mt-8 rounded-2xl border border-outline bg-surface p-4 dark:border-outline-night dark:bg-surface-night">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold">
            الأخطاء المجمّعة{" "}
            <span className="text-sm font-semibold text-ink-muted dark:text-ink-night-muted">({digits(mistakes.length)})</span>
          </h2>
          {mistakes.length > 0 && (
            <button type="button" onClick={clearMistakes} className="min-h-11 rounded-xl px-3 text-xs font-bold text-error hover:bg-error/10">
              حذف الكل
            </button>
          )}
        </div>
        {mistakes.length === 0 ? (
          <p className="mt-3 text-sm leading-7 text-ink-muted dark:text-ink-night-muted">
            لا أخطاء مجمّعة بعد. أثناء التسميع اضغط «علّم خطأ» عند الآية التي أخطأت فيها، وستبقى محفوظة على هذا الجهاز للمراجعة.
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {mistakes.map((mistake) => {
              const [mistakeSurah, mistakeAyah] = mistake.verseKey.split(":").map(Number);
              return (
                <li key={mistake.verseKey} className="rounded-xl border border-outline p-3 dark:border-outline-night">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                    <span className="text-primary-700 dark:text-primary-300">
                      {surahName(mistakeSurah)} · الآية {digits(mistakeAyah)}
                    </span>
                    {mistake.count > 1 && (
                      <span className="rounded-full bg-error/10 px-2 py-0.5 text-error">تكرر {digits(mistake.count)} مرات</span>
                    )}
                    <span className="ms-auto flex gap-1">
                      <button type="button" onClick={() => reviewMistake(mistake.verseKey)} className="min-h-11 rounded-lg px-3 text-xs font-bold text-primary-700 hover:bg-primary-100 dark:text-primary-300 dark:hover:bg-surface-night-high">
                        سمّعها
                      </button>
                      <button type="button" onClick={() => removeMistake(mistake.verseKey)} aria-label={`حذف خطأ ${surahName(mistakeSurah)} الآية ${digits(mistakeAyah)}`} className="min-h-11 rounded-lg px-3 text-xs font-bold text-error hover:bg-error/10">
                        حذف
                      </button>
                    </span>
                  </div>
                  <p className="mt-1 font-amiri text-xl leading-[2.1]">{mistake.text}</p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
