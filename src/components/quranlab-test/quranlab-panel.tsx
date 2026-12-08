"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

const LOADER_URL = "https://web.quranlab.ai/4/loader.js";
const KEY_STORAGE = "saii:quranlab-test:key";

type QLToken = { id: number; name: string; firstMs: number; peakMs: number; lastMs: number; confidence: number | null };
type QLDecoded = { text: string; tokens: QLToken[]; settled: number; isFinal: boolean };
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
};
type QLClient = {
  prefetch: (options?: { onProgress?: (p: { bytesDone: number; bytesTotal: number }) => void }) => Promise<{
    bytesDone: number;
    bytesTotal: number;
    complete: boolean;
  }>;
  model: (version?: string) => Promise<QLModel>;
  diagnose: () => Promise<{ droppedChunks: number; microphone: string }>;
};
type QLLoader = { TajweedClient: { create: (options: { key: string }) => Promise<QLClient> } };

declare global {
  interface Window {
    QuranLab?: QLLoader;
  }
}

type Phase = "idle" | "loader" | "download" | "open" | "ready" | "listening" | "error";
type PageError = { code: string; message: string; fix: string; cause?: { stage?: string; reason?: string; needs?: string } };
type ModelInfo = { version: string; build: string; context: string; chunkMs: number; backend: string };
type Expected = { unitIds: number[]; wordOfUnit: number[] };
type Align = { currentWord: number; matched: number; insertions: number; heard: number; expected: number };
type Live = { text: string; tokens: QLToken[]; settled: number; final: boolean };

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
  const error = value as { code?: string; message?: string; fix?: string; errorCause?: { stage?: string; reason?: string; needs?: string } };
  return {
    code: error.code ?? "unknown",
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

type Props = {
  surah: number;
  ayahFrom: number;
  ayahTo: number;
  onPosition: (index: number | null) => void;
};

export function QuranLabPanel({ surah, ayahFrom, ayahTo, onPosition }: Props) {
  const [keyInput, setKeyInput] = useState("");
  const pageOrigin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "",
  );
  const [copyState, setCopyState] = useState<"idle" | "ok" | "fail">("idle");
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [info, setInfo] = useState<ModelInfo | null>(null);
  const [error, setError] = useState<PageError | null>(null);
  const [referenceReady, setReferenceReady] = useState(false);
  const [referenceNote, setReferenceNote] = useState<string | null>(null);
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

  useEffect(() => {
    const model = modelRef.current;
    if (!model?.reference || !referenceReady) {
      expectedRef.current = null;
      return;
    }
    let cancelled = false;
    const reference = model.reference;
    (async () => {
      const unitIds: number[] = [];
      const wordOfUnit: number[] = [];
      for (let ayah = ayahFrom; ayah <= ayahTo; ayah += 1) {
        try {
          const units = await reference.units(surah, ayah);
          for (let index = 0; index < units.units.length; index += 1) {
            unitIds.push(units.units[index]);
            wordOfUnit.push(units.words[index] ?? 0);
          }
        } catch {
          /* an ayah without reference units adds nothing */
        }
      }
      if (cancelled) return;
      expectedRef.current = unitIds.length ? { unitIds, wordOfUnit } : null;
    })();
    return () => {
      cancelled = true;
    };
  }, [ayahFrom, ayahTo, referenceReady, surah]);

  const copyOrigin = useCallback(async () => {
    if (!pageOrigin) return;
    try {
      await navigator.clipboard.writeText(pageOrigin);
      setCopyState("ok");
    } catch {
      setCopyState("fail");
    }
  }, [pageOrigin]);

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

  const applyChunk = useCallback(
    (chunk: QLChunk) => {
      const lag = Math.max(0, performance.now() - startedAtRef.current - chunk.endMs);
      setLags((previous) => [...previous.slice(-299), lag]);
      setLive({
        text: chunk.decoded.text,
        tokens: chunk.decoded.tokens,
        settled: chunk.decoded.settled,
        final: chunk.decoded.isFinal,
      });
      const expected = expectedRef.current;
      const model = modelRef.current;
      if (expected && model) {
        const next = alignTake(expected, chunk.decoded.tokens, model.tokens.wordBar);
        setAlign(next);
        onPosition(next.currentWord >= 0 ? next.currentWord : null);
      }
    },
    [onPosition],
  );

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
      /* the take ends anyway */
    }
  }, []);

  const stats = useMemo(() => {
    if (!lags.length) return null;
    const sorted = [...lags].sort((a, b) => a - b);
    const mean = lags.reduce((total, value) => total + value, 0) / lags.length;
    return {
      mean: Math.round(mean),
      p95: Math.round(sorted[Math.floor(sorted.length * 0.95)] ?? 0),
      max: Math.round(sorted[sorted.length - 1]),
      count: lags.length,
    };
  }, [lags]);

  const coverage = align && align.expected > 0 ? Math.round((align.matched / align.expected) * 100) : null;
  const precision = align && align.heard > 0 ? Math.round((align.matched / align.heard) * 100) : null;
  const listening = phase === "listening";

  return (
    <section className="rounded-xl border border-outline bg-surface p-4 dark:border-outline-night dark:bg-surface-night">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-primary-900 dark:text-ink-night">Quran Lab (TajweedFormer V4، محتاج مفتاح)</h2>
        <span className="rounded-full bg-surface-high px-2 py-1 text-[11px] text-ink-muted dark:bg-surface-night-high dark:text-ink-night-muted">
          55.5 ميجا تنزيل أول مرة
        </span>
      </div>
      <p className="mt-1 text-xs leading-5 text-ink-muted dark:text-ink-night-muted">
        المفتاح من sdk.quranlab.ai: تسجيل دخول بحساب Hugging Face، موافقة على الترخيص، وبعدها مفتاح من نوع web مضاف عليه أصل الصفحة دي.
        المفتاح بيتخزن على المتصفح ده بس.
      </p>

      <div className="mt-2 rounded-lg border border-outline bg-surface-high px-2 py-2 dark:border-outline-night dark:bg-surface-night-high">
        <p className="text-[11px] leading-4 text-ink-muted dark:text-ink-night-muted">
          الأصل (origin) اللي يتحط على المفتاح: بالظبط كده، من غير سلاش في الآخر ومن غير أي مسار.
        </p>
        <div className="mt-1 flex items-center gap-2">
          <code dir="ltr" className="min-w-0 flex-1 break-all text-[11px] text-ink dark:text-ink-night">
            {pageOrigin || "…"}
          </code>
          <button
            type="button"
            onClick={() => void copyOrigin()}
            className="shrink-0 rounded-lg border border-outline px-2 py-1 text-[11px] dark:border-outline-night"
          >
            {copyState === "ok" ? "اتنسخ" : "انسخ"}
          </button>
        </div>
        {copyState === "fail" ? (
          <p className="mt-1 text-[11px] text-ink-muted dark:text-ink-night-muted">النسخ اتمنع من المتصفح، علّم على النص فوق وانسخه بإيدك.</p>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <input
          type="password"
          value={keyInput}
          onChange={(event) => setKeyInput(event.target.value)}
          placeholder="qlk_v1_…"
          autoComplete="off"
          spellCheck={false}
          dir="ltr"
          aria-label="Quran Lab key"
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

      {(phase === "loader" || phase === "download") && !progress ? (
        <p className="mt-2 text-xs leading-5 text-ink-muted dark:text-ink-night-muted">
          بيكلّم سيرفر Quran Lab. أول مرة ممكن ياخد لحد نص دقيقة، ولو المفتاح أو أصل الصفحة مش مظبوطين بيقول السبب بعدها.
        </p>
      ) : null}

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

      {info ? (
        <p className="mt-2 rounded-lg bg-surface-high p-2 text-xs leading-5 text-ink dark:bg-surface-night-high dark:text-ink-night" dir="ltr">
          v{info.version} · build {info.build.slice(0, 12)} · {info.context} · {info.chunkMs} ms/chunk · {info.backend}
        </p>
      ) : null}
      {referenceNote ? <p className="mt-2 text-xs leading-5 text-warning">{referenceNote}</p> : null}

      <div className="mt-3 flex flex-wrap gap-2">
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

      {live ? (
        <div className="mt-3">
          <p className="break-words text-lg leading-8 text-ink dark:text-ink-night" dir="ltr" aria-live="polite">
            {live.text || "…"}
          </p>
          <p className="mt-1 text-xs text-ink-muted dark:text-ink-night-muted">
            {live.tokens.length} صوت · {live.settled} ثابت · {live.final ? "خلص" : "لسه بيكمل"}
          </p>
          <div className="mt-2 max-h-48 overflow-y-auto rounded-lg bg-surface-canvas p-2 dark:bg-surface-night-canvas">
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
        </div>
      ) : null}

      <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        <Metric label="اتغطّى من الآية" value={coverage === null ? "—" : `${coverage}%`} />
        <Metric label="أصوات مطابقة" value={precision === null ? "—" : `${precision}%`} />
        <Metric label="أصوات زيادة" value={align ? String(align.insertions) : "—"} />
        <Metric label="الكلمة الحالية" value={align && align.currentWord >= 0 ? String(align.currentWord + 1) : "—"} />
      </div>
      <p className="mt-2 text-xs leading-5 text-ink-muted dark:text-ink-night-muted">
        المحاذاة دي بسيطة: بتمشي على وحدات الآية بالترتيب وبتسمح لكل صوت يقفز 8 وحدات لقدام. بتوريك إن الموديل ماشي معاك ولا لأ، ومش حكم على التلاوة.
      </p>

      {stats ? (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <Metric label="آخر تأخير" value={`${Math.round(lags[lags.length - 1])} ms`} />
            <Metric label="المتوسط" value={`${stats.mean} ms`} />
            <Metric label="95%" value={`${stats.p95} ms`} />
            <Metric label="الأقصى" value={`${stats.max} ms`} />
          </div>
          <p className="mt-2 text-xs leading-5 text-ink-muted dark:text-ink-night-muted">
            التأخير = من بداية التلاوة لحد ما الصفحة استلمت نتيجة آخر جزء. مش بيشمل تأخير مايك التليفون (50–200 مللي حسب الجهاز). الأجزاء:{" "}
            {stats.count} · اتساب: {dropped ?? "—"} · مدة الجلسة: {takeMs === null ? "—" : `${(takeMs / 1000).toFixed(1)} ثانية`}
          </p>
          <p className="mt-1 text-sm font-bold text-ink dark:text-ink-night">
            {stats.mean < 600 ? "الموديل ماشي في الوقت الحقيقي على الجهاز ده." : "التأخير أكبر من إنه يبقى مريح في القراءة الحقيقية على الجهاز ده."}
          </p>
        </>
      ) : null}

      {error ? (
        <div role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">
          <p className="font-bold">مشكلة: {error.code}</p>
          <p className="mt-1 leading-6">{ERROR_TEXT[error.code] ?? error.message}</p>
          {error.fix ? (
            <p className="mt-1 leading-6 opacity-80" dir="ltr">
              {error.fix}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-surface-canvas p-2 dark:bg-surface-night-canvas">
      <p className="text-[11px] text-ink-muted dark:text-ink-night-muted">{label}</p>
      <p className="mt-0.5 text-sm font-bold text-ink dark:text-ink-night" dir="ltr">
        {value}
      </p>
    </div>
  );
}
