"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { EngineMistake, EnginePhase, EngineSignal, EngineWord } from "./use-tilawa";

// Quran Lab (TajweedFormer) runs in its own cross-origin frame and needs a web key
// bound to this page's exact https origin. Kept as a second engine so the same
// screen can be judged with both models.
const LOADER_URL = "https://web.quranlab.ai/4/loader.js";
export const KEY_STORAGE = "saii:quranlab-test:key";

type QLToken = { id: number; name: string; firstMs: number; peakMs: number; lastMs: number; confidence: number | null };
type QLDecoded = { text: string; tokens: QLToken[]; settled: number; isFinal: boolean };
type QLChunk = { index: number; startMs: number; endMs: number; speech: boolean; decoded: QLDecoded };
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
  backend: { kind: string; name: string };
  tokens: { wordBar: number; blank: number };
  reference: QLReference | null;
  listen: (options?: { endOnSilenceMs?: number; onChunk?: (chunk: QLChunk) => void }) => Promise<QLSession>;
};
type QLClient = {
  prefetch: (options?: { onProgress?: (value: { bytesDone: number; bytesTotal: number }) => void }) => Promise<{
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

let loaderPromise: Promise<QLLoader> | null = null;

function loadLoader(): Promise<QLLoader> {
  if (loaderPromise) return loaderPromise;
  loaderPromise = new Promise<QLLoader>((resolve, reject) => {
    if (window.QuranLab) {
      resolve(window.QuranLab);
      return;
    }
    const script = document.createElement("script");
    script.src = LOADER_URL;
    script.async = true;
    script.crossOrigin = "anonymous";
    script.onload = () => (window.QuranLab ? resolve(window.QuranLab) : reject(new Error("loader_empty")));
    script.onerror = () => reject(new Error("loader_failed"));
    document.head.appendChild(script);
  });
  return loaderPromise;
}

type ExpectedUnit = { unit: number; ayah: number; word: number };

type Options = {
  onSignal: (signal: EngineSignal) => void;
  onMistake: (mistake: EngineMistake) => void;
  /** The Quran Lab path reports only settled errors, so nothing is judged early here. */
  onJudge: (location: EngineWord, state: string, errorClass: string) => void;
  onProgress: (loaded: number, total: number) => void;
};

export function useQuranLabEngine({ onSignal, onMistake, onProgress }: Options) {
  const clientRef = useRef<QLClient | null>(null);
  const modelRef = useRef<QLModel | null>(null);
  const sessionRef = useRef<QLSession | null>(null);
  const expectedRef = useRef<ExpectedUnit[]>([]);
  const cursorRef = useRef(0);
  const signalRef = useRef(onSignal);
  const mistakeRef = useRef(onMistake);
  const progressRef = useRef(onProgress);
  const [phase, setPhase] = useState<EnginePhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [needsKey, setNeedsKey] = useState(false);

  useEffect(() => {
    signalRef.current = onSignal;
    mistakeRef.current = onMistake;
    progressRef.current = onProgress;
  }, [onSignal, onMistake, onProgress]);

  const readKey = useCallback(() => {
    const stored = typeof window === "undefined" ? "" : window.localStorage.getItem(KEY_STORAGE) ?? "";
    if (!stored.trim()) setNeedsKey(true);
    return stored.trim();
  }, []);

  const applyChunk = useCallback((chunk: QLChunk) => {
    const model = modelRef.current;
    if (!model) return;
    const expected = expectedRef.current;
    if (!expected.length) return;
    let cursor = cursorRef.current;
    let insertion = false;
    for (const token of chunk.decoded.tokens) {
      if (token.id === model.tokens.wordBar) continue;
      let found = -1;
      for (let step = 0; step < 8 && cursor + step < expected.length; step += 1) {
        if (expected[cursor + step].unit === token.id) {
          found = cursor + step;
          break;
        }
      }
      if (found >= 0) cursor = found + 1;
      else insertion = true;
    }
    cursorRef.current = cursor;
    const last = cursor > 0 ? expected[cursor - 1] : null;
    const next = cursor < expected.length ? expected[cursor] : null;
    if (insertion && next) {
      mistakeRef.current({
        id: `chunk-${chunk.index}-${next.ayah}-${next.word}`,
        errorClass: "added_word",
        location: { ayah: next.ayah, word: next.word },
        afterMs: null,
      });
    }
    signalRef.current({
      observed: last ? { ayah: last.ayah, word: last.word } : null,
      error: null,
    });
  }, []);

  const start = useCallback(
    async (surah: number, fromAyah: number, toAyah: number) => {
      const key = readKey();
      if (!key) {
        setError("Quran Lab محتاج مفتاح web من sdk.quranlab.ai، والمفتاح لازم يكون مضاف عليه أصل الصفحة دي.");
        setPhase("idle");
        return;
      }
      setError(null);
      setPhase("loading");
      try {
        let client = clientRef.current;
        if (!client) {
          const loader = await loadLoader();
          client = await loader.TajweedClient.create({ key });
          clientRef.current = client;
        }
        await client.prefetch({
          onProgress: (value) => progressRef.current(value.bytesDone, value.bytesTotal),
        });
        const model = modelRef.current ?? (await client.model());
        modelRef.current = model;
        if (model.reference) {
          await model.reference.fetch();
          const units: ExpectedUnit[] = [];
          for (let ayah = fromAyah; ayah <= toAyah; ayah += 1) {
            try {
              const page = await model.reference.units(surah, ayah);
              for (let index = 0; index < page.units.length; index += 1) {
                units.push({ unit: page.units[index], ayah, word: page.words[index] ?? index + 1 });
              }
            } catch {
              /* an ayah with no reference units adds nothing */
            }
          }
          expectedRef.current = units;
        } else {
          expectedRef.current = [];
        }
        cursorRef.current = 0;
        setPhase("listening");
        const session = await model.listen({ endOnSilenceMs: 1500, onChunk: applyChunk });
        sessionRef.current = session;
        session.reportRecited(surah, fromAyah, toAyah);
        for await (const chunk of session.chunks) applyChunk(chunk);
      } catch (value) {
        const message = value instanceof Error ? value.message : String(value);
        setError(message.includes("invalid_key") || message.includes("server_rejected") ? "المفتاح أو أصل الصفحة مش مظبوطين على Quran Lab." : `Quran Lab وقف: ${message}`);
      } finally {
        sessionRef.current = null;
        setPhase(clientRef.current ? "ready" : "idle");
      }
    },
    [applyChunk, readKey],
  );

  const stop = useCallback(async () => {
    const session = sessionRef.current;
    sessionRef.current = null;
    try {
      await session?.cancel();
    } catch {
      /* the take ends either way */
    }
    setPhase(clientRef.current ? "ready" : "idle");
  }, []);

  return { phase, error, needsKey, setNeedsKey, start, stop };
}
