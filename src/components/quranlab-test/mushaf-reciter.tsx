"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SurahBanner, ensurePageFont, qcfFamily, qcfGlyphText } from "@/components/quran-experience";
import { useCtcEngine } from "./use-ctc";
import { EngineDiagnosticsLine, EngineLogLine } from "./engine-diagnostics";
import { useTilawaEngine, type EngineMistake, type EngineSignal, type EngineWord, type JudgeDetail } from "./use-tilawa";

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

/** How often the position may jump back inside an ayah, so a repeat cannot loop. */
const BACK_LIMIT_MS = 600;

/**
 * How well the speech has to fit a word before the page counts it as heard. Tilawa reports the
 * alignment cost per phoneme (`cost`) and the phoneme error rate (`per`) for the word it locked on,
 * and `hold: "start"` when it starts a misfit hold. Measured elsewhere on Alafasy audio: a clean
 * ayah locked at per 0.00-0.11, a near-miss vowel error at 0.11, a phonetically distant wrong word
 * at 0.18-0.33. Clean and near-miss are one thousandth apart, so these cuts are provisional: they
 * have not been calibrated on this reciter's own voice, and every value the page sees is written to
 * the diagnostics line so a take can set them. Both must be exceeded to call a fit weak, so one
 * loose number alone does not stop the page.
 */
const FIT_PER_MAX = 0.12;
const FIT_COST_MAX = 0.35;
/** A phoneme this unsure is not counted when the tail is checked for a repeat. */
const REPEAT_CONF_MIN = 0.3;
/** Shortest run of phonemes that counts as the same sounds said twice. */
const REPEAT_MIN_TOKENS = 3;

/**
 * The tail of the decoded phonemes repeats the run just before it: he said the same sounds twice.
 * The tracker reports no new position for a repeated word, so the phoneme stream is the only place
 * a retry shows up. Heuristic, and uncalibrated like the cuts above.
 */
