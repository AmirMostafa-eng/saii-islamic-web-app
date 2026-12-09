"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { EngineEvent, SessionPolicy, TilawaSession } from "@tilawa/core";
import type { Tilawa } from "@tilawa/core/web";

type WebModule = typeof import("@tilawa/core/web");

export type EnginePhase = "idle" | "loading" | "ready" | "listening" | "error";
export type EngineWord = { ayah: number; word: number; surah?: number };

/**
 * What the model reports, unjudged: the word it just heard, or the word it flagged
 * as an error. The screen decides whether that word is the one that is due.
 */
export type EngineSignal = {
  observed: EngineWord | null;
  error: EngineWord | null;
  /** How well the speech fitted the word he landed on: the tracker's own numbers. */
  fit: { confidence: number; cost: number; per: number; state: string; hold: boolean } | null;
  /** The words the evidence actually covers, start to the word just heard. */
  span: { start: EngineWord; end: EngineWord } | null;
  /** Words shown earlier that he said as another place: they go dark again. */
  withdrawn: EngineWord[] | null;
};

export type EngineMistake = { id: string; errorClass: string; location: EngineWord; afterMs: number | null };

/** What the checker heard against what the word says, when it says so. */
export type JudgeDetail = {
  expected?: string;
  observed?: string;
  confidence: number;
  occurrence?: number;
  due: boolean;
};

type Options = {
  onSignal: (signal: EngineSignal) => void;
  onMistake: (mistake: EngineMistake) => void;
  /** Every word the checker has an opinion about, before it is final. */
  onJudge: (location: EngineWord, state: string, errorClass: string, detail: JudgeDetail) => void;
  onProgress: (loaded: number, total: number) => void;
  /** Every raw event the engine emits, for the test build's diagnostics line. */
  onEvent?: (line: string) => void;
};

