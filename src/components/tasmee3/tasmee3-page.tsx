"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ensurePageFont, qcfFamily } from "@/components/quran-experience";
import { getTasmee3LastPage, saveTasmee3LastPage } from "@/lib/storage";
import { buildExpectedWords, type Tasmee3Word } from "@/lib/tasmee3/words";
import { createTasmee3State, tasmee3Reducer, type Tasmee3Action, type Tasmee3State } from "@/lib/tasmee3/reducer";

type Word = { verse_key?: string; surah_number?: number; ayah_number?: number; text_uthmani?: string; code_v2?: string; line_number: number; char_type_name: string };
type Payload = { verses?: Array<{ verse_key?: string; verse_number: number; words?: Word[] }>; data?: { words?: Word[] } };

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

export function Tasmee3Page() {
  const [page, setPage] = useState(1);
  const [payload, setPayload] = useState<Payload | null>(null);
  const [fontReady, setFontReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [modelReady, setModelReady] = useState(false);
  const [modelProgress, setModelProgress] = useState(0);
  const [modelError, setModelError] = useState("");
  const [modelAttempt, setModelAttempt] = useState(0);
  const [micError, setMicError] = useState("");
  const [selectedStartAyah, setSelectedStartAyah] = useState("");
  const [previewStartAyah, setPreviewStartAyah] = useState(false);
  const [sessionStartAyah, setSessionStartAyah] = useState("");
  const [collectedErrors, setCollectedErrors] = useState<Array<{ verseKey: string; ayah: number; word: string; count: number }>>([]);
  const [state, setState] = useState<Tasmee3State>(() => createTasmee3State());
  const [debug] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("debug") === "1");
  const [hypothesis, setHypothesis] = useState("");
  const [inferenceMs, setInferenceMs] = useState(0);
  const [selfTestTranscript, setSelfTestTranscript] = useState("");
  const [selfTestMs, setSelfTestMs] = useState<number | null>(null);
  const [selfTestStatus, setSelfTestStatus] = useState("");
  const [backend, setBackend] = useState("جارٍ التحقق");
  const workerRef = useRef<Worker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const sessionRef = useRef(1);
  const intervalRef = useRef<number | null>(null);
  const samplesRef = useRef<Float32Array[]>([]);
  const expectedRef = useRef<Tasmee3Word[]>([]);

  const words = useMemo(() => flatten(payload), [payload]);
  const ayahs = useMemo(() => [...new Set(words.map((word) => word.verse_key).filter((key): key is string => Boolean(key)))], [words]);
  const startAyah = selectedStartAyah;
  // Map each rendered word to its index in the expected-words list the engine
  // uses; rendered words include verse-end markers, expected words do not.
  const expectedIndexByWord = useMemo(() => {
    const map = new Map<number, number>();
    let expectedIndex = 0;
    words.forEach((word, index) => {
      if (word.char_type_name === "word" && word.verse_key) {
        map.set(index, expectedIndex);
        expectedIndex += 1;
      }
    });
    return map;
  }, [words]);
  const expected = useMemo(() => buildExpectedWords(payload ? payload as unknown as Parameters<typeof buildExpectedWords>[0] : {}), [payload]);
  useEffect(() => { expectedRef.current = expected; }, [expected]);

  const dispatch = useCallback((action: Tasmee3Action) => {
    setState((current) => tasmee3Reducer(current, action, expected));
  }, [expected]);

  const loadPage = useCallback(async (target: number) => {
    const safe = Math.max(1, Math.min(604, target));
    setPage(safe);
    saveTasmee3LastPage(safe);
    setSelectedStartAyah("");
    setPreviewStartAyah(false);
    setSessionStartAyah("");
    try {
      const saved = window.localStorage.getItem(`sakina:v1:tasmee3:errors:${safe}`);
      setCollectedErrors(saved ? JSON.parse(saved) as Array<{ verseKey: string; ayah: number; word: string; count: number }> : []);
    } catch { setCollectedErrors([]); }
    setLoading(true);
    setFontReady(false);
    setPayload(null);
    void ensurePageFont(safe).then(() => setFontReady(true));
    try {
      const response = await fetch(`/api/quran/page/${safe}`, { cache: "force-cache" });
      if (!response.ok) throw new Error("تعذر تحميل الصفحة");
      const data = await response.json() as Payload;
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
    const frame = requestAnimationFrame(() => {
      void loadPage(requested >= 1 && requested <= 604 ? requested : getTasmee3LastPage());
    });
    return () => cancelAnimationFrame(frame);
  }, [loadPage]);


  useEffect(() => {
    if (typeof window === "undefined" || typeof Worker === "undefined") {
      queueMicrotask(() => setModelError("متصفحك لا يدعم المستمع المحلي."));
      return;
    }
    const worker = new Worker(new URL("./asr-worker.ts", import.meta.url), { type: "module" });
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent) => {
      const message = event.data;
      if (message.sessionId !== sessionRef.current) return;
      if (message.type === "progress") {
        const progress = message.total > 0 ? Math.round((message.loaded / message.total) * 100) : 0;
        setModelProgress(Math.min(99, progress));
      }
      if (message.type === "ready") {
        setModelReady(true);
        setModelProgress(100);
        setBackend(`${message.backend} · ${message.dtype}`);
        setSelfTestStatus("جارٍ اختبار الموديل…");
        void loadSelfTestAudio().then((audio) => {
          if (!audio) {
            setSelfTestStatus("لا يوجد ملف selftest.wav للاختبار.");
            return;
          }
          worker.postMessage({ type: "transcribe", sessionId: sessionRef.current, id: -1, audio, purpose: "selftest" }, [audio.buffer]);
        }).catch((error: unknown) => {
          const technicalMessage = error instanceof Error ? error.message : String(error);
          console.error("Tasmee3 self-test audio failed:", technicalMessage);
          setSelfTestStatus("تعذر اختبار الموديل.");
        });
      }
      if (message.type === "load-error") setModelError(message.message);
      if (message.type === "hypothesis") {
        if (message.purpose === "selftest") {
          if (message.failed) {
            setSelfTestStatus("تعذر اختبار الموديل.");
          } else {
            setSelfTestTranscript(message.text);
            setSelfTestMs(message.inferenceMs);
            setSelfTestStatus("");
          }
          return;
        }
        setHypothesis(message.text);
        setInferenceMs(message.inferenceMs);
        if (!message.failed) {
          setState((current) => tasmee3Reducer(current, { type: "HYPOTHESIS", sessionId: sessionRef.current, hypothesis: message.text, redecoded: message.redecoded }, expectedRef.current));
        }
      }
    };
    worker.onerror = (event) => {
      console.error("Tasmee3 worker failed:", event.message);
      setModelError(event.message || "Tasmee3 worker failed");
      event.preventDefault();
    };
    worker.postMessage({ type: "load", sessionId: sessionRef.current });
    return () => {
      worker.postMessage({ type: "dispose", sessionId: sessionRef.current });
      worker.terminate();
      workerRef.current = null;
    };
  }, [modelAttempt]);

  const stopCapture = useCallback(() => {
    if (intervalRef.current !== null) window.clearInterval(intervalRef.current);
    intervalRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    void contextRef.current?.suspend();
  }, []);

  useEffect(() => {
    const onHidden = () => {
      if (document.hidden) {
        stopCapture();
        sessionRef.current += 1;
        setState((current) => tasmee3Reducer(current, { type: "STOP", reason: "manual" }, []));
      }
    };
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("beforeunload", onHidden);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("beforeunload", onHidden);
    };
  }, [stopCapture]);

  const recordedErrorRef = useRef("");
  useEffect(() => {
    if (state.phase !== "stopped") return;
    stopCapture();
    if (state.stopReason !== "mistake" || state.redWord === null) return;
    const word = expected[state.redWord];
    if (!word) return;
    const recordKey = `${sessionRef.current}:${state.redWord}`;
    if (recordedErrorRef.current === recordKey) return;
    recordedErrorRef.current = recordKey;
    setCollectedErrors((current) => {
      const existing = current.find((error) => error.verseKey === word.verseKey && error.word === word.text);
      const next = existing
        ? current.map((error) => error === existing ? { ...error, count: error.count + 1 } : error)
        : [...current, { verseKey: word.verseKey, ayah: word.ayah, word: word.text, count: 1 }];
      try { window.localStorage.setItem(`sakina:v1:tasmee3:errors:${page}`, JSON.stringify(next)); } catch { /* storage unavailable */ }
      return next;
    });
  }, [state.phase, state.stopReason, state.redWord, expected, page, stopCapture]);

  const resetToSelecting = useCallback(() => {
    stopCapture();
    sessionRef.current += 1;
    setState((current) => tasmee3Reducer(current, { type: "RESET", sessionId: sessionRef.current }, []));
    setMicError("");
    setHypothesis("");
    setSelectedStartAyah("");
    setPreviewStartAyah(false);
    setSessionStartAyah("");
  }, [stopCapture]);

  const ayahNumber = (verseKey: string) => verseKey ? verseKey.split(":")[1] : "";

  const start = async () => {
    if (!modelReady || !startAyah) return;
    setSessionStartAyah(startAyah);
    setMicError("");
    try {
      const stream = await navigator.mediaDevices?.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      if (!stream) throw new Error("no-mic");
      streamRef.current = stream;
      const context = new AudioContext();
      contextRef.current = context;
      await context.resume();
      const source = context.createMediaStreamSource(stream);
      const processor = context.createScriptProcessor(4096, 1, 1);
      source.connect(processor);
      processor.connect(context.destination);
      processor.onaudioprocess = (event) => {
        samplesRef.current.push(new Float32Array(event.inputBuffer.getChannelData(0)));
        if (samplesRef.current.length > 8) samplesRef.current.shift();
      };
      let inferenceId = 0;
      intervalRef.current = window.setInterval(() => {
        if (!stream.active) return;
        const length = samplesRef.current.reduce((sum, chunk) => sum + chunk.length, 0);
        if (length < 6400) return;
        const audio = new Float32Array(length);
        let offset = 0;
        samplesRef.current.forEach((chunk) => { audio.set(chunk, offset); offset += chunk.length; });
        const shifted = audio.slice(Math.floor(1600));
        workerRef.current?.postMessage({ type: "transcribe", sessionId: sessionRef.current, id: ++inferenceId, audio, shifted }, [audio.buffer, shifted.buffer]);
      }, 400);
      dispatch({ type: "START", sessionId: sessionRef.current, pointer: Math.max(0, expected.findIndex((word) => word.verseKey === startAyah)) });
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      setMicError(name === "NotAllowedError" ? "لم يُسمح للوصول إلى الميكروفون. فعّل الإذن ثم أعد المحاولة." : "لا يتوفر ميكروفون أو تعذر تشغيله.");
    }
  };

  const toggleAyah = (verseKey: string) => {
    if (state.phase === "listening") return;
    if (state.phase === "stopped") resetToSelecting();
    if (verseKey === selectedStartAyah) {
      setPreviewStartAyah((current) => !current);
    } else {
      setSelectedStartAyah(verseKey);
      setPreviewStartAyah(true);
    }
  };

  const stopManual = () => {
    stopCapture();
    sessionRef.current += 1;
    setState((current) => tasmee3Reducer(current, { type: "STOP", reason: "manual" }, []));
  };

  const mistakeWord = state.stopReason === "mistake" && state.redWord !== null ? expected[state.redWord] : undefined;
  const message = mistakeWord
    ? `غلطت في كلمة «${mistakeWord.text}» في الآية رقم ${mistakeWord.ayah.toLocaleString("ar-EG")}. اختر الآية التي ستبدأ منها ثم اضغط «ابدأ التسميع» من جديد`
    : state.stopReason === "finished" ? "أتممتَ التسميع" : "";

  return (
    <div dir="rtl" className="mx-auto max-w-5xl">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="mb-2 text-xs font-bold text-gold">تسميع من الحفظ</p>
          <h1 className="text-3xl font-bold text-primary-900 dark:text-primary-200">التسميع</h1>
        </div>
        <div className="flex gap-2">
          <select aria-label="اختر سورة" className="min-h-11 rounded-xl border border-outline bg-surface px-3 dark:border-outline-night dark:bg-surface-night" value="" onChange={(event) => fetch(`/api/quran/locate/${event.target.value}`).then((r) => r.json()).then((data) => void loadPage(data.verses?.[0]?.page_number ?? page)).catch(() => undefined)}>
            <option value="">اختر سورة</option>
            {Array.from({ length: 114 }, (_, i) => i + 1).map((number) => <option key={number} value={number}>{number}</option>)}
          </select>
          <label className="sr-only" htmlFor="tasmee3-page">رقم الصفحة</label>
          <input id="tasmee3-page" type="number" min={1} max={604} value={page} onChange={(event) => void loadPage(Number(event.target.value))} className="h-11 w-24 rounded-xl border border-outline bg-surface text-center dark:border-outline-night dark:bg-surface-night" />
        </div>
      </header>

      <section className="rounded-[1.75rem] border border-gold/30 bg-surface-paper p-3 shadow-sm sm:p-8 dark:bg-surface-night-paper">
        {!modelReady && !modelError && <div role="status" className="mb-4 rounded-xl bg-gold/10 px-4 py-3 text-sm">جارٍ تجهيز المستمع… {modelProgress.toLocaleString("ar-EG")}٪</div>}
        {modelError && <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-red-700/30 p-3 text-sm"><span>تعذّر تحميل الموديل، تأكد من اتصالك ثم أعد المحاولة</span><button className="min-h-11 rounded-lg px-3 font-bold" onClick={() => { setModelReady(false); setModelProgress(0); setModelError(""); setSelfTestTranscript(""); setSelfTestMs(null); setModelAttempt((attempt) => attempt + 1); }}>إعادة المحاولة</button></div>}
        {micError && <div role="alert" className="mb-4 rounded-xl border border-red-700/30 p-3 text-sm">{micError}</div>}

        {(loading || (words.length > 0 && !fontReady)) && <p role="status" className="py-16 text-center text-sm">جارٍ تحميل الصفحة…</p>}
        {!loading && words.length > 0 && fontReady && (
          <div dir="rtl" className="mx-auto max-w-3xl text-center" style={{ fontFamily: `${qcfFamily(page)}, Amiri, serif`, fontSize: "1.9rem", lineHeight: 2.15 }}>
            {byLine(words).map(([lineNumber, lineWords]) => (
              <div key={lineNumber} className="relative min-h-10">
                {lineWords.map((word, index) => {
                  const verseKey = word.verse_key ?? "";
                  const wordIndex = words.indexOf(word);
                  const endsVerse = wordIndex === words.length - 1 || words[wordIndex + 1]?.verse_key !== verseKey;
                  const expectedIndex = expectedIndexByWord.get(wordIndex);
                  const revealed = expectedIndex !== undefined && state.revealed.includes(expectedIndex);
                  const red = expectedIndex !== undefined && state.redWord === expectedIndex;
                  const ayahIndex = ayahs.indexOf(verseKey);
                  const hidden = state.phase === "selecting"
                    ? !selectedStartAyah || ayahIndex > ayahs.indexOf(selectedStartAyah) || (verseKey === selectedStartAyah && !previewStartAyah)
                    : ayahIndex >= ayahs.indexOf(sessionStartAyah) && !revealed;
                  return (
                    <span key={`${verseKey}-${lineNumber}-${index}`} className="relative me-[0.05em]">
                      {endsVerse && verseKey && (
                        <button
                          type="button"
                          onClick={() => toggleAyah(verseKey)}
                          aria-pressed={verseKey === selectedStartAyah && previewStartAyah}
                          aria-label={`الآية ${verseKey}`}
                          className="z-10 mx-1 inline-grid size-11 place-items-center rounded-full align-middle text-[1rem]"
                          style={{ fontFamily: "Amiri, serif" }}
                        >{Number(ayahNumber(verseKey)).toLocaleString("ar-EG")}</button>
                      )}
                      {word.char_type_name === "word" && (
                        <span
                          data-ayah={verseKey}
                          data-word-index={wordIndex}
                          className={`inline-block ${red ? "text-[#B91C1C] dark:text-[#FF8A8A]" : revealed ? "text-[#166534] dark:text-[#86EFAC]" : ""}`}
                          style={{ opacity: hidden ? 0 : 1, borderBottom: hidden ? `2px solid ${red ? "#B91C1C" : "currentColor"}` : undefined }}
                        >{word.code_v2 ?? word.text_uthmani}</span>
                      )}
                    </span>
                  );
                })}
              </div>
            ))}
          </div>
        )}

        {message && <div role="alert" className="mx-auto mt-5 max-w-xl rounded-xl border border-red-700/30 bg-red-50 px-4 py-3 text-center text-sm font-bold text-red-800 dark:bg-red-950/30 dark:text-red-200">{message}</div>}

        {collectedErrors.length > 0 && (
          <div className="mx-auto mt-5 max-w-xl rounded-xl border border-gold/30 px-4 py-3">
            <div className="mb-2 flex items-center justify-between gap-3">
              <h2 className="text-sm font-bold">أخطاء هذه الصفحة ({collectedErrors.reduce((sum, error) => sum + error.count, 0).toLocaleString("ar-EG")})</h2>
              <button type="button" className="min-h-11 rounded-lg px-3 text-sm font-bold" onClick={() => { setCollectedErrors([]); try { window.localStorage.removeItem(`sakina:v1:tasmee3:errors:${page}`); } catch { /* storage unavailable */ } }}>مسح الأخطاء</button>
            </div>
            <ul className="space-y-1 text-sm">
              {collectedErrors.map((error) => (
                <li key={`${error.verseKey}-${error.word}`} className="flex items-center justify-between gap-3">
                  <span>كلمة «{error.word}» في الآية رقم {error.ayah.toLocaleString("ar-EG")}</span>
                  {error.count > 1 && <span className="font-bold text-red-700 dark:text-red-300">×{error.count.toLocaleString("ar-EG")}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2 border-t border-gold/30 pt-4">
          {state.phase === "selecting" && <>
            <button type="button" disabled={!modelReady || !startAyah} onClick={() => void start()} className="min-h-12 rounded-xl bg-primary-900 px-5 text-sm font-bold text-white disabled:opacity-40">
              ابدأ التسميع
            </button>
            {!startAyah && <span className="text-sm text-ink-muted dark:text-ink-night-muted">اضغط رقم الآية التي ستبدأ منها</span>}
            <button type="button" disabled={page <= 1} onClick={() => void loadPage(page - 1)} className="min-h-12 rounded-xl border border-outline px-4 text-sm dark:border-outline-night">السابق</button>
            <button type="button" disabled={page >= 604} onClick={() => void loadPage(page + 1)} className="min-h-12 rounded-xl border border-outline px-4 text-sm dark:border-outline-night">التالي</button>
          </>}
          {state.phase === "listening" && <><span role="status" className="rounded-full bg-emerald-700/10 px-4 py-2 text-sm font-bold text-emerald-800 dark:text-emerald-200">المستمع يعمل</span><button type="button" onClick={stopManual} className="min-h-12 rounded-xl bg-primary-900 px-5 text-sm font-bold text-white">إيقاف</button></>}
          {state.phase === "stopped" && <button type="button" onClick={() => resetToSelecting()} className="min-h-12 rounded-xl bg-primary-900 px-5 text-sm font-bold text-white">تحديد الآيات من جديد</button>}
        </div>
      </section>

      <p className="mt-4 text-center text-xs leading-6 text-ink-muted dark:text-ink-night-muted">الصوت يُعالَج على جهازك ولا يُرفع إلى أي خادم<br />المدقق آلي وقد يخطئ، ولا يغني عن مراجعة شيخ</p>
      {debug && <aside className="mt-4 rounded-xl border border-outline bg-surface p-3 text-xs dark:border-outline-night dark:bg-surface-night"><div>Hypothesis: {hypothesis || "—"}</div><div>Inference: {inferenceMs} ms</div><div>Self-test: {selfTestStatus || selfTestTranscript || "—"}</div><div>Self-test inference: {selfTestMs === null ? "—" : `${selfTestMs} ms`}</div><div>Backend: {backend}</div>{modelError && <div className="mt-2 text-red-700 dark:text-red-300">Model error: {modelError}</div>}<Link className="mt-2 inline-block underline" href="/tasmee3">إغلاق لوحة التصحيح</Link></aside>}
    </div>
  );
}

async function loadSelfTestAudio(): Promise<Float32Array | null> {
  const debug = new URLSearchParams(window.location.search).get("debug") === "1";
  const response = await fetch(`/api/tasmee3/selftest${debug ? "?debug=1" : ""}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Self-test audio request failed: ${response.status}`);
  const context = new AudioContext();
  try {
    const decoded = await context.decodeAudioData(await response.arrayBuffer());
    const source = decoded.getChannelData(0);
    const sampleCount = Math.min(16000 * 8, Math.floor(source.length * 16000 / decoded.sampleRate));
    const result = new Float32Array(sampleCount);
    for (let index = 0; index < sampleCount; index += 1) {
      result[index] = source[Math.floor(index * decoded.sampleRate / 16000)] ?? 0;
    }
    return result;
  } finally {
    await context.close();
  }
}