function repeatedTail(phonemes: Array<{ p: string; conf: number }>) {
  const tokens = phonemes.filter((item) => item.conf >= REPEAT_CONF_MIN).map((item) => item.p);
  for (let length = 8; length >= REPEAT_MIN_TOKENS; length -= 1) {
    if (tokens.length < length * 2) continue;
    if (tokens.slice(-length).join(" ") === tokens.slice(-length * 2, -length).join(" ")) return true;
  }
  return false;
}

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
  const passedRef = useRef(false);
  // What the checker has said about each word, and whether it called it wrong.
  const verdictsRef = useRef(new Map<string, { state: string; error: boolean }>());
  // A word the checker called wrong stays dark until he says it again.
  const blockedRef = useRef(new Set<string>());
  // When the position last jumped back inside the ayah.
  const backAtRef = useRef(0);
  // When the tracker first reported each word, so the reveal delay can be measured.
  const lockAtRef = useRef(new Map<string, number>());
  // When the tracker last said anything at all.
  const lastPosRef = useRef(0);
  const rejectedRef = useRef<{ word: EngineWord; at: number } | null>(null);
  const resyncAtRef = useRef(0);
  const resyncRef = useRef<(() => void) | null>(null);
  const [progress, setProgress] = useState<{ loaded: number; total: number } | null>(null);
  const [mistakes, setMistakes] = useState<EngineMistake[]>([]);
  const [showMistakes, setShowMistakes] = useState(false);
  // The furthest word the page has ever painted. It never moves back, so a word the
  // checker takes back does not hide the text again.
  // Every word the page has actually painted. A jump reveals only the words the
  // evidence covers, so the ayahs he skipped stay dark.
  const [revealedKeys, setRevealedKeys] = useState<Set<string>>(() => new Set());
  const revealedRef = useRef<Set<string>>(new Set());
  // Words the checker called wrong and he has not said correctly since: painted red.
  const [wrongKeys, setWrongKeys] = useState<Set<string>>(() => new Set());
  // What the checker heard against what the word says, for the words it names.
  const [heardLines, setHeardLines] = useState<Map<string, { expected: string; observed: string }>>(() => new Map());
  const heardLinesRef = useRef<Map<string, { expected: string; observed: string }>>(new Map());
  const wrongRef = useRef<Set<string>>(new Set());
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

  // One key shape for the page and for the engine's own refs, surah included so a
  // verdict from another surah cannot land on a same-numbered ayah here.
  const keyOf = (ref: { ayah: number; word: number; surah?: number }) =>
    `${ref.surah ?? surahNumber}:${ref.ayah}:${ref.word}`;

  const settle = useCallback((word: EngineWord) => {
    const key = keyOf(word);
    const locked = lockAtRef.current.get(key);
    if (locked !== undefined) {
      log(`reveal ${key} +${Date.now() - locked}ms`);
      lockAtRef.current.delete(key);
    }
    log(`settle ${word.ayah}:${word.word}`);
    blockedRef.current.delete(key);
    rejectedRef.current = null;
    passedRef.current = false;
    saidRef.current = word;
    lastHeardRef.current = Date.now();
    pendingRef.current = null;
    setPending(null);
    setSaid(word);
    setWaiting(false);
    if (!revealedRef.current.has(key)) {
      revealedRef.current.add(key);
      setRevealedKeys(new Set(revealedRef.current));
    }
    if (wrongRef.current.delete(key)) setWrongKeys(new Set(wrongRef.current));
  }, [log]);

  // The checker called a word wrong after the page had already shown it: hide it and
  // everything after it, and hold the position there until he says it right.
  const retract = useCallback(
    (word: EngineWord) => {
      const list = passageWords(startAyahRef.current, words);
      const at = placeOf(list, word);
      const before = at > 0 ? list[at - 1] : null;
      log(`retract ${word.ayah}:${word.word} (checker)`);
      // The page keeps the word where it is and paints it red; only the checking
      // cursor moves back, so the visible text never rewinds.
      const key = keyOf(word);
      wrongRef.current.add(key);
      setWrongKeys(new Set(wrongRef.current));
      // The word stays where it is and turns red. A word he never said is not
      // revealed by this: only a word already painted can change colour.
      blockedRef.current.add(key);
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


  const onSignal = useCallback(
    (signal: EngineSignal) => {
      const list = passageWords(startAyahRef.current, words);
      if (!list.length) return;
      const due = nextDue(saidRef.current, list);
      if (!due) return;
      const dueKey = keyOf(due);

      // The engine's own verdict that he said this word wrong: never reveal it, and
      // keep the position where it is so a correct retry can come through.
      if (signal.error) {
        const error = signal.error;
        if (error.ayah === due.ayah && error.word === due.word) {
          blockedRef.current.add(dueKey);
          rejectedRef.current = { word: due, at: Date.now() };
          setWaiting(true);
          log(`reject ${dueKey} (engine error)`);
        }
        return;
      }

      const observed = signal.observed;
      if (!observed) return;
      lastPosRef.current = Date.now();
      const observedKey = `${observed.ayah}:${observed.word}`;
      if (!lockAtRef.current.has(observedKey)) lockAtRef.current.set(observedKey, Date.now());
      const dueAt = placeOf(list, due);
      const observedAt = placeOf(list, observed);
      if (observedAt < 0) return;

      // The tracker's own numbers decide whether the speech fitted the word at all. A misfit hold,
      // or a fit that is both loose and phonetically far, is not a word heard: nothing is painted
      // and the page keeps waiting for it.
      const fit = signal.fit;
      if (fit) {
        log(`fit ${observedKey} per=${fit.per.toFixed(3)} cost=${fit.cost.toFixed(3)} conf=${fit.confidence.toFixed(2)} ${fit.state}${fit.hold ? " hold" : ""}`);
        if (fit.hold || (fit.per > FIT_PER_MAX && fit.cost > FIT_COST_MAX)) {
          log(`weak ${observedKey} (not a match)`);
          setWaiting(true);
          return;
        }
      }

      // Words he said as another place go dark again, as the engine instructs.
      if (signal.withdrawn?.length) {
        let changed = false;
        for (const ref of signal.withdrawn) {
          const key = keyOf(ref);
          if (revealedRef.current.delete(key)) changed = true;
          blockedRef.current.delete(key);
        }
        if (changed) setRevealedKeys(new Set(revealedRef.current));
      }

      // He went back inside the ayah he is on: put the position back on the word he is
      // reciting again and carry on from there. Only within this ayah, and at most once
      // per BACK_LIMIT_MS, so a repeat cannot bounce the page back and forth.
      if (observedAt < dueAt) {
        const ayahStart = list.findIndex((word) => word.ayah === due.ayah);
        const now = Date.now();
        if (ayahStart < 0 || observedAt < ayahStart || now - backAtRef.current < BACK_LIMIT_MS) return;
        backAtRef.current = now;
        const before = observedAt > 0 ? list[observedAt - 1] : null;
        log(`back ${observedKey} (was at ${dueKey})`);
        verdictsRef.current.delete(observedKey);
        blockedRef.current.delete(observedKey);
        rejectedRef.current = null;
        pendingRef.current = null;
        setPending(null);
        saidRef.current = before;
        setSaid(before);
        settle(list[observedAt]);
        // Re-arm the tracker at the word he is on, so it does not pull him forward again.
        resyncRef.current?.();
        return;
      }

      // The tracker is on this word or past it: reveal the words the evidence actually
      // covers, in order. That evidence can start behind the word the page is waiting for
      // and end in another ayah, which is a jump and not a reading of everything between,
      // so a jump never paints a word before the ayah he landed in.
      const spanStart = signal.span ? placeOf(list, signal.span.start) : observedAt;
      if (spanStart < 0) {
        log(`hold ${observedKey} (not on this page)`);
        setWaiting(true);
        return;
      }
      const landedAyahStart = list.findIndex((word) => word.ayah === observed.ayah);
      const changedAyah = observed.ayah !== due.ayah;
      const jump = changedAyah || spanStart > dueAt;
      // A jump paints from the word he landed on, never from where the page was waiting.
      const from = jump
        ? Math.max(spanStart, landedAyahStart < 0 ? observedAt : landedAyahStart)
        : Math.max(spanStart, dueAt);
      if (jump) {
        log(`jump ${observedKey} (was at ${dueKey})`);
        saidRef.current = from > 0 ? list[from - 1] : null;
        setSaid(saidRef.current);
      }
      pendingRef.current = null;
      setPending(null);

      // The word just heard is not painted: a word counts as read only once the tracker has
      // moved past it and the checker has not called it wrong. So the walk stops one short
      // of the word he is on, and that word stays the one the page is waiting for.
      const heard = list[observedAt] ?? null;
      const heardVerdict = heard ? verdictsRef.current.get(keyOf(heard)) : undefined;
      const heardWrong = heard ? blockedRef.current.has(keyOf(heard)) || Boolean(heardVerdict?.error) : false;
      // The last word of the passage has nothing after it to pass it, so it is read once the
      // tracker reaches it.
      const lastRead = observedAt >= list.length - 1 ? observedAt : observedAt - 1;
      for (let index = from; index <= lastRead; index += 1) {
        const word = list[index];
        if (!word) continue;
        const key = keyOf(word);
        const verdict = verdictsRef.current.get(key);
        if (blockedRef.current.has(key) || verdict?.error) {
          blockedRef.current.add(key);
          rejectedRef.current = { word, at: Date.now() };
          log(`reject ${key} (checker)`);
          setWaiting(true);
          return;
        }
        settle(word);
      }
      if (heardWrong && heard) {
        // He said the word wrong: keep the pointer on it so a correct retry is the next word
        // the page takes, and let the watchdog re-arm the tracker if it does not come back.
        rejectedRef.current = { word: heard, at: Date.now() };
        log(`hold ${keyOf(heard)} (checker, not read)`);
        setWaiting(true);
        return;
      }
      setWaiting(false);
      // Re-arm at the ayah he moved to, so the tracker follows him there.
      if (jump) resyncRef.current?.();
    },
    [log, settle, words],
  );

  const onMistake = useCallback((mistake: EngineMistake) => {
    setMistakes((previous) => [...previous.slice(-24), mistake]);
  }, []);

  // The checker's opinion is recorded per word: a word still being judged is never shown,
  // and a word it finally calls wrong is taken back even when the page already showed it.
  const onJudge = useCallback(
    (location: EngineWord, state: string, errorClass: string, detail: JudgeDetail) => {
      const key = keyOf(location);
      const error = isErrorClass(errorClass);
      verdictsRef.current.set(key, { state, error });
      // Keep the phonemes he actually said against the word's own, for the words the checker names.
      if (detail.observed && detail.expected && detail.observed !== detail.expected) {
        log(`heard ${key} said=${detail.observed} wants=${detail.expected} conf=${detail.confidence.toFixed(2)}`);
        heardLinesRef.current.set(key, { expected: detail.expected, observed: detail.observed });
        setHeardLines(new Map(heardLinesRef.current));
      }
      if (!error) return;
      blockedRef.current.add(key);
      // A verdict about a word the page never painted must not move the pointer. On a jump
      // the checker names every word of the ayahs he skipped, and pulling the page back to
      // them is what drew the skipped run again and held the take there.
      const list = passageWords(startAyahRef.current, words);
      const due = nextDue(saidRef.current, list);
      const waitingHere = due !== null && due.ayah === location.ayah && due.word === location.word;
      if (!revealedRef.current.has(key) && !waitingHere) {
        log(`verdict ${key} (not shown)`);
        return;
      }
      // A suspicion is enough to keep the word dark; only a final verdict takes back
      // a word the page has already shown.
      if (state === "suspected") return;
      retract(location);
    },
    [log, retract, words],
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
    const id = setInterval(() => {
      const rejected = rejectedRef.current;
      if (rejected) {
        // A rejected word the tracker will not come back to: re-arm the engine at the
        // word he is on instead of sitting here for good.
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
  }, [engine, listening, log]);


  // A word he says again leaves no new position behind: the phoneme stream is where the retry
  // shows up. When the tail of the decode repeats, the word the page is waiting for was said
  // again, so it is read and the page moves on instead of sitting on it.
  const evidenceLenRef = useRef(0);
  useEffect(() => {
    if (!listening || engine !== "tilawa") return;
    const id = setInterval(() => {
      const chunks = tilawa.evidence();
      const phonemes = chunks.flatMap((chunk) => chunk.phonemes);
      if (phonemes.length === evidenceLenRef.current) return;
      evidenceLenRef.current = phonemes.length;
      if (!repeatedTail(phonemes)) return;
      const list = passageWords(startAyahRef.current, words);
      const due = nextDue(saidRef.current, list);
      if (!due) return;
      log(`repeat heard at ${keyOf(due)} (${phonemes.length} phonemes)`);
      settle(due);
      setWaiting(false);
    }, 700);
    return () => clearInterval(id);
  }, [engine, listening, log, settle, tilawa, words]);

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
    lockAtRef.current.clear();
    revealedRef.current = new Set();
    setRevealedKeys(new Set());
    wrongRef.current = new Set();
    setWrongKeys(new Set());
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
      if (word.ayah <= revealedUpto) return true;
      // A word shows only if the page actually painted it, so a jump leaves the
      // ayahs he skipped dark and a word the checker takes back stays put.
      return revealedKeys.has(keyOf(word));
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
                      const heardLine = heardLines.get(keyOf(word)) ?? null;
                      return (
                        <span
                          key={`${word.index}`}
                          onClick={() => tapAyah(word.ayah)}
                          aria-hidden={!shown}
                          className={`relative me-[0.05em] ${listening ? "" : "cursor-pointer"} ${isMarker ? "border-b-2 border-gold/50" : ""}`}
                        >
                          <span
                            className={`select-none ${shown ? "" : "opacity-0"} ${
                              wrongKeys.has(keyOf(word)) ? "text-[#c0392b] dark:text-[#ff8a80]" : ""
                            }`}
                          >
                            {glyph}
                          </span>
                          {heardLine && (isMarker || wrongKeys.has(keyOf(word))) ? (
                            <span
                              aria-hidden
                              dir="ltr"
                              className="pointer-events-none absolute inset-x-0 top-full z-10 mx-auto w-max max-w-[16ch] rounded bg-surface-high px-1 text-[8px] leading-4 text-ink-muted dark:bg-surface-night-high dark:text-ink-night-muted"
                            >
                              {heardLine.observed}
                            </span>
                          ) : null}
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
