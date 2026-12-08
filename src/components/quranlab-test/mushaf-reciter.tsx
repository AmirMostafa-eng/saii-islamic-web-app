"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { SurahBanner, ensurePageFont, qcfFamily, qcfGlyphText } from "@/components/quran-experience";
import { KEY_STORAGE, useQuranLabEngine } from "./use-quranlab";
import { useTilawaEngine, type EngineMistake, type EngineSignal, type EngineWord } from "./use-tilawa";

type Surah = { number: number; name_arabic: string; name_english: string; verses_count: number; revelation_place: string; pages: [number, number] };
type Word = {
  code_v2?: string;
  text_uthmani: string;
  line_number: number;
  verse_key?: string;
  char_type_name: string;
};
type PagePayload = { verses?: Array<{ verse_key?: string; page_number?: number; words?: Word[] }> };
type FlatWord = Word & { ayah: number; surah: number; index: number; word: number; end: boolean };

const LAST_PAGE = 604;

const MISTAKE_LABEL: Record<string, string> = {
  wrong_word: "كلمة غلط",
  omitted_word: "كلمة ناقصة",
  added_word: "كلمة زيادة",
  skipped_passage: "مقطع اتخطى",
};

/** The words of the passage being tested, in mushaf order, ayah numbers only. */
function passageWords(startAyah: number | null, words: FlatWord[]): EngineWord[] {
  if (!startAyah) return [];
  return words.filter((word) => !word.end && word.ayah >= startAyah).map((word) => ({ ayah: word.ayah, word: word.word }));
}

function placeOf(list: EngineWord[], ref: EngineWord): number {
  return list.findIndex((word) => word.ayah === ref.ayah && word.word === ref.word);
}

/** The word that is due next: the one after the last word said in order. */
function nextDue(after: EngineWord | null, list: EngineWord[]): EngineWord | null {
  if (!list.length) return null;
  if (!after) return list[0];
  const index = placeOf(list, after);
  if (index < 0) return list[0];
  return list[index + 1] ?? null;
}

/** The word just before this one, so a word the model says was wrong can go dark again. */
function before(ref: EngineWord, list: EngineWord[]): EngineWord | null {
  const index = placeOf(list, ref);
  if (index <= 0) return null;
  return list[index - 1] ?? null;
}

const digits = (value: number) => value.toLocaleString("ar-EG");

