"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SurahBanner, ensurePageFont, qcfFamily, qcfGlyphText } from "@/components/quran-experience";
import { useCtcEngine } from "./use-ctc";
import { EngineDiagnosticsLine, EngineLogLine } from "./engine-diagnostics";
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

const CHECKER_WINDOW_MS = 1600;
/** How long a word the checker is still judging may hold the page before it moves on. */
const SUSPECT_CAP_MS = 4000;

/** The checker's error classes: any of them means the word he said was not the word. */
function isErrorClass(value: string) {
  return value === "wrong_word" || value === "omitted_word" || value === "added_word" || value === "skipped_passage";
}

const ARABIC_MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

/** Letters only, so a transcript and the mushaf word can be compared. */
function normalizeArabic(value: string) {
  return value
    .replace(ARABIC_MARKS, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[ؤئ]/g, "ي")
    .replace(/[^\u0621-\u064A]/g, "")
    .trim();
}

/** Every Quran-tuned engine that loads in the browser, smallest first. */
const ENGINES: Array<{ id: string; label: string; size: string; note: string; model: string; whisper: boolean; dtype: "q4" | "q8" }> = [
  {
    id: "qtiny",
    label: "Quran Tiny",
    size: "٤٠ ميجا",
    note: "tarteel tiny للقرآن، تصدير Sharjeelbaig",
    model: "Sharjeelbaig/whisper-tiny-ar-quran-onnx",
    whisper: true,
    dtype: "q8",
  },
  {
    id: "qtiny2",
    label: "Quran Tiny 2",
    size: "١١٠ ميجا",
    note: "tarteel tiny للقرآن، تصدير omartariq612",
    model: "omartariq612/tarteel-ai-whisper-tiny-ar-quran-onnx",
    whisper: true,
    dtype: "q8",
  },
  {
    id: "qbase",
    label: "Quran Base",
    size: "١١٥ ميجا",
    note: "tarteel base للقرآن، تصدير tasme3 معمول للمتصفح",
    model: "nael239/tasme3-whisper-base-ar-quran-web",
    whisper: true,
    dtype: "q8",
  },
  {
    id: "qbase2",
    label: "Quran Base 2",
    size: "١٢٠ ميجا",
    note: "tarteel base للقرآن، تصدير YunusZJ",
    model: "YunusZJ/whisper-base-ar-quran-ONNX",
    whisper: true,
    dtype: "q8",
  },
  {
    id: "ctc",
    label: "CTC",
    size: "٢٤١ ميجا",
    note: "CTC للقرآن، بيدي نص بالحركات وبيشتغل على الصوت المتراكم",
    model: "mostafanewir70/quran-recitation-ctc-onnx",
    whisper: false,
    dtype: "q4",
  },
];

const digits = (value: number) => value.toLocaleString("ar-EG");

