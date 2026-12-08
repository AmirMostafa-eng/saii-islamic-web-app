"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { surahNames } from "@/lib/surah-names";

// ---------------------------------------------------------------------------
// Quran Lab SDK 4 (TajweedFormer V4), only the surface this test page touches.
// The SDK is loaded from Quran Lab's own script tag, so nothing is added to the
// app's dependencies: the loader puts `QuranLab` on the window.
// ---------------------------------------------------------------------------
const LOADER_URL = "https://web.quranlab.ai/4/loader.js";
const KEY_STORAGE = "saii:quranlab-test:key";
const VERSE_API = "https://api.qurancdn.com/api/qdc/verses/by_key";

type QLToken = { id: number; name: string; firstMs: number; peakMs: number; lastMs: number; confidence: number | null };
type QLWord = { index: number; text: string; tokens: QLToken[]; firstMs: number; lastMs: number; confidence: number | null };
type QLDecoded = { text: string; tokens: QLToken[]; words: QLWord[]; settled: number; isFinal: boolean };
type QLChunk = { index: number; startMs: number; endMs: number; speech: boolean; decoded: QLDecoded };
type QLClip = { name: string; kind: string; durationMs: number };
type QLSession = {
  chunks: AsyncIterable<QLChunk>;
  finish: () => Promise<unknown>;
  cancel: () => Promise<void>;
  reportRecited: (surah: number, ayahFrom: number, ayahTo: number) => void;
};
type QLReference = {
  fetch: () => Promise<void>;
  units: (surah: number, ayah: number) => Promise<{ units: number[]; words: number[]; wordCount: number }>;
};
type QLModel = {
  version: string;
  build: string;
  contexts: readonly string[];
  defaultContext: string;
  chunkMs: (context?: string) => number;
  tokens: { wordBar: number; blank: number; name: (id: number) => string | null };
  reference: QLReference | null;
  backend: { kind: string; name: string };
  sampleClips: readonly QLClip[];
  listen: (options?: {
    endOnSilenceMs?: number;
    pace?: "realTime" | "fast";
    from?: QLClip;
    onChunk?: (chunk: QLChunk) => void;
  }) => Promise<QLSession>;
  close: () => Promise<void>;
};
type QLClient = {
  prefetch: (options?: { onProgress?: (p: { bytesDone: number; bytesTotal: number }) => void }) => Promise<{
    bytesDone: number;
    bytesTotal: number;
    complete: boolean;
  }>;
  model: (version?: string) => Promise<QLModel>;
  diagnose: () => Promise<{ droppedChunks: number; microphone: string }>;
  close: () => Promise<void>;
};
type QLLoader = { TajweedClient: { create: (options: { key: string }) => Promise<QLClient> } };

declare global {
  interface Window {
    QuranLab?: QLLoader;
  }
}

// ---------------------------------------------------------------------------
// Page state
// ---------------------------------------------------------------------------
type Phase = "idle" | "loader" | "download" | "open" | "ready" | "listening" | "error";
type PageError = { code: string; message: string; fix: string; cause?: { stage?: string; reason?: string; needs?: string } };
type ModelInfo = { version: string; build: string; context: string; chunkMs: number; backend: string; clips: number };
type PassageAyah = { ayah: number; words: string[] };
type Expected = { unitIds: number[]; wordOfUnit: number[]; ayahOfUnit: number[]; wordsPerAyah: number[] };
type Align = { currentWord: number; matched: number; insertions: number; heard: number; expected: number };
type Live = { text: string; tokens: QLToken[]; words: QLWord[]; settled: number; final: boolean };

