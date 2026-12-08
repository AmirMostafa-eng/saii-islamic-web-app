"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { EnginePhase } from "./use-tilawa";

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
 * A chunk recogniser running in a worker, so decoding never blocks the page. It
 * transcribes the audio heard so far; the screen aligns the transcript to the ayah.
 */
export function useCtcEngine({ model, label, whisper = false, dtype = "q4", onText, onProgress }: Options) {
  const [phase, setPhase] = useState<EnginePhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const workerRef = useRef<Worker | null>(null);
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

  /** Everything the take owns, gone: mic, timer, worker. */
  const teardown = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    void ctxRef.current?.close().catch(() => undefined);
    ctxRef.current = null;
    pcmRef.current = [];
    const worker = workerRef.current;
    workerRef.current = null;
    if (worker) {
      worker.postMessage({ type: "dispose" });
      worker.terminate();
    }
    setBusy(false);
  }, []);

  // Switching engine or leaving the page drops the old model instead of keeping it.
  useEffect(() => () => teardown(), [teardown]);

  const stop = useCallback(async () => {
    teardown();
    setPhase(workerRef.current ? "ready" : "idle");
  }, [teardown]);

  const start = useCallback(async () => {
    setError(null);
    setPhase("loading");
    teardown();
    let worker: Worker;
    try {
      worker = new Worker(new URL("./asr-worker.ts", import.meta.url), { type: "module" });
    } catch (value) {
      setError(`مش عارف أشغّل الـ worker: ${value instanceof Error ? value.message : String(value)}`);
      setPhase("error");
      return;
    }
    workerRef.current = worker;
    let inflight = 0;

    const openMic = async () => {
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
      timerRef.current = window.setInterval(() => {
        if (inflight > 0 || !workerRef.current) return;
        const chunks = pcmRef.current;
        if (!chunks.length) return;
        const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
        const all = new Float32Array(total);
        let offset = 0;
        for (const chunk of chunks) {
          all.set(chunk, offset);
          offset += chunk.length;
        }
        const heard = all.slice(Math.max(0, all.length - SAMPLE_RATE * WINDOW_SECONDS));
        inflight += 1;
        setBusy(true);
        workerRef.current.postMessage({ type: "transcribe", id: Date.now(), audio: heard }, [heard.buffer]);
      }, TICK_MS);
    };

    worker.onmessage = (event: MessageEvent<{ type: string; loaded?: number; total?: number; text?: string; message?: string }>) => {
      const message = event.data;
      if (message.type === "progress" && message.loaded && message.total) {
        progressRef.current(message.loaded, message.total);
        return;
      }
      if (message.type === "ready") {
        setInfo(`${label} · ${dtype} · worker`);
        void openMic().catch((value) => {
          setError(
            value instanceof DOMException && value.name === "NotAllowedError"
              ? "المايك مرفوض. فعّله للسايت من إعدادات المتصفح واضغط ابدأ تاني."
              : `مش عارف أفتح المايك: ${value instanceof Error ? value.message : String(value)}`,
          );
          setPhase("error");
        });
        return;
      }
      if (message.type === "text") {
        inflight = Math.max(0, inflight - 1);
        setBusy(inflight > 0);
        if (message.text) textRef.current(message.text);
        return;
      }
      if (message.type === "error") {
        setError(`مش عارف أشغّل ${label}: ${message.message ?? "خطأ غير معروف"}`);
        setPhase("error");
      }
    };
    worker.onerror = () => {
      setError(`الـ worker بتاع ${label} وقع.`);
      setPhase("error");
    };
    worker.postMessage({ type: "load", model, dtype, whisper });
  }, [dtype, label, model, teardown, whisper]);

  return { phase, error, info, busy, start, stop };
}