export function MushafReciter() {
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [surahs, setSurahs] = useState<Surah[]>([]);
  const [payload, setPayload] = useState<PagePayload | null>(null);
  const [fontPage, setFontPage] = useState(0);
  const [pageError, setPageError] = useState<string | null>(null);
  const [engine, setEngine] = useState("tilawa");
  // "auto" takes the GPU when the browser has one, "wasm" pins the CPU, so the same
  // phone can be measured both ways.
  const [compute, setCompute] = useState<"auto" | "wasm">("auto");
  // Test-build only: every engine event and every decision the page takes, in order.
  const logRef = useRef<string[]>([]);
  const log = useCallback((line: string) => {
    const stamp = new Date().toLocaleTimeString("en-GB", { hour12: false });
    const entry = `${stamp} ${line}`;
    const entries = logRef.current;
    entries.push(entry);
    if (entries.length > 80) entries.shift();
    const win = window as unknown as { __sig?: string[] };
    (win.__sig ??= []).push(entry);
  }, []);
  const [revealedUpto, setRevealedUpto] = useState(0);
  const [said, setSaid] = useState<{ ayah: number; word: number } | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [pending, setPending] = useState<EngineWord | null>(null);
  const lastHeardRef = useRef(0);
  const pendingRef = useRef<EngineWord | null>(null);
  const pendingAtRef = useRef(0);
  // What the checker has said about each word, and whether it called it wrong.
  const verdictsRef = useRef(new Map<string, { state: string; error: boolean }>());
  // A word the checker called wrong stays dark until he says it again.
  const blockedRef = useRef(new Set<string>());
  // The tracker has already moved past the pending word; only the checker's window is left.
  const passedRef = useRef(false);
  // Words the tracker ran past, waiting only for the checker's window to close.
  const queueRef = useRef<Array<{ word: EngineWord; at: number }>>([]);
  const rejectedRef = useRef<{ word: EngineWord; at: number } | null>(null);
  const resyncAtRef = useRef(0);
  const resyncRef = useRef<(() => void) | null>(null);
  const [progress, setProgress] = useState<{ loaded: number; total: number } | null>(null);
  const [mistakes, setMistakes] = useState<EngineMistake[]>([]);
  const [showMistakes, setShowMistakes] = useState(false);
  const saidRef = useRef<EngineWord | null>(null);
  const startAyahRef = useRef<number | null>(null);

  useEffect(() => {
    fetch("/data/surahs.json")
      .then((response) => response.json())
      .then(setSurahs)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let alive = true;
    fetch(`/quran-pages/${page}.json`)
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

  const settle = useCallback((word: EngineWord) => {
    log(`settle ${word.ayah}:${word.word}`);
    blockedRef.current.delete(`${word.ayah}:${word.word}`);
    rejectedRef.current = null;
    passedRef.current = false;
    saidRef.current = word;
    lastHeardRef.current = Date.now();
    pendingRef.current = null;
    setPending(null);
    setSaid(word);
    setWaiting(false);
  }, [log]);

  // The checker called a word wrong after the page had already shown it: hide it and
  // everything after it, and hold the position there until he says it right.
  const retract = useCallback(
    (word: EngineWord) => {
      const list = passageWords(startAyahRef.current, words);
      const at = placeOf(list, word);
      const before = at > 0 ? list[at - 1] : null;
      log(`retract ${word.ayah}:${word.word} (checker)`);
      queueRef.current = [];
      blockedRef.current.add(`${word.ayah}:${word.word}`);
      rejectedRef.current = { word, at: Date.now() };
      passedRef.current = false;
      pendingRef.current = null;
      setPending(null);
      saidRef.current = before;
      setSaid(before);
      setWaiting(true);
    },
    [log, words],
  );

  const hold = useCallback((word: EngineWord) => {
    log(`hold ${word.ayah}:${word.word}`);
    passedRef.current = false;
    // A fresh try at this word starts clean, so a word he repeats can always come through.
    verdictsRef.current.delete(`${word.ayah}:${word.word}`);
    pendingRef.current = word;
    pendingAtRef.current = Date.now();
    setPending(word);
    setWaiting(false);
  }, [log]);

  const onSignal = useCallback(
    (signal: EngineSignal) => {
      const list = passageWords(startAyahRef.current, words);
      if (!list.length) return;
      const due = nextDue(saidRef.current, list);
      if (!due) return;
      const dueKey = `${due.ayah}:${due.word}`;

      // The engine's own verdict that he said this word wrong: never reveal it, and
      // keep the position where it is so a correct retry can come through.
      if (signal.error) {
        const error = signal.error;
        if (error.ayah === due.ayah && error.word === due.word) {
          blockedRef.current.add(dueKey);
          rejectedRef.current = { word: due, at: Date.now() };
          pendingRef.current = null;
          setPending(null);
          setWaiting(true);
          log(`reject ${dueKey} (engine error)`);
        }
        return;
      }

      const observed = signal.observed;
      if (!observed) return;
      const dueAt = placeOf(list, due);
      const observedAt = placeOf(list, observed);
      if (observedAt < 0) return;

      if (observedAt === dueAt) {
        if (blockedRef.current.has(dueKey)) {
          // He said it again: a fresh attempt, so it can come through this time.
          blockedRef.current.delete(dueKey);
          rejectedRef.current = null;
          log(`retry ${dueKey}`);
        }
        if (!pendingRef.current) hold(due);
        return;
      }

      if (observedAt > dueAt) {
        // The tracker ran ahead of the page: queue every word it passed, in order, and
        // reveal them as the checker's window on each one closes.
        pendingRef.current = null;
        setPending(null);
        for (let index = dueAt; index < observedAt; index += 1) {
          const word = list[index];
          if (!word) continue;
          const key = `${word.ayah}:${word.word}`;
          const verdict = verdictsRef.current.get(key);
          if (blockedRef.current.has(key) || verdict?.error) {
            // The page stops here: nothing at or after a word the checker called wrong
            // may be revealed, so the queue ends at it.
            blockedRef.current.add(key);
            rejectedRef.current = { word, at: Date.now() };
            queueRef.current = [];
            log(`reject ${key} (passed, checker)`);
            break;
          }
          if (queueRef.current.some((item) => item.word.ayah === word.ayah && item.word.word === word.word)) continue;
          queueRef.current.push({ word, at: Date.now() });
        }
        passedRef.current = true;
        setWaiting(true);
      }
    },
    [hold, log, words],
  );

  const onMistake = useCallback((mistake: EngineMistake) => {
    setMistakes((previous) => [...previous.slice(-24), mistake]);
  }, []);

  // The checker's opinion is recorded per word: a word still being judged is never shown,
  // and a word it finally calls wrong is taken back even when the page already showed it.
  const onJudge = useCallback(
    (location: EngineWord, state: string, errorClass: string) => {
      const key = `${location.ayah}:${location.word}`;
      const error = isErrorClass(errorClass);
      verdictsRef.current.set(key, { state, error });
      if (!error) return;
      blockedRef.current.add(key);
      // A suspicion is enough to keep the word dark; only a final verdict takes back
      // a word the page has already shown.
      if (state === "suspected") return;
      const said = saidRef.current;
      const list = passageWords(startAyahRef.current, words);
      const saidAt = said ? placeOf(list, said) : -1;
      const at = placeOf(list, location);
      if (at >= 0 && saidAt >= at) retract(location);
    },
    [retract, words],
  );

  const onProgress = useCallback((loaded: number, total: number) => setProgress({ loaded, total }), []);

  const onText = useCallback(
    (text: string) => {
      const list = passageWords(startAyahRef.current, words);
      if (!list.length) return;
      const heard = text.split(/\s+/).map(normalizeArabic).filter(Boolean);
      if (!heard.length) return;
      const textOf = new Map(words.map((word) => [`${word.ayah}:${word.word}`, word.text_uthmani]));
      let from = 0;
      for (let guard = 0; guard < 24; guard += 1) {
        const due = nextDue(saidRef.current, list);
        if (!due) return;
        const target = normalizeArabic(textOf.get(`${due.ayah}:${due.word}`) ?? "");
        if (!target) return;
        const found = heard.indexOf(target, from);
        if (found < 0) return;
        from = found + 1;
        settle(due);
      }
    },
    [settle, words],
  );

  const tilawa = useTilawaEngine({ onSignal, onMistake, onJudge, onProgress, onEvent: log });

  // Re-arm the tracker at the word he is actually on, keeping the screen where it is.
  useEffect(() => {
    resyncRef.current = () => {
      const list = passageWords(startAyahRef.current, words);
      const due = nextDue(saidRef.current, list);
      if (!due) return;
      tilawa.start(surahNumber, due.ayah, endAyah ?? due.ayah);
    };
  }, [endAyah, surahNumber, tilawa, words]);
  const selected = ENGINES.find((item) => item.id === engine) ?? ENGINES[0];
  const chunk = useCtcEngine({
    model: selected.model,
    label: selected.label,
    whisper: selected.whisper,
    dtype: selected.dtype,
    device: compute,
    onText,
    onProgress,
  });

  const active = engine === "tilawa" ? tilawa : chunk;
  const listening = active.phase === "listening";
  const preparing = active.phase === "loading";

  const passage = useMemo(() => passageWords(startAyah, words), [startAyah, words]);
  const dueWord = nextDue(said, passage);
  // What the page is waiting to hear, normalized the same way a transcript is, so a
  // mismatch between the model's letters and the mushaf's letters shows up in one look.
  const expectedWords = useMemo(() => {
    if (!passage.length) return "";
    const index = dueWord ? placeOf(passage, dueWord) : 0;
    const textOf = new Map(words.map((word) => [`${word.ayah}:${word.word}`, word.text_uthmani]));
    return passage
      .slice(index, index + 3)
      .map((word) => normalizeArabic(textOf.get(`${word.ayah}:${word.word}`) ?? ""))
      .filter(Boolean)
      .join(" ");
  }, [dueWord, passage, words]);
  // The page holds at the word it is waiting on: the due word stays dark and the line
  // names its place, so a word the model did not catch looks the same as a wrong one.
  const held = waiting && listening ? dueWord : null;

  useEffect(() => {
    if (!listening) return;
    const strict = engine === "tilawa";
    const id = setInterval(() => {
      const candidate = pendingRef.current;
      if (candidate) {
        const key = `${candidate.ayah}:${candidate.word}`;
        const verdict = verdictsRef.current.get(key);
        if (blockedRef.current.has(key) || verdict?.error) {
          blockedRef.current.add(key);
          pendingRef.current = null;
          setPending(null);
          setWaiting(true);
          rejectedRef.current = { word: candidate, at: Date.now() };
          log(`reject ${key} (checker)`);
          return;
        }
        const waited = Date.now() - pendingAtRef.current;
        if (verdict?.state === "suspected" && waited < SUSPECT_CAP_MS) return; // still being judged
        if (!strict) {
          // No checker on the transcription engines: a settled pending word stands.
          if (waited > 1400) {
            log(`settle-timeout ${key}`);
            settle(candidate);
          }
          return;
        }
        // Tilawa: only after the reading moved past it and the checker stayed silent.
        if (passedRef.current && waited > CHECKER_WINDOW_MS) {
          log(`settle ${key} (passed, no error)`);
          settle(candidate);
        }
        return;
      }
      // Reveal the words the tracker already passed, in order, once each window closed.
      while (queueRef.current.length) {
        const head = queueRef.current[0];
        const key = `${head.word.ayah}:${head.word.word}`;
        const verdict = verdictsRef.current.get(key);
        if (blockedRef.current.has(key) || verdict?.error) {
          queueRef.current = [];
          blockedRef.current.add(key);
          rejectedRef.current = { word: head.word, at: Date.now() };
          setWaiting(true);
          log(`reject ${key} (queued)`);
          return;
        }
        const waited = Date.now() - head.at;
        // A judged word goes through at once; one still being judged or never judged
        // waits out its cap, and the page moves on when the cap is reached.
        const judged = verdict !== undefined && verdict.state !== "suspected";
        const cap = verdict ? SUSPECT_CAP_MS : CHECKER_WINDOW_MS;
        if (!judged && waited < cap) return;
        queueRef.current.shift();
        settle(head.word);
      }
      const rejected = rejectedRef.current;
      if (rejected) {
        // A rejected word that the tracker will not come back to: re-arm the engine
        // at the word he is on instead of sitting here for good.
        if (Date.now() - rejected.at > 8000 && Date.now() - resyncAtRef.current > 10000) {
          resyncAtRef.current = Date.now();
          log(`resync at ${rejected.word.ayah}:${rejected.word.word}`);
          resyncRef.current?.();
        }
        return;
      }
      if (Date.now() - lastHeardRef.current > 2600) setWaiting(true);
    }, 300);
    return () => clearInterval(id);
  }, [engine, listening, log, settle]);


  // One way only: tapping reveals and moves the start forward. Nothing on the page
  // hides a revealed ayah again except leaving the page.
  const tapAyah = useCallback(
    (ayah: number) => {
      if (listening) return;
      // Tap shows the ayah and everything before it; a second tap on a shown ayah hides
      // it and everything after it. The first hidden ayah is where the take starts.
      setRevealedUpto((current) => (ayah <= current ? ayah - 1 : ayah));
      setSaid(null);
      saidRef.current = null;
      pendingRef.current = null;
      setWaiting(false);
    },
    [listening],
  );

  const startTake = useCallback(() => {
    if (!startAyah || !endAyah) return;
    setSaid(null);
    saidRef.current = null;
    pendingRef.current = null;
    setWaiting(false);
    verdictsRef.current = new Map();
    lastHeardRef.current = Date.now();
    setProgress(null);
    setMistakes([]);
    if (engine === "tilawa") {
      tilawa.start(surahNumber, startAyah, endAyah);
      return;
    }
    void chunk.start();
  }, [chunk, endAyah, engine, startAyah, surahNumber, tilawa]);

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
      if (engine !== "tilawa" && chunk.busy) return "بيفرّغ الصوت…";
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
    <div className="mx-auto w-full max-w-3xl px-4 pb-44 pt-5">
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
                pendingRef.current = null;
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
                pendingRef.current = null;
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

        <div className="mt-2 flex flex-wrap gap-1">
          <div className="flex flex-wrap gap-1 rounded-2xl border border-outline bg-surface-high p-0.5 dark:border-outline-night dark:bg-surface-night-high">
            {[{ id: "tilawa", label: "Tilawa", size: "—" }, ...ENGINES].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setEngine(item.id)}
                disabled={listening}
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors disabled:opacity-60 ${
                  engine === item.id ? "bg-primary-900 text-white dark:bg-primary-500" : "text-ink-muted dark:text-ink-night-muted"
                }`}
              >
                {item.label}
                <span className="ms-1 font-normal opacity-70">{item.size}</span>
              </button>
            ))}
          </div>
        </div>

        {engine !== "tilawa" ? (
          <div className="mt-1 flex items-center gap-1 text-[10px] text-ink-muted dark:text-ink-night-muted">
            <span>الحساب:</span>
            {([
              { id: "auto", label: "WebGPU" },
              { id: "wasm", label: "wasm" },
            ] as const).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setCompute(item.id)}
                disabled={listening}
                className={`rounded-full px-2 py-0.5 font-bold disabled:opacity-50 ${
                  compute === item.id
                    ? "bg-primary-900 text-white dark:bg-primary-500"
                    : "border border-outline dark:border-outline-night"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        ) : null}

        <div className="mt-2 flex items-center gap-2">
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

        {engine !== "tilawa" ? (
          <p className="mt-1 text-[10px] leading-4 text-ink-muted dark:text-ink-night-muted">
            {selected.note} · {selected.size} · أول تحميل مرة واحدة وبعدها بيتكاش. محتاج ميموري فاضية: لو التاب وقع، اقفل تابات تانية وجرّب تاني.
          </p>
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
                      const pendingWord = pending !== null && pending.ayah === word.ayah && pending.word === word.word && !shown;
                      return (
                        <span
                          key={`${word.index}`}
                          onClick={() => tapAyah(word.ayah)}
                          aria-hidden={!shown}
                          className={`relative me-[0.05em] ${listening ? "" : "cursor-pointer"} ${isMarker ? "border-b-2 border-gold/50" : ""}`}
                        >
                          <span className={`select-none ${shown ? "" : "opacity-0"}`}>{glyph}</span>
                          {pendingWord ? (
                            <span
                              aria-hidden
                              className="pointer-events-none absolute inset-x-0 bottom-0 top-[12%] animate-pulse rounded-[0.2em] bg-gold/20 motion-reduce:animate-none motion-reduce:bg-gold/10"
                            />
                          ) : null}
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
        {active.info ? <span className="mt-1 block">{active.info}</span> : null}
      </p>

      {engine === "tilawa" ? <EngineLogLine logRef={logRef} engineLabel="Tilawa" /> : null}

      {engine !== "tilawa" ? (
        <EngineDiagnosticsLine
          diagRef={chunk.diagRef}
          engineLabel={selected.label}
          expected={expectedWords}
          dueLabel={dueWord ? `${dueWord.ayah}:${dueWord.word}` : "—"}
          normalize={normalizeArabic}
          active={listening}
        />
      ) : null}
    </div>
  );
}