const ERROR_TEXT: Record<string, string> = {
  invalid_key: "المفتاح مرفوض. اتأكد إنه web key من sdk.quranlab.ai وإن أصل الصفحة دي مضاف جواه.",
  server_rejected: "سيرفر Quran Lab رفض الصفحة دي. غالباً أصل الصفحة (origin) مش مضاف على المفتاح، أو المفتاح نوعه مش web.",
  needs_connection: "الصفحة محتاجة نت عشان تنزّل الموديل أول مرة. بعد كده بيشتغل من غير نت.",
  download_failed: "تنزيل الموديل وقف. جرّب تاني، والتنزيل بيكمّل من آخر بايت وصله.",
  microphone_denied: "المايك مرفوض. فعّله للسايت من إعدادات كروم وبعدها اضغط الزرار تاني.",
  microphone_unavailable: "مفيش مايك متاح للمتصفح.",
  runtime_unsupported: "المتصفح مش مدعّم. لازم كروم حديث فيه WebAssembly SIMD و AudioWorklet.",
  storage_full: "مساحة المتصفح اتملّت، فالموديل مش هيتخزن. فضّي مساحة وجرّب تاني.",
  engine_failed: "المحرّك نفسه وقع على الجهاز ده. ده اللي التجربة بتقيسه، فبلّغ بيه.",
};

function toPageError(value: unknown): PageError {
  const error = value as {
    code?: string;
    message?: string;
    fix?: string;
    errorCause?: { stage?: string; reason?: string; needs?: string };
  };
  const code = error.code ?? "unknown";
  return {
    code,
    message: error.message ?? "خطأ غير معروف",
    fix: error.fix ?? "",
    cause: error.errorCause,
  };
}

function loadLoader(): Promise<QLLoader> {
  if (window.QuranLab) return Promise.resolve(window.QuranLab);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = LOADER_URL;
    script.async = true;
    script.crossOrigin = "anonymous";
    script.onload = () => (window.QuranLab ? resolve(window.QuranLab) : reject(new Error("loader_empty")));
    script.onerror = () => reject(new Error("loader_failed"));
    document.head.appendChild(script);
  });
}