// Tilawa v2 runs on the device with no key. The model is fetched from tilawa.dev on
// the first take and cached by the browser afterwards.
export function useTilawaEngine({ onSignal, onMistake, onJudge, onProgress, onEvent }: Options) {
  const webRef = useRef<WebModule | null>(null);
  const engineRef = useRef<Tilawa | null>(null);
  const sessionRef = useRef<TilawaSession | null>(null);
  const micRef = useRef<{ stop: () => Promise<unknown> } | null>(null);
  const signalRef = useRef(onSignal);
  const mistakeRef = useRef(onMistake);
  const judgeRef = useRef(onJudge);
  const progressRef = useRef(onProgress);
  const eventRef = useRef(onEvent);
  const suspectedRef = useRef(new Map<string, number>());
  const [phase, setPhase] = useState<EnginePhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    signalRef.current = onSignal;
    mistakeRef.current = onMistake;
    judgeRef.current = onJudge;
    progressRef.current = onProgress;
    eventRef.current = onEvent;
  }, [onSignal, onMistake, onJudge, onProgress, onEvent]);

  // The web module is tiny next to the model; load it early so a tap can open the
  // microphone synchronously, which iOS requires.
  useEffect(() => {
    let alive = true;
    void import("@tilawa/core/web")
      .then((web) => {
        if (alive) webRef.current = web;
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      sessionRef.current = null;
      micRef.current = null;
      void engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  const handle = useCallback((event: EngineEvent) => {
    if (event.type === "position") {
      const head = event.observed[0];
      eventRef.current?.(
        `pos ${event.state} ${head ? `${head.word.ayah}:${head.word.word}` : "-"} c=${
          head ? head.confidence.toFixed(2) : "-"
        }`,
      );
      const top = event.observed[0];
      if (!top) return;
      // A locked position is the tracker's settled read. A weaker read is only taken when
      // the model is sure of it, so a retried word can still come through.
      if (event.state !== "locked" && !(event.state === "ambiguous" && top.confidence >= 0.3)) return;
      const observed = top.word;
      const span = top.span
        ? {
            start: { ayah: top.span.start.ayah, word: top.span.start.word },
            end: { ayah: top.span.end.ayah, word: top.span.end.word },
          }
        : null;
      const withdrawn =
        event.withdrawn?.map((ref) => ({ ayah: ref.ayah, word: ref.word, surah: ref.surah })) ?? null;
      signalRef.current({
        observed: { ayah: observed.ayah, word: observed.word, surah: observed.surah },
        error: null,
        fit: {
          confidence: top.confidence,
          cost: top.cost,
          per: top.per,
          state: event.state,
          hold: event.hold === "start",
        },
        span,
        withdrawn,
      });
      return;
    }
    if (event.type !== "checker") return;
    eventRef.current?.(`chk ${event.state} ${event.errorClass} @${event.location.ayah}:${event.location.word}`);
    const detail: JudgeDetail = {
      expected: event.expected,
      observed: event.observed,
      confidence: event.confidence,
      occurrence: event.occurrence,
      due: event.due === true,
    };
    if (event.state === "suspected") {
      if (!suspectedRef.current.has(event.id)) suspectedRef.current.set(event.id, event.timeMs);
      judgeRef.current(event.location, event.state, event.errorClass, detail);
      return;
    }
    judgeRef.current(event.location, event.state, event.errorClass, detail);
    const first = suspectedRef.current.get(event.id);
    mistakeRef.current({
      id: event.id,
      errorClass: event.errorClass,
      location: { ayah: event.location.ayah, word: event.location.word },
      afterMs: first === undefined ? null : event.timeMs - first,
    });
    if (event.errorClass === "wrong_word" || event.errorClass === "omitted_word") {
      signalRef.current({
        observed: null,
        error: { ayah: event.location.ayah, word: event.location.word, surah: event.location.surah },
        fit: null,
        span: null,
        withdrawn: null,
      });
    }
  }, []);

  const start = useCallback(
    (surah: number, fromAyah: number, toAyah: number) => {
      const web = webRef.current;
      const prepared = web ? web.prepareMicrophone() : null;
      suspectedRef.current = new Map();
      setError(null);
      void (async () => {
        try {
          let engine = engineRef.current;
          if (!engine) {
            setPhase("loading");
            const webModule = webRef.current ?? (await import("@tilawa/core/web"));
            webRef.current = webModule;
            engine = await webModule.createTilawa({
              tier: "lite",
              // Keep the greedy decode of the speech itself: the only literal record of what
              // he said, since the engine reports positions and never text.
              recordEvidence: true,
              onProgress: (value) => progressRef.current(value.loaded, value.total),
            });
            engineRef.current = engine;
            setInfo(`${engine.model.id} · ${engine.model.tier ?? "lite"} · ${engine.model.backend}`);
          }
          // A word is not held back by a fixed timer: the checker resolves a suspicion as soon as
          // the next word's evidence arrives, so a word he clearly said appears at once and one he
          // clearly did not is rejected at once, instead of both waiting the same 2.5 s.
          const policy: SessionPolicy = { confirm: { after: "next-word" } };
          const session = engine.startMemorization({ surah, fromAyah, toAyah }, policy);
          sessionRef.current = session;
          session.subscribe(handle);
          setPhase("listening");
          micRef.current = prepared ? await engine.listen(session, { prepared }) : await engine.listen(session);
        } catch (value) {
          if (prepared) prepared.release();
          const reason = (value as { reason?: string }).reason;
          const message = value instanceof Error ? value.message : String(value);
          setError(
            reason === "denied"
              ? "المايك مرفوض. فعّله للسايت من إعدادات المتصفح وبعدها اضغط ابدأ تاني."
              : reason === "unavailable"
                ? "مفيش مايك متاح للمتصفح ده."
                : reason === "insecure-context"
                  ? "الصفحة لازم تكون https عشان المايك يشتغل."
                  : `مش عارف أبدأ: ${message}`,
          );
          setPhase(engineRef.current ? "ready" : "error");
        }
      })();
    },
    [handle],
  );

  const stop = useCallback(async () => {
    const mic = micRef.current;
    const session = sessionRef.current;
    micRef.current = null;
    sessionRef.current = null;
    try {
      await mic?.stop();
    } catch {
      /* the take ends either way */
    }
    try {
      session?.mistakes();
    } catch {
      /* a finished session may refuse the summary */
    }
    setPhase(engineRef.current ? "ready" : "idle");
  }, []);

  /** The phonemes the model actually decoded so far, in order. */
  const evidence = useCallback(() => sessionRef.current?.evidence() ?? [], []);

  return { phase, error, info, start, stop, evidence };
}
