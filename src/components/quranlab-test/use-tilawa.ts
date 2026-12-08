"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { EngineEvent, SessionPolicy, TilawaSession } from "@tilawa/core";
import type { Tilawa } from "@tilawa/core/web";

type WebModule = typeof import("@tilawa/core/web");

export type EnginePhase = "idle" | "loading" | "ready" | "listening" | "error";

/** What the model reports back: the word it heard, and the word it is waiting on. */
export type EngineSignal = {
  said: { ayah: number; word: number } | null;
  hold: { ayah: number; word: number } | null;
};

type Options = {
  onSignal: (signal: EngineSignal) => void;
  onProgress: (loaded: number, total: number) => void;
};

// Tilawa v2 runs on the device with no key. The model is fetched from tilawa.dev on
// the first take and cached by the browser afterwards.
export function useTilawaEngine({ onSignal, onProgress }: Options) {
  const webRef = useRef<WebModule | null>(null);
  const engineRef = useRef<Tilawa | null>(null);
  const sessionRef = useRef<TilawaSession | null>(null);
  const micRef = useRef<{ stop: () => Promise<unknown> } | null>(null);
  const signalRef = useRef(onSignal);
  const progressRef = useRef(onProgress);
  const [phase, setPhase] = useState<EnginePhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    signalRef.current = onSignal;
    progressRef.current = onProgress;
  }, [onSignal, onProgress]);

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
    if (event.type === "checker") {
      if (event.state === "suspected") return;
      const wrong = event.errorClass === "wrong_word" || event.errorClass === "omitted_word";
      if (!wrong) return;
      signalRef.current({ said: null, hold: { ayah: event.location.ayah, word: event.location.word } });
      return;
    }
    if (event.type !== "position") return;
    const observed = event.observed[0]?.word ?? null;
    const expected = event.expected ?? null;
    if (!observed || !expected) return;
    const sameWord = observed.ayah === expected.ayah && observed.word === expected.word;
    signalRef.current({
      said: sameWord ? { ayah: observed.ayah, word: observed.word } : null,
      hold: sameWord ? null : { ayah: expected.ayah, word: expected.word },
    });
  }, []);

  const start = useCallback(
    (surah: number, fromAyah: number, toAyah: number) => {
      const web = webRef.current;
      const prepared = web ? web.prepareMicrophone() : null;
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
              onProgress: (value) => progressRef.current(value.loaded, value.total),
            });
            engineRef.current = engine;
            setInfo(`${engine.model.id} · ${engine.model.tier ?? "lite"} · ${engine.model.backend}`);
          }
          const policy: SessionPolicy = { confirm: { after: "delay", ms: 2500 } };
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

  return { phase, error, info, start, stop };
}