async function fetchPassage(surah: number, from: number, to: number): Promise<PassageAyah[]> {
  const ayahs: PassageAyah[] = [];
  for (let ayah = from; ayah <= to; ayah += 1) {
    const response = await fetch(`${VERSE_API}/${surah}:${ayah}?words=true&word_fields=text_uthmani`, {
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error(`verse ${surah}:${ayah} ${response.status}`);
    const payload = (await response.json()) as {
      verse?: { words?: Array<{ char_type_name?: string; text_uthmani?: string; text?: string }> };
    };
    const words = (payload.verse?.words ?? [])
      .filter((word) => word.char_type_name !== "end")
      .map((word) => word.text_uthmani ?? word.text ?? "");
    ayahs.push({ ayah, words });
  }
  return ayahs;
}

// Greedy alignment of what the model heard against the reference units of the
// passage. It is deliberately simple: walk the expected units in order and let
// each heard sound jump at most LOOKAHEAD units ahead. It says where the reciter
// probably is and how much of the passage was covered; it is not a judge.
const LOOKAHEAD = 8;

function alignTake(expected: Expected, tokens: QLToken[], wordBar: number): Align {
  let cursor = 0;
  let matched = 0;
  let insertions = 0;
  let heard = 0;
  for (const token of tokens) {
    if (token.id === wordBar) continue;
    heard += 1;
    let found = -1;
    for (let step = 0; step < LOOKAHEAD && cursor + step < expected.unitIds.length; step += 1) {
      if (expected.unitIds[cursor + step] === token.id) {
        found = cursor + step;
        break;
      }
    }
    if (found >= 0) {
      matched += 1;
      cursor = found + 1;
    } else {
      insertions += 1;
    }
  }
  const currentWord = cursor > 0 && cursor - 1 < expected.wordOfUnit.length ? expected.wordOfUnit[cursor - 1] : -1;
  return { currentWord, matched, insertions, heard, expected: expected.unitIds.length };
}

// ---------------------------------------------------------------------------
export function QuranLabTestPage() {
  const [keyInput, setKeyInput] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [info, setInfo] = useState<ModelInfo | null>(null);
  const [error, setError] = useState<PageError | null>(null);
  const [referenceReady, setReferenceReady] = useState(false);
  const [referenceNote, setReferenceNote] = useState<string | null>(null);

  const [surah, setSurah] = useState(1);
  const [ayahFrom, setAyahFrom] = useState(1);
  const [ayahTo, setAyahTo] = useState(7);
  const [passage, setPassage] = useState<PassageAyah[] | null>(null);
  const [passageError, setPassageError] = useState<string | null>(null);

  const [live, setLive] = useState<Live | null>(null);
  const [lags, setLags] = useState<number[]>([]);
  const [dropped, setDropped] = useState<number | null>(null);
  const [align, setAlign] = useState<Align | null>(null);
  const [takeMs, setTakeMs] = useState<number | null>(null);

  const clientRef = useRef<QLClient | null>(null);
  const modelRef = useRef<QLModel | null>(null);
  const sessionRef = useRef<QLSession | null>(null);
  const expectedRef = useRef<Expected | null>(null);
  const startedAtRef = useRef(0);

  // The mushaf words of the chosen passage, straight from the same Quran
  // Foundation API the reader already uses (it allows cross-origin calls).
  useEffect(() => {
    if (ayahTo < ayahFrom) return;
    let cancelled = false;
    fetchPassage(surah, ayahFrom, Math.min(ayahTo, ayahFrom + 9))
      .then((ayahs) => {
        if (cancelled) return;
        setPassage(ayahs);
        setPassageError(null);
      })
      .catch(() => {
        if (cancelled) return;
        setPassage(null);
        setPassageError("مش عارف أجيب نص الآيات دلوقتي. اتأكد من النت وجرّب تاني.");
      });
    return () => {
      cancelled = true;
    };
  }, [surah, ayahFrom, ayahTo]);

  // The expected units of every ayah in the passage, from the model's reference
  // pack. Without them the page shows what was heard but claims no word position.
  useEffect(() => {
    const model = modelRef.current;
    if (!model?.reference || !passage) {
      expectedRef.current = null;
      return;
    }
    let cancelled = false;
    const reference = model.reference;
    (async () => {
      const unitIds: number[] = [];
      const wordOfUnit: number[] = [];
      const ayahOfUnit: number[] = [];
      const wordsPerAyah: number[] = [];
      for (const ayah of passage) {
        try {
          const units = await reference.units(surah, ayah.ayah);
          wordsPerAyah.push(units.wordCount);
          for (let index = 0; index < units.units.length; index += 1) {
            unitIds.push(units.units[index]);
            wordOfUnit.push(units.words[index] ?? 0);
            ayahOfUnit.push(ayah.ayah);
          }
        } catch {
          wordsPerAyah.push(0);
        }
      }
      if (cancelled) return;
      expectedRef.current = unitIds.length ? { unitIds, wordOfUnit, ayahOfUnit, wordsPerAyah } : null;
    })();
    return () => {
      cancelled = true;
    };
  }, [passage, surah, referenceReady]);

  const prepare = useCallback(async () => {
    const key = (keyInput.trim() || window.localStorage.getItem(KEY_STORAGE) || "").trim();
    if (!key) {
      setError({ code: "no_key", message: "محتاج مفتاح Quran Lab الأول.", fix: "الصق مفتاح web من sdk.quranlab.ai في الخانة اللي فوق." });
      setPhase("error");
      return;
    }
    window.localStorage.setItem(KEY_STORAGE, key);
    setError(null);
    setReferenceNote(null);
    try {
      setPhase("loader");
      const loader = await loadLoader();
      let client = clientRef.current;
      if (!client) {
        setPhase("download");
        client = await loader.TajweedClient.create({ key });
        clientRef.current = client;
      }
      setPhase("download");
      const result = await client.prefetch({
        onProgress: (value) => setProgress({ done: value.bytesDone, total: value.bytesTotal }),
      });
      setProgress({ done: result.bytesDone, total: result.bytesTotal });
      setPhase("open");
      const model = await client.model();
      modelRef.current = model;
      setInfo({
        version: model.version,
        build: model.build,
        context: model.defaultContext,
        chunkMs: model.chunkMs(),
        backend: `${model.backend.kind} · ${model.backend.name}`,
        clips: model.sampleClips.length,
      });
      setPhase("ready");
      if (model.reference) {
        try {
          await model.reference.fetch();
          setReferenceReady(true);
        } catch {
          setReferenceNote("حزمة البيانات المرجعية للآيات مش نزلت، فمفيش محاذاة للكلمات في الجلسة دي. اللي بيتسمع لسه بيظهر.");
        }
      } else {
        setReferenceNote("الموديل ده مش معاه بيانات مرجعية للآيات، فالصفحة مش هتعرف تقول انت في أي كلمة.");
      }
    } catch (value) {
      setError(toPageError(value));
      setPhase("error");
    }
  }, [keyInput]);

  const applyChunk = useCallback((chunk: QLChunk) => {
    const now = performance.now();
    const lag = Math.max(0, now - startedAtRef.current - chunk.endMs);
    setLags((previous) => [...previous.slice(-299), lag]);
    setLive({
      text: chunk.decoded.text,
      tokens: chunk.decoded.tokens,
      words: chunk.decoded.words,
      settled: chunk.decoded.settled,
      final: chunk.decoded.isFinal,
    });
    const expected = expectedRef.current;
    const model = modelRef.current;
    if (expected && model) setAlign(alignTake(expected, chunk.decoded.tokens, model.tokens.wordBar));
  }, []);

  const runTake = useCallback(
    async (clip?: QLClip) => {
      const model = modelRef.current;
      if (!model || phase === "listening") return;
      setError(null);
      setLive(null);
      setLags([]);
      setAlign(null);
      setDropped(null);
      setTakeMs(null);
      setPhase("listening");
      startedAtRef.current = performance.now();
      try {
        const session = await model.listen(
          clip ? { from: clip, pace: "fast", onChunk: applyChunk } : { endOnSilenceMs: 1500, onChunk: applyChunk },
        );
        sessionRef.current = session;
        session.reportRecited(surah, ayahFrom, ayahTo);
        for await (const chunk of session.chunks) applyChunk(chunk);
        setTakeMs(Math.round(performance.now() - startedAtRef.current));
        const client = clientRef.current;
        if (client) {
          const diagnosis = await client.diagnose();
          setDropped(diagnosis.droppedChunks);
        }
      } catch (value) {
        setError(toPageError(value));
      } finally {
        sessionRef.current = null;
        setPhase("ready");
      }
    },
    [applyChunk, ayahFrom, ayahTo, phase, surah],
  );

  const stopTake = useCallback(async () => {
    const session = sessionRef.current;
    if (!session) return;
    try {
      await session.finish();
    } catch {
      /* the take ends anyway; the stats below stay as they were */
    }
  }, []);

  const stats = useMemo(() => {
    if (!lags.length) return null;
    const sorted = [...lags].sort((a, b) => a - b);
    const mean = lags.reduce((total, value) => total + value, 0) / lags.length;
    const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
    return { mean: Math.round(mean), p95: Math.round(p95), max: Math.round(sorted[sorted.length - 1]), count: lags.length };
  }, [lags]);

  const words = useMemo(() => {
    if (!passage) return null;
    const flat: Array<{ ayah: number; word: string; index: number }> = [];
    for (const ayah of passage) {
      for (const word of ayah.words) flat.push({ ayah: ayah.ayah, word, index: flat.length });
    }
    return flat;
  }, [passage]);

  const coverage = align && align.expected > 0 ? Math.round((align.matched / align.expected) * 100) : null;
  const precision = align && align.heard > 0 ? Math.round((align.matched / align.heard) * 100) : null;
  const listening = phase === "listening";

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-28 pt-6">
      <header className="rounded-xl border border-outline bg-surface-paper p-4 dark:border-outline-night dark:bg-surface-night-paper">
        <h1 className="text-xl font-bold text-primary-900 dark:text-ink-night">تجربة Quran Lab</h1>
        <p className="mt-2 text-sm leading-6 text-ink dark:text-ink-night">
          صفحة تجربة مؤقتة، مش ميزة الحفظ ومش هتفضل في التطبيق. الموديل بيسمع على الجهاز وبيرجّع أصوات (فونيمات) بوقتها وثقتها،
          مش نص. مفيش حاجة بتتسجل ومفيش حاجة بتتبعت من عندنا. أي حكم تلقائي على التجويد ممكن يغلط ومش بديل عن شيخ.
        </p>
      </header>

      <section className="mt-4 rounded-xl border border-outline bg-surface p-4 dark:border-outline-night dark:bg-surface-night">
        <h2 className="text-base font-bold text-primary-900 dark:text-ink-night">1. المفتاح والموديل</h2>
        <p className="mt-1 text-xs leading-5 text-ink-muted dark:text-ink-night-muted">
          الموديل من Quran Lab وبينزل من عندهم مش من الريبو: 55.5 ميجا أول زيارة (68.4 ميجا على الجهاز)، وبعدها بيتكاش وبيشتغل أوفلاين.
          المفتاح بيتخزن على المتصفح ده بس، فلو حطيته قبل كده تقدر تسيب الخانة فاضية وتضغط الزرار.
        </p>
        <p className="mt-2 rounded-lg bg-gold-light p-2 text-xs leading-5 text-ink dark:bg-surface-night-high dark:text-ink-night">
          المفتاح من sdk.quranlab.ai: تسجيل دخول بحساب Hugging Face، موافقة على الترخيص، وبعدها مفتاح من نوع web مضاف عليه أصل الصفحة دي بالظبط.
        </p>
        <label className="mt-3 block text-sm font-bold text-ink dark:text-ink-night" htmlFor="quranlab-key">
          مفتاح Quran Lab (qlk_v1_…)
        </label>
        <div className="mt-2 flex flex-wrap gap-2">
          <input
            id="quranlab-key"
            type="password"
            value={keyInput}
            onChange={(event) => setKeyInput(event.target.value)}
            placeholder="qlk_v1_…"
            autoComplete="off"
            spellCheck={false}
            dir="ltr"
            className="min-h-12 min-w-0 flex-1 rounded-xl border border-outline bg-surface-canvas px-3 text-sm text-ink dark:border-outline-night dark:bg-surface-night-canvas dark:text-ink-night"
          />
          <button
            type="button"
            onClick={() => void prepare()}
            disabled={phase === "loader" || phase === "download" || phase === "open" || listening}
            className="min-h-12 rounded-xl bg-primary-900 px-4 text-sm font-bold text-white disabled:opacity-60"
          >
            {phase === "loader" || phase === "download" || phase === "open" ? "بيجهّز…" : "حمّل الموديل وجهّزه"}
          </button>
        </div>
        {progress ? (
          <div className="mt-3">
            <div className="h-2 w-full overflow-hidden rounded-full bg-surface-high dark:bg-surface-night-high">
              <div
                className="h-full rounded-full bg-primary-500 transition-[width]"
                style={{ width: `${progress.total ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0}%` }}
              />
            </div>
            <p className="mt-1 text-xs text-ink-muted dark:text-ink-night-muted">
              {(progress.done / 1048576).toFixed(1)} من {(progress.total / 1048576).toFixed(1)} ميجا
              {progress.total > 0 && progress.done >= progress.total ? " — اتنزّل" : ""}
            </p>
          </div>
        ) : null}
        {(phase === "loader" || phase === "download") && !progress ? (
          <p className="mt-2 text-xs leading-5 text-ink-muted dark:text-ink-night-muted">
            بيكلّم سيرفر Quran Lab. أول مرة ممكن ياخد لحد نص دقيقة، ولو المفتاح أو أصل الصفحة مش مظبوطين بيقول السبب بعدها.
          </p>
        ) : null}
        {info ? (
          <p className="mt-3 rounded-lg bg-surface-high p-2 text-xs leading-5 text-ink dark:bg-surface-night-high dark:text-ink-night" dir="ltr">
            v{info.version} · build {info.build.slice(0, 12)} · {info.context} · {info.chunkMs} ms/chunk · {info.backend}
          </p>
        ) : null}
        {referenceNote ? (
          <p className="mt-2 text-xs leading-5 text-warning">{referenceNote}</p>
        ) : null}
      </section>

      <section className="mt-4 rounded-xl border border-outline bg-surface p-4 dark:border-outline-night dark:bg-surface-night">
        <h2 className="text-base font-bold text-primary-900 dark:text-ink-night">2. المقطع</h2>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <label className="col-span-2 text-xs font-bold text-ink-muted dark:text-ink-night-muted">
            السورة
            <select
              value={surah}
              onChange={(event) => {
                setSurah(Number(event.target.value));
                setAyahFrom(1);
                setAyahTo(7);
              }}
              className="mt-1 min-h-12 w-full rounded-xl border border-outline bg-surface px-3 text-sm text-ink dark:border-outline-night dark:bg-surface-night dark:text-ink-night"
            >
              {Object.entries(surahNames).map(([number, name]) => (
                <option key={number} value={number}>
                  {number}. {name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-bold text-ink-muted dark:text-ink-night-muted">
            من آية
            <input
              type="number"
              min={1}
              value={ayahFrom}
              onChange={(event) => setAyahFrom(Math.max(1, Number(event.target.value) || 1))}
              className="mt-1 min-h-12 w-full rounded-xl border border-outline bg-surface px-3 text-sm text-ink dark:border-outline-night dark:bg-surface-night dark:text-ink-night"
            />
          </label>
          <label className="text-xs font-bold text-ink-muted dark:text-ink-night-muted">
            لآية
            <input
              type="number"
              min={1}
              value={ayahTo}
              onChange={(event) => setAyahTo(Math.max(1, Number(event.target.value) || 1))}
              className="mt-1 min-h-12 w-full rounded-xl border border-outline bg-surface px-3 text-sm text-ink dark:border-outline-night dark:bg-surface-night dark:text-ink-night"
            />
          </label>
        </div>
        <p className="mt-2 text-xs text-ink-muted dark:text-ink-night-muted">المقطع بيتحمّل بحد أقصى 10 آيات عشان الصفحة تفضل سريعة.</p>
        {passageError ? <p className="mt-2 text-xs text-error">{passageError}</p> : null}
      </section>

      <section className="mt-4 rounded-xl border border-outline bg-surface p-4 dark:border-outline-night dark:bg-surface-night">
        <h2 className="text-base font-bold text-primary-900 dark:text-ink-night">3. التلاوة</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => (listening ? void stopTake() : void runTake())}
            disabled={!info || (phase !== "ready" && phase !== "listening")}
            className={`min-h-12 rounded-xl px-4 text-sm font-bold text-white disabled:opacity-60 ${listening ? "bg-error" : "bg-primary-500"}`}
          >
            {listening ? "وقّف" : "ابدأ واقرا"}
          </button>
          <button
            type="button"
            onClick={() => {
              const clip = modelRef.current?.sampleClips[0];
              if (clip) void runTake(clip);
            }}
            disabled={!info || listening}
            className="min-h-12 rounded-xl border border-outline bg-surface-canvas px-4 text-sm font-bold text-ink disabled:opacity-60 dark:border-outline-night dark:bg-surface-night-canvas dark:text-ink-night"
          >
            جرّب على مقطع جاهز من الموديل
          </button>
        </div>
        <p className="mt-2 text-xs leading-5 text-ink-muted dark:text-ink-night-muted">
          المايك بيطلب الإذن أول ما تضغط الزرار. الصوت بيتحلّل جوه الصفحة، ومش بيتبعت لحد.
        </p>
      </section>

      <section className="mt-4 rounded-xl border border-outline bg-surface p-4 dark:border-outline-night dark:bg-surface-night">
        <h2 className="text-base font-bold text-primary-900 dark:text-ink-night">4. اللي الموديل سمعه</h2>
        {live ? (
          <>
            <p className="mt-2 break-words text-lg leading-8 text-ink dark:text-ink-night" dir="ltr" aria-live="polite">
              {live.text || "…"}
            </p>
            <p className="mt-1 text-xs text-ink-muted dark:text-ink-night-muted">
              {live.tokens.length} صوت · {live.settled} ثابت · {live.final ? "خلص" : "لسه بيكمل"}
            </p>
            <div className="mt-3 max-h-56 overflow-y-auto rounded-lg bg-surface-canvas p-2 dark:bg-surface-night-canvas">
              <table className="w-full text-xs" dir="ltr">
                <thead className="text-ink-muted dark:text-ink-night-muted">
                  <tr>
                    <th className="text-start">sound</th>
                    <th className="text-start">start</th>
                    <th className="text-start">end</th>
                    <th className="text-start">conf</th>
                  </tr>
                </thead>
                <tbody>
                  {live.tokens.slice(-40).map((token, index) => (
                    <tr key={`${token.id}-${token.firstMs}-${index}`}>
                      <td className="py-0.5 font-bold text-ink dark:text-ink-night">{token.name}</td>
                      <td className="py-0.5 text-ink-muted dark:text-ink-night-muted">{token.firstMs}</td>
                      <td className="py-0.5 text-ink-muted dark:text-ink-night-muted">{token.lastMs}</td>
                      <td className="py-0.5 text-ink-muted dark:text-ink-night-muted">
                        {token.confidence === null ? "—" : token.confidence.toFixed(3)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className="mt-2 text-sm text-ink-muted dark:text-ink-night-muted">لسه مفيش تلاوة. اضغط «ابدأ واقرا».</p>
        )}
      </section>

      <section className="mt-4 rounded-xl border border-outline bg-surface p-4 dark:border-outline-night dark:bg-surface-night">
        <h2 className="text-base font-bold text-primary-900 dark:text-ink-night">5. المحاذاة مع المصحف</h2>
        {!referenceReady ? (
          <p className="mt-2 text-sm leading-6 text-ink-muted dark:text-ink-night-muted">
            المحاذاة محتاجة الموديل والبيانات المرجعية. من غيرهم الصفحة بتوري اللي اتسمع بس ومش بتدّعي إنها عارفة انت في أي كلمة.
          </p>
        ) : (
          <>
            <p className="mt-1 text-xs leading-5 text-ink-muted dark:text-ink-night-muted">
              المحاذاة دي بسيطة: بتمشي على وحدات الآية بالترتيب وبتسمح لكل صوت يقفز 8 وحدات لقدام. بتوريك إن الموديل ماشي معاك ولا لأ،
              ومش حكم على التلاوة.
            </p>
            {words ? (
              <div className="mt-3 space-y-2">
                {passage?.map((ayah) => {
                  const offset = words.filter((item) => item.ayah < ayah.ayah).length;
                  return (
                    <p key={ayah.ayah} className="font-quran text-2xl leading-[2.4] text-ink dark:text-ink-night">
                      {ayah.words.map((word, index) => {
                        const position = offset + index;
                        const current = align?.currentWord === position;
                        const passed = align !== null && position < align.currentWord;
                        return (
                          <span
                            key={`${ayah.ayah}-${index}`}
                            className={
                              current
                                ? "rounded bg-primary-300 px-1 text-primary-900"
                                : passed
                                  ? "text-primary-500"
                                  : undefined
                            }
                          >
                            {word}{" "}
                          </span>
                        );
                      })}
                      <span className="mx-1 align-middle text-xs text-gold">﴿{ayah.ayah}﴾</span>
                    </p>
                  );
                })}
              </div>
            ) : null}
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <Metric label="الكلمة الحالية" value={align && align.currentWord >= 0 ? String(align.currentWord + 1) : "—"} />
              <Metric label="اتغطّى من الآية" value={coverage === null ? "—" : `${coverage}%`} />
              <Metric label="أصوات مطابقة" value={precision === null ? "—" : `${precision}%`} />
              <Metric label="أصوات زيادة" value={align ? String(align.insertions) : "—"} />
            </div>
            {align && align.heard > 0 && precision !== null && precision < 70 ? (
              <p className="mt-2 text-xs text-warning">
                نسبة المطابقة منخفضة في الجلسة دي. يا إما المقطع مش هو اللي بتقراه، يا إما المحاذاة البسيطة دي اتلخبطت، يا إما الموديل غلط.
              </p>
            ) : null}
          </>
        )}
      </section>

      <section className="mt-4 rounded-xl border border-outline bg-surface p-4 dark:border-outline-night dark:bg-surface-night">
        <h2 className="text-base font-bold text-primary-900 dark:text-ink-night">6. السرعة على الجهاز</h2>
        {stats ? (
          <>
            <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <Metric label="آخر تأخير" value={`${Math.round(lags[lags.length - 1])} ms`} />
              <Metric label="المتوسط" value={`${stats.mean} ms`} />
              <Metric label="95%" value={`${stats.p95} ms`} />
              <Metric label="الأقصى" value={`${stats.max} ms`} />
            </div>
            <p className="mt-2 text-xs leading-5 text-ink-muted dark:text-ink-night-muted">
              التأخير = الوقت من بداية التلاوة لحد ما الصفحة استلمت نتيجة آخر جزء منها. مش بيشمل تأخير مايك التليفون نفسه
              (ممكن 50–200 مللي حسب الجهاز). الأجزاء: {stats.count} · اتساب: {dropped ?? "—"} · مدة الجلسة:{" "}
              {takeMs === null ? "—" : `${(takeMs / 1000).toFixed(1)} ثانية`}
            </p>
            <p className="mt-2 text-sm font-bold text-ink dark:text-ink-night">
              {stats.mean < 600
                ? "الموديل ماشي في الوقت الحقيقي على الجهاز ده."
                : "التأخير أكبر من إنه يبقى مريح في القراءة الحقيقية على الجهاز ده."}
            </p>
          </>
        ) : (
          <p className="mt-2 text-sm text-ink-muted dark:text-ink-night-muted">أرقام السرعة بتظهر بعد أول تلاوة.</p>
        )}
      </section>

      {error ? (
        <section role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">
          <p className="font-bold">مشكلة: {error.code}</p>
          <p className="mt-1 leading-6">{ERROR_TEXT[error.code] ?? error.message}</p>
          {error.fix ? <p className="mt-1 leading-6 opacity-80" dir="ltr">{error.fix}</p> : null}
          {error.cause?.stage ? (
            <p className="mt-1 text-xs opacity-80" dir="ltr">
              {error.cause.stage} · {error.cause.reason}
              {error.cause.needs ? ` · needs ${error.cause.needs}` : ""}
            </p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-surface-canvas p-2 dark:bg-surface-night-canvas">
      <p className="text-[11px] text-ink-muted dark:text-ink-night-muted">{label}</p>
      <p className="mt-0.5 text-sm font-bold text-ink dark:text-ink-night">{value}</p>
    </div>
  );
}