export function MushafReciter() {
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [surahs, setSurahs] = useState<Surah[]>([]);
  const [payload, setPayload] = useState<PagePayload | null>(null);
  const [fontPage, setFontPage] = useState(0);
  const [pageError, setPageError] = useState<string | null>(null);
  const [engine, setEngine] = useState<"tilawa" | "quranlab">("tilawa");
  const [revealedUpto, setRevealedUpto] = useState(0);
  const [said, setSaid] = useState<{ ayah: number; word: number } | null>(null);
  const [waiting, setWaiting] = useState(false);
  const lastHeardRef = useRef(0);
  const [progress, setProgress] = useState<{ loaded: number; total: number } | null>(null);
  const [keyInput, setKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [mistakes, setMistakes] = useState<EngineMistake[]>([]);
  const [showMistakes, setShowMistakes] = useState(false);
  const saidRef = useRef<EngineWord | null>(null);
  const startAyahRef = useRef<number | null>(null);

  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "",
  );

  useEffect(() => {
    fetch("/data/surahs.json")
      .then((response) => response.json())
      .then(setSurahs)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let alive = true;
    fetch(`/api/quran/page/${page}`)
      .then(async (response) => {
        const data = (await response.json()) as PagePayload & { error?: string };
        if (!response.ok) throw new Error(data.error ?? "تعذّر تحميل الصفحة");
        if (!alive) return;
        setPageError(null);
        setPayload(data);
        await ensurePageFont(page);
        if (alive) setFontPage(page);
      })
      .catch((value: unknown) => {
        if (alive) setPageError(value instanceof Error ? value.message : "تعذّر تحميل الصفحة");
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [page, reload]);

  const words = useMemo<FlatWord[]>(() => {
    const out: FlatWord[] = [];
    for (const verse of payload?.verses ?? []) {
      const [surahNumber, ayahNumber] = (verse.verse_key ?? "0:0").split(":").map(Number);
      let counter = 0;
      for (const word of verse.words ?? []) {
        const end = word.char_type_name === "end";
        if (!end) counter += 1;
        out.push({ ...word, ayah: ayahNumber, surah: surahNumber, index: out.length, word: counter, end });
      }
    }
    return out;
  }, [payload]);

  const lines = useMemo(() => {
    const map = new Map<number, FlatWord[]>();
    for (const word of words) {
      const line = map.get(word.line_number) ?? [];
      line.push(word);
      map.set(word.line_number, line);
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [words]);

  const ayahOrder = useMemo(() => {
    const seen: number[] = [];
    for (const word of words) if (!word.end && !seen.includes(word.ayah)) seen.push(word.ayah);
    return seen;
  }, [words]);

  const wordCount = useCallback((ayah: number) => words.filter((word) => !word.end && word.ayah === ayah).length, [words]);

  const startAyah = ayahOrder.find((ayah) => ayah > revealedUpto) ?? null;
  useEffect(() => {
    startAyahRef.current = startAyah;
  }, [startAyah]);
  const endAyah = ayahOrder.length ? ayahOrder[ayahOrder.length - 1] : null;
  const surahNumber = words[0]?.surah ?? 1;
  const surah = surahs.find((item) => item.number === surahNumber);

  const onSignal = useCallback(
    (signal: EngineSignal) => {
      const observed = signal.observed;
      if (!observed) return;
      const list = passageWords(startAyahRef.current, words);
      // Strict sequence: a word only counts when it is the word that is due. Anything
      // else is ignored, so a skipped word or a skipped ayah never becomes visible.
      const due = nextDue(saidRef.current, list);
      if (due && observed.ayah === due.ayah && observed.word === due.word) {
        saidRef.current = due;
        lastHeardRef.current = Date.now();
        setSaid(due);
        setWaiting(false);
        return;
      }
      setWaiting(true);
    },
    [words],
  );

  const onMistake = useCallback(
    (mistake: EngineMistake) => {
      setMistakes((previous) => [...previous.slice(-24), mistake]);
      const judged = mistake.errorClass === "wrong_word" || mistake.errorClass === "omitted_word" || mistake.errorClass === "skipped_passage";
      if (!judged) return;
      const list = passageWords(startAyahRef.current, words);
      const current = saidRef.current;
      // A word the model confirmed as wrong, missing or skipped cannot stay on the page:
      // pull the reveal back to the word before it and wait there.
      if (current && placeOf(list, mistake.location) >= 0 && placeOf(list, current) >= placeOf(list, mistake.location)) {
        const previous = before(mistake.location, list);
        saidRef.current = previous;
        setSaid(previous);
      }
      setWaiting(true);
    },
    [words],
  );

  const onProgress = useCallback((loaded: number, total: number) => setProgress({ loaded, total }), []);

  const tilawa = useTilawaEngine({ onSignal, onMistake, onProgress });
  const quranlab = useQuranLabEngine({ onSignal, onMistake, onProgress });

  const active = engine === "tilawa" ? tilawa : quranlab;
  const listening = active.phase === "listening";
  const preparing = active.phase === "loading";

  const passage = useMemo(() => passageWords(startAyah, words), [startAyah, words]);
  const dueWord = nextDue(said, passage);
  // The page holds at the word it is waiting on: the due word stays dark and the line
  // names its place, so a word the model did not catch looks the same as a wrong one.
  const held = waiting && listening ? dueWord : null;

  useEffect(() => {
    if (!listening) return;
    const id = setInterval(() => {
      if (Date.now() - lastHeardRef.current > 2600) setWaiting(true);
    }, 600);
    return () => clearInterval(id);
  }, [listening]);


  // One way only: tapping reveals and moves the start forward. Nothing on the page
  // hides a revealed ayah again except leaving the page.
  const tapAyah = useCallback(
    (ayah: number) => {
      if (listening) return;
      if (ayah <= revealedUpto) return;
      setRevealedUpto(ayah);
      setSaid(null);
      saidRef.current = null;
      setWaiting(false);
    },
    [listening, revealedUpto],
  );

  const startTake = useCallback(() => {
    if (!startAyah || !endAyah) return;
    setSaid(null);
    saidRef.current = null;
    setWaiting(false);
    lastHeardRef.current = Date.now();
    setProgress(null);
    setMistakes([]);
    if (engine === "tilawa") {
      tilawa.start(surahNumber, startAyah, endAyah);
      return;
    }
    if (!window.localStorage.getItem(KEY_STORAGE)) {
      setShowKey(true);
      return;
    }
    void quranlab.start(surahNumber, startAyah, endAyah);
  }, [endAyah, engine, quranlab, startAyah, surahNumber, tilawa]);

  const visible = (word: FlatWord) => {
      if (word.end) return true;
      // A word the model is still waiting on never shows, even if a loose match
      // reported it: the position holds there until he says it.
      if (held && word.ayah === held.ayah && word.word === held.word) return false;
      if (word.ayah <= revealedUpto) return true;
      if (!said) return false;
      if (word.ayah < said.ayah) return true;
      if (word.ayah === said.ayah) return word.word <= said.word;
      return false;
  };

  const status = (() => {
    if (active.error) return active.error;
    if (preparing && progress) return `بينزّل الموديل ${(progress.loaded / 1048576).toFixed(1)} من ${(progress.total / 1048576).toFixed(1)} ميجا`;
    if (preparing) return "بيجهّز المحرك…";
    if (listening) {
      if (held) return `واقف عند الكلمة ${digits(held.word)} من ${digits(wordCount(held.ayah))} · الآية ${digits(held.ayah)} · مستني الكلمة دي بالترتيب`;
      if (said) return `الكلمة ${digits(said.word)} من ${digits(wordCount(said.ayah))} · الآية ${digits(said.ayah)}`;
      return "بيسمع…";
    }
    if (!startAyah) return "آخر آية في الصفحة مختارة، اختار آية قبلها";
    if (revealedUpto) return `هتبدأ من الآية ${digits(startAyah)}`;
    return "دُس على آية تبدأ منها";
  })();

  const markedWord = !listening && startAyah ? words.find((word) => !word.end && word.ayah === startAyah) : null;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-28 pt-5">
      <header className="rounded-2xl border border-gold/30 bg-surface-paper p-3 dark:border-outline-night dark:bg-surface-night-paper">
        <div className="flex items-center justify-between gap-2">
          <h1 className="font-brand text-lg leading-none text-primary-900 dark:text-primary-300">{surah?.name_arabic ?? "المصحف"}</h1>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setPage((value) => Math.min(LAST_PAGE, value + 1));
                setRevealedUpto(0);
                setSaid(null);
                setWaiting(false);
              }}
              disabled={page >= LAST_PAGE}
              aria-label="الصفحة اللي بعدها"
              className="flex size-8 items-center justify-center rounded-full border border-gold/40 text-sm text-gold disabled:opacity-40 dark:border-outline-night"
            >
              ›
            </button>
            <span className="min-w-16 text-center text-xs font-semibold text-ink-muted dark:text-ink-night-muted">الصفحة {digits(page)}</span>
            <button
              type="button"
              onClick={() => {
                setPage((value) => Math.max(1, value - 1));
                setRevealedUpto(0);
                setSaid(null);
                setWaiting(false);
              }}
              disabled={page <= 1}
              aria-label="الصفحة اللي قبلها"
              className="flex size-8 items-center justify-center rounded-full border border-gold/40 text-sm text-gold disabled:opacity-40 dark:border-outline-night"
            >
              ‹
            </button>
          </div>
        </div>

        <div className="mt-2 flex items-center gap-2">
          <div className="flex rounded-full border border-outline bg-surface-high p-0.5 dark:border-outline-night dark:bg-surface-night-high">
            {(["tilawa", "quranlab"] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setEngine(item)}
                disabled={listening}
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors disabled:opacity-60 ${
                  engine === item ? "bg-primary-900 text-white dark:bg-primary-500" : "text-ink-muted dark:text-ink-night-muted"
                }`}
              >
                {item === "tilawa" ? "Tilawa" : "Quran Lab"}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => (listening ? void active.stop() : startTake())}
            disabled={preparing || fontPage !== page || Boolean(pageError) || (!listening && !startAyah)}
            className={`min-h-11 flex-1 rounded-full text-sm font-bold disabled:opacity-50 ${
              listening
                ? "bg-surface-paper text-primary-900 ring-1 ring-gold/60 dark:bg-surface-night-high dark:text-ink-night"
                : "bg-primary-900 text-white"
            }`}
          >
            {preparing ? "بيجهّز…" : listening ? "توقف" : "ابدأ"}
          </button>
        </div>

        <p className="mt-2 h-10 overflow-hidden text-[11px] leading-5 text-ink-muted dark:text-ink-night-muted" role="status">
          {status}
        </p>

        {engine === "quranlab" ? (
          <details
            open={showKey}
            onToggle={(event) => setShowKey((event.currentTarget as HTMLDetailsElement).open)}
            className="mt-2 rounded-xl border border-outline bg-surface p-2 dark:border-outline-night dark:bg-surface-night"
          >
            <summary className="cursor-pointer text-[11px] font-bold text-primary-900 dark:text-primary-300">مفتاح Quran Lab</summary>
            <div className="mt-2 flex gap-2">
              <input
                type="password"
                value={keyInput}
                onChange={(event) => setKeyInput(event.target.value)}
                placeholder="qlk_v1_…"
                dir="ltr"
                autoComplete="off"
                spellCheck={false}
                aria-label="Quran Lab key"
                className="min-h-10 min-w-0 flex-1 rounded-lg border border-outline bg-surface-canvas px-2 text-xs dark:border-outline-night dark:bg-surface-night-canvas"
              />
              <button
                type="button"
                onClick={() => {
                  window.localStorage.setItem(KEY_STORAGE, keyInput.trim());
                  quranlab.setNeedsKey(false);
                  setShowKey(false);
                }}
                className="min-h-10 rounded-lg bg-primary-900 px-3 text-xs font-bold text-white"
              >
                احفظ
              </button>
            </div>
            <p className="mt-1 text-[10px] leading-4 text-ink-muted dark:text-ink-night-muted">
              الأصل اللي يتحط على المفتاح: <code dir="ltr">{origin}</code>
            </p>
          </details>
        ) : null}
      </header>

      <section
        aria-label={`صفحة المصحف ${page}`}
        className="mt-3 rounded-[1.5rem] border border-gold/30 bg-surface-paper px-3 py-4 shadow-sm dark:border-outline-night dark:bg-surface-night-paper sm:px-6 sm:py-6"
      >
        <div className="mb-3 flex items-center justify-between border-b border-gold/30 pb-2 text-[11px] font-semibold text-ink-muted dark:text-ink-night-muted">
          <span>{surah?.name_arabic ?? "المصحف الشريف"}</span>
          <span>الصفحة {digits(page)} من ٦٠٤</span>
        </div>

        {pageError ? (
          <div role="status" className="rounded-xl bg-gold/10 p-4 text-center text-xs leading-6">
            {pageError}
            <button type="button" onClick={() => setReload((value) => value + 1)} className="mt-2 block min-h-10 w-full font-bold text-primary-700 dark:text-primary-300">
              إعادة المحاولة
            </button>
          </div>
        ) : fontPage !== page ? (
          <p role="status" className="py-10 text-center text-xs text-ink-muted dark:text-ink-night-muted">
            بيفتح الصفحة…
          </p>
        ) : (
          <div
            dir="rtl"
            className="mx-auto max-w-3xl space-y-2 text-center"
            style={{ containerType: "inline-size", fontFamily: `${qcfFamily(page)}, Amiri, serif` }}
          >
            {lines.map(([lineNumber, lineWords]) => {
              const first = lineWords[0];
              const opensSurah =
                Boolean(first) && first.ayah === 1 && (first.index === 0 || words[first.index - 1]?.verse_key !== first.verse_key);
              const bannerSurah = opensSurah ? surahs.find((item) => item.number === first.surah) : undefined;
              return (
                <Fragment key={lineNumber}>
                  {bannerSurah ? <SurahBanner surah={bannerSurah} /> : null}
                  <div className="relative min-h-9 text-[min(calc(6.13cqw*var(--fit,1)),calc(1.9rem*var(--fit,1)))] leading-[2.15]" dir="rtl">
                    {lineWords.map((word) => {
                      const shown = visible(word);
                      const glyph = qcfGlyphText(word.code_v2 ?? word.text_uthmani, word.text_uthmani);
                      if (word.end) {
                        return (
                          <span key={`${word.index}`} className="me-[0.05em] inline">
                            <span
                              role="button"
                              tabIndex={listening ? -1 : 0}
                              onClick={() => tapAyah(word.ayah)}
                              onKeyDown={(event) => {
                                if (event.key === "Enter" || event.key === " ") {
                                  event.preventDefault();
                                  tapAyah(word.ayah);
                                }
                              }}
                              aria-label={`الآية ${digits(word.ayah)}`}
                              className={`rounded-md outline-none focus-visible:ring-2 focus-visible:ring-gold/60 ${listening ? "" : "cursor-pointer"}`}
                            >
                              {glyph}
                            </span>
                          </span>
                        );
                      }
                      const isMarker = markedWord?.index === word.index || (held !== null && held.ayah === word.ayah && held.word === word.word);
                      return (
                        <span
                          key={`${word.index}`}
                          onClick={() => tapAyah(word.ayah)}
                          aria-hidden={!shown}
                          className={`me-[0.05em] ${listening ? "" : "cursor-pointer"} ${isMarker ? "border-b-2 border-gold/50" : ""}`}
                        >
                          <span className={`select-none ${shown ? "" : "opacity-0"}`}>{glyph}</span>
                        </span>
                      );
                    })}
                  </div>
                </Fragment>
              );
            })}
          </div>
        )}
      </section>

      <section className="mt-3 rounded-2xl border border-outline bg-surface p-2 dark:border-outline-night dark:bg-surface-night">
        <button
          type="button"
          onClick={() => setShowMistakes((value) => !value)}
          aria-expanded={showMistakes}
          className="min-h-11 w-full rounded-xl bg-surface-high px-3 text-sm font-bold text-primary-900 dark:bg-surface-night-high dark:text-primary-300"
        >
          إظهار الأخطاء{mistakes.length ? ` (${digits(mistakes.length)})` : ""}
        </button>
        {showMistakes ? (
          mistakes.length ? (
            <ul className="mt-2 space-y-1">
              {mistakes
                .slice()
                .reverse()
                .map((mistake) => (
                  <li
                    key={mistake.id}
                    className="flex items-center justify-between rounded-lg bg-surface-canvas px-2 py-1.5 text-[11px] dark:bg-surface-night-canvas"
                  >
                    <span className="font-bold text-ink dark:text-ink-night">{MISTAKE_LABEL[mistake.errorClass] ?? mistake.errorClass}</span>
                    <span className="text-ink-muted dark:text-ink-night-muted">
                      الكلمة {digits(mistake.location.word)} · الآية {digits(mistake.location.ayah)}
                      {mistake.afterMs !== null ? ` · اتأكدت بعد ${digits(Math.round(mistake.afterMs / 100) / 10)} ث` : ""}
                    </span>
                  </li>
                ))}
            </ul>
          ) : (
            <p className="mt-2 text-center text-[11px] text-ink-muted dark:text-ink-night-muted">مفيش أخطاء اتأكدت في التسميعة دي.</p>
          )
        ) : null}
      </section>

      <p className="mt-3 text-center text-[10px] leading-5 text-ink-muted dark:text-ink-night-muted">
        صفحة تجربة مؤقتة · مش ميزة الحفظ · الأرقام من المصحف نفسه، والنص بيتكشف كلمة كلمة من غير ما الصفحة تتحرك.
        {engine === "tilawa" && tilawa.info ? <span className="mt-1 block">{tilawa.info}</span> : null}
      </p>
    </div>
  );
}
