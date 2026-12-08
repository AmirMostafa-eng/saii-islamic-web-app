"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CheckerEvent, EngineEvent, SessionPolicy, TilawaSession, WordRef } from "@tilawa/core";
import type { Tilawa } from "@tilawa/core/web";
import { indexOfWord, megabytes, seconds, type PassageWord } from "./shared";

type WebModule = typeof import("@tilawa/core/web");

type Props = {
  surah: number;
  ayahFrom: number;
  ayahTo: number;
  words: PassageWord[];
  onPosition: (index: number | null) => void;
};

type Phase = "idle" | "loading" | "ready" | "listening" | "error";

const CLASS_LABEL: Record<string, string> = {
  wrong_word: "كلمة غلط",
  omitted_word: "كلمة ناقصة",
  added_word: "كلمة زيادة",
  skipped_passage: "مقطع اتخطى",
};

export function TilawaPanel({ surah, ayahFrom, ayahTo, words, onPosition }: Props) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState<{ stage: string; loaded: number; total: number } | null>(null);
  const [info, setInfo] = useState<{ model: string; tier: string; backend: string; reference: string } | null>(null);
  const [mode, setMode] = useState<"memorization" | "free">("memorization");
  const [confirmMode, setConfirmMode] = useState<"delay" | "next-word">("delay");
  const [policyText, setPolicyText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [position, setPosition] = useState<{ state: string; observed: WordRef | null; expected: WordRef | null; confidence: number; outside: boolean } | null>(null);
  const [checkers, setCheckers] = useState<Array<{ id: string; state: string; errorClass: string; location: WordRef; decidedAfterMs: number | null }>>([]);
  const [lags, setLags] = useState<number[]>([]);
  const [summary, setSummary] = useState<Array<{ errorClass: string; location: WordRef }> | null>(null);
  const [takeMs, setTakeMs] = useState<number | null>(null);

  const webRef = useRef<WebModule | null>(null);
  const engineRef = useRef<Tilawa | null>(null);
  const sessionRef = useRef<TilawaSession | null>(null);
  const micRef = useRef<{ stop: () => Promise<unknown> } | null>(null);
  const startedAtRef = useRef(0);
  const suspectedRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    return () => {
      void engineRef.current?.dispose();
      engineRef.current = null;
      webRef.current = null;
    };
  }, []);

  const prepare = useCallback(async () => {
    if (engineRef.current) return;
    setError(null);
    setPhase("loading");
    try {
      const web = await import("@tilawa/core/web");
      webRef.current = web;
      const engine = await web.createTilawa({
        tier: "lite",
        onProgress: (value) => setProgress({ stage: value.stage, loaded: value.loaded, total: value.total }),
      });
      engineRef.current = engine;
      setInfo({
        model: engine.model.id,
        tier: engine.model.tier ?? "lite",
        backend: engine.model.backend,
        reference: engine.capabilities.referenceVersion,
      });
      setPhase("ready");
    } catch (value) {
      setError(`مش عارف أحمّل Tilawa: ${value instanceof Error ? value.message : String(value)}`);
      setPhase("error");
    }
  }, []);

  const handleEvent = useCallback(
    (event: EngineEvent) => {
      if (event.type !== "capabilities") {
        const lag = Math.max(0, performance.now() - startedAtRef.current - event.timeMs);
        setLags((previous) => [...previous.slice(-299), lag]);
      }

      if (event.type === "position") {
        const observed = event.observed[0]?.word ?? null;
        const expected = event.expected ?? null;
        const index = observed ? indexOfWord(words, observed.ayah, observed.word) : -1;
        onPosition(index >= 0 ? index : null);
        setPosition({
          state: event.state,
          observed,
          expected,
          confidence: event.observed[0]?.confidence ?? 0,
          outside: index < 0,
        });
        return;
      }

      if (event.type === "checker") {
        const first = suspectedRef.current.get(event.id);
        if (first === undefined) suspectedRef.current.set(event.id, event.timeMs);
        const decidedAfterMs = event.state === "suspected" ? null : event.timeMs - (first ?? event.timeMs);
        setCheckers((previous) => {
          const next = previous.filter((item) => item.id !== event.id);
          next.push({
            id: event.id,
            state: event.state,
            errorClass: event.errorClass,
            location: event.location,
            decidedAfterMs,
          });
          return next.slice(-12);
        });
      }
    },
    [onPosition, words],
  );

  const start = useCallback(async () => {
    const web = webRef.current;
    const engine = engineRef.current;
    if (!web || !engine) return;
    setError(null);
    setSummary(null);
    setCheckers([]);
    setLags([]);
    setTakeMs(null);
    suspectedRef.current = new Map();
    setPhase("listening");
    const prepared = web.prepareMicrophone();
    try {
      const policy: SessionPolicy = confirmMode === "delay" ? { confirm: { after: "delay", ms: 2500 } } : { confirm: { after: "next-word" } };
      const session =
        mode === "free"
          ? engine.startFreeRecitation(policy)
          : engine.startMemorization({ surah, fromAyah: ayahFrom, toAyah: ayahTo }, policy);
      sessionRef.current = session;
      const confirm = session.policy.confirm;
      setPolicyText(
        `${confirm.after === "delay" ? `تأكيد بعد ${(confirm.ms / 1000).toFixed(1)} ثانية` : "تأكيد عند بداية الكلمة اللي بعدها"} · أقل ثقة ${session.policy.minConfidence}`,
      );
      session.subscribe(handleEvent);
      startedAtRef.current = performance.now();
      micRef.current = await engine.listen(session, { prepared });
    } catch (value) {
      prepared.release();
      const reason = (value as { reason?: string }).reason;
      const message = value instanceof Error ? value.message : String(value);
      setError(
        reason === "denied"
          ? "المايك مرفوض. فعّله للسايت من إعدادات كروم وبعدها اضغط الزرار تاني."
          : reason === "unavailable"
            ? "مفيش مايك متاح للمتصفح."
            : reason === "insecure-context"
              ? "الصفحة لازم تكون https عشان المايك يشتغل."
              : `مش عارف أبدأ الجلسة: ${message}. راجع المقطع (السورة ورقم الآيات) وجرب تاني.`,
      );
      setPhase(engineRef.current ? "ready" : "error");
    }
  }, [ayahFrom, ayahTo, confirmMode, handleEvent, mode, surah]);

  const stop = useCallback(async () => {
    const mic = micRef.current;
    const session = sessionRef.current;
    micRef.current = null;
    try {
      await mic?.stop();
    } catch {
      /* the take ends either way */
    }
    if (session) {
      const mistakes = session.mistakes();
      setSummary(mistakes.map((item: CheckerEvent) => ({ errorClass: item.errorClass, location: item.location })));
    }
    sessionRef.current = null;
    setTakeMs(Math.round(performance.now() - startedAtRef.current));
    setPhase("ready");
  }, []);

  const stats = (() => {
    if (!lags.length) return null;
    const sorted = [...lags].sort((a, b) => a - b);
    const mean = lags.reduce((total, value) => total + value, 0) / lags.length;
    return { mean: Math.round(mean), p95: Math.round(sorted[Math.floor(sorted.length * 0.95)] ?? 0), count: lags.length };
  })();

  return (
    <section className="rounded-xl border border-outline bg-surface p-4 dark:border-outline-night dark:bg-surface-night">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-primary-900 dark:text-ink-night">Tilawa v2 (مفتوح، من غير مفتاح)</h2>
        <span className="rounded-full bg-surface-high px-2 py-1 text-[11px] text-ink-muted dark:bg-surface-night-high dark:text-ink-night-muted">
          24.7 ميجا موديل + 8.5 مرجع + محرّك onnxruntime
        </span>
      </div>
      <p className="mt-1 text-xs leading-5 text-ink-muted dark:text-ink-night-muted">
        محرّك مفتوح المصدر (MIT)، بيشتغل على الجهاز من غير حساب ولا مفتاح. النسخة الخفيفة بتتنزّل مرة واحدة وبتتكاش، والـWASM بيتحمّل من عندهم.
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void prepare()}
          disabled={phase === "loading" || phase === "listening" || Boolean(info)}
          className="min-h-12 rounded-xl bg-primary-900 px-4 text-sm font-bold text-white disabled:opacity-60"
        >
          {phase === "loading" ? "بينزّل…" : info ? "اتجهّز" : "نزّل Tilawa وجهّزه"}
        </button>
        <label className="text-xs font-bold text-ink-muted dark:text-ink-night-muted">
          الوضع
          <select
            value={mode}
            onChange={(event) => setMode(event.target.value === "free" ? "free" : "memorization")}
            disabled={phase === "listening"}
            className="ms-2 min-h-11 rounded-xl border border-outline bg-surface px-2 text-sm text-ink dark:border-outline-night dark:bg-surface-night dark:text-ink-night"
          >
            <option value="memorization">تسميع المقطع المختار</option>
            <option value="free">تلاوة حرة</option>
          </select>
        </label>
        <label className="text-xs font-bold text-ink-muted dark:text-ink-night-muted">
          تأكيد الغلط
          <select
            value={confirmMode}
            onChange={(event) => setConfirmMode(event.target.value === "next-word" ? "next-word" : "delay")}
            disabled={phase === "listening"}
            className="ms-2 min-h-11 rounded-xl border border-outline bg-surface px-2 text-sm text-ink dark:border-outline-night dark:bg-surface-night dark:text-ink-night"
          >
            <option value="delay">بعد 2.5 ثانية</option>
            <option value="next-word">عند الكلمة اللي بعدها</option>
          </select>
        </label>
        <button
          type="button"
          onClick={() => (phase === "listening" ? void stop() : void start())}
          disabled={!info || phase === "loading"}
          className={`min-h-12 rounded-xl px-4 text-sm font-bold text-white disabled:opacity-60 ${phase === "listening" ? "bg-error" : "bg-primary-500"}`}
        >
          {phase === "listening" ? "وقّف" : "ابدأ"}
        </button>
      </div>

      <p className="mt-2 rounded-lg bg-gold-light p-2 text-xs leading-5 text-ink dark:bg-surface-night-high dark:text-ink-night">
        {mode === "memorization"
          ? `انت في وضع التسميع على ${surah}:${ayahFrom}–${ayahTo}: بيتقيّد بالمقطع، وبيعرض الكلمة المتوقعة، والأخطاء بتتأكد بعد ${confirmMode === "delay" ? "2.5 ثانية" : "الكلمة اللي بعدها"} مش فوراً.`
          : "انت في وضع التلاوة الحرة: بيلاقي مكانك من الصوت في أي حتة من القرآن وبيتبعك، مفيش مقطع متوقع ومفيش «الكلمة المفروض تكون جاية»، فمش بيوقفك على غلط."}
      </p>

      {progress && !info ? (
        <div className="mt-3">
          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-high dark:bg-surface-night-high">
            <div
              className="h-full rounded-full bg-primary-500 transition-[width]"
              style={{ width: `${progress.total ? Math.min(100, Math.round((progress.loaded / progress.total) * 100)) : 0}%` }}
            />
          </div>
          <p className="mt-1 text-xs text-ink-muted dark:text-ink-night-muted">
            {progress.stage} · {megabytes(progress.loaded)} من {megabytes(progress.total)} ميجا
          </p>
        </div>
      ) : null}

      {info ? (
        <p className="mt-2 rounded-lg bg-surface-high p-2 text-xs text-ink dark:bg-surface-night-high dark:text-ink-night" dir="ltr">
          {info.model} · tier {info.tier} · {info.backend} · ref {info.reference}
        </p>
      ) : null}

      {policyText ? <p className="mt-2 text-xs text-ink-muted dark:text-ink-night-muted">السياسة الشغالة: {policyText}</p> : null}

      {position ? (
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <Metric label="حالة التتبع" value={position.state} />
          <Metric label="الكلمة المسموعة" value={position.observed ? `${position.observed.ayah}:${position.observed.word}` : "—"} />
          <Metric label="الكلمة المتوقعة" value={position.expected ? `${position.expected.ayah}:${position.expected.word}` : "—"} />
          <Metric label="ثقة الموضع" value={position.confidence ? position.confidence.toFixed(2) : "—"} />
        </div>
      ) : null}
      {position?.outside ? (
        <p className="mt-2 text-xs text-warning">
          اللي بيتقال دلوقتي بره المقطع المختار ({position.observed?.surah}:{position.observed?.ayah}).
        </p>
      ) : null}

      {checkers.length ? (
        <div className="mt-3 max-h-52 overflow-y-auto rounded-lg bg-surface-canvas p-2 dark:bg-surface-night-canvas">
          <table className="w-full text-xs">
            <thead className="text-ink-muted dark:text-ink-night-muted">
              <tr>
                <th className="text-start">الحكم</th>
                <th className="text-start">النوع</th>
                <th className="text-start">الموضع</th>
                <th className="text-start">وقت التأكيد</th>
              </tr>
            </thead>
            <tbody>
              {checkers.map((item) => (
                <tr key={item.id}>
                  <td className="py-0.5 font-bold text-ink dark:text-ink-night">
                    {item.state === "confirmed" ? "اتأكد" : item.state === "resolved" ? "اتصلّح" : item.state === "uncertain" ? "مش واضح" : "متوقع"}
                  </td>
                  <td className="py-0.5 text-ink dark:text-ink-night">{CLASS_LABEL[item.errorClass] ?? item.errorClass}</td>
                  <td className="py-0.5 text-ink-muted dark:text-ink-night-muted">
                    {item.location.ayah}:{item.location.word}
                  </td>
                  <td className="py-0.5 text-ink-muted dark:text-ink-night-muted">
                    {item.decidedAfterMs === null ? "—" : `${seconds(item.decidedAfterMs)} ث`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {stats ? (
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <Metric label="آخر تأخير" value={`${Math.round(lags[lags.length - 1])} ms`} />
          <Metric label="المتوسط" value={`${stats.mean} ms`} />
          <Metric label="95%" value={`${stats.p95} ms`} />
          <Metric label="أحداث" value={String(stats.count)} />
        </div>
      ) : null}

      {summary ? (
        <p className="mt-2 text-xs leading-5 text-ink dark:text-ink-night">
          بعد ما وقفت: {summary.length} خطأ مؤكد
          {summary.length
            ? ` (${Array.from(new Set(summary.map((item) => CLASS_LABEL[item.errorClass] ?? item.errorClass))).join(" · ")})`
            : ""}
          {takeMs === null ? "" : ` · الجلسة ${seconds(takeMs)} ث`}
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="mt-3 rounded-lg bg-red-50 p-2 text-xs leading-5 text-red-800 dark:bg-red-950 dark:text-red-200">
          {error}
        </p>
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
