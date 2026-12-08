"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { EnginePhase } from "./use-tilawa";

type Asr = (audio: Float32Array, options?: Record<string, unknown>) => Promise<{ text?: string } | Array<{ text?: string }>>;

type Options = {
  model: string;
  label: string;
  /** Whisper models need the language pinned, or they answer in English. */
  whisper?: boolean;
  dtype?: "q4" | "q8";
  onText: (text: string) => void;
  onProgress: (loaded: number, total: number) => void;
};

const WINDOW_SECONDS = 7;
const TICK_MS = 700;
const SAMPLE_RATE = 16000;

/**
 * A chunk recogniser: it transcribes the audio heard so far, so its answer is final for
 * that audio. The screen aligns the transcript to the ayah words itself.
 */
export function useCtcEngine({ model, label, whisper = false, dtype = "q4", onText, onProgress }: Options) {
  const [phase, setPhase] = useState<EnginePhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const asrRef = useRef<Asr | null>(null);
  const modelRef = useRef<string | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const pcmRef = useRef<Float32Array[]>([]);
  const textRef = useRef(onText);
  const progressRef = useRef(onProgress);

  useEffect(() => {
    textRef.current = onText;
    progressRef.current = onProgress;
  }, [onText, onProgress]);

  const stop = useCallback(async () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    const ctx = ctxRef.current;
    ctxRef.current = null;
    try {
      await ctx?.close();
    } catch {
      /* closing twice is fine */
    }
    setPhase(asrRef.current ? "ready" : "idle");
  }, []);

  const start = useCallback(async () => {
    setError(null);
    setPhase("loading");
    try {
      if (asrRef.current && modelRef.current !== model) {
        asrRef.current = null;
      }
      let asr = asrRef.current;
      if (!asr) {
        const { pipeline } = await import("@huggingface/transformers");
        const loaded = await pipeline("automatic-speech-recognition", model, {
          dtype,
          device: "wasm",
          progress_callback: (event: { status?: string; loaded?: number; total?: number }) => {
            if (event.status === "progress" && event.loaded && event.total) {
              progressRef.current(event.loaded, event.total);
            }
          },
        });
        asr = loaded as unknown as Asr;
        asrRef.current = asr;
        modelRef.current = model;
        setInfo(`${label} · ${dtype} · wasm`);
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
      streamRef.current = stream;
      const ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
      ctxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      pcmRef.current = [];
      processor.onaudioprocess = (event) => {
        pcmRef.current.push(new Float32Array(event.inputBuffer.getChannelData(0)));
      };
      source.connect(processor);
      processor.connect(ctx.destination);
      setPhase("listening");
      let busy = false;
      timerRef.current = window.setInterval(() => {
        if (busy) return;
        const chunks = pcmRef.current;
        if (!chunks.length) return;
        busy = true;
        void (async () => {
          try {
            const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
            const all = new Float32Array(total);
            let offset = 0;
            for (const chunk of chunks) {
              all.set(chunk, offset);
              offset += chunk.length;
            }
            const heard = all.slice(Math.max(0, all.length - SAMPLE_RATE * WINDOW_SECONDS));
            const out = await (asr as Asr)(heard, whisper ? { language: "ar", task: "transcribe" } : undefined);
            const text = Array.isArray(out) ? out[0]?.text ?? "" : out?.text ?? "";
            if (text) textRef.current(text);
          } catch {
            /* a chunk can fail without ending the take */
          } finally {
            busy = false;
          }
        })();
      }, TICK_MS);
    } catch (value) {
      setError(`مش عارف أشغّل ${label}: ${value instanceof Error ? value.message : String(value)}`);
      setPhase(asrRef.current ? "ready" : "error");
    }
  }, [dtype, label, model, whisper]);

  return { phase, error, info, start, stop };
}
