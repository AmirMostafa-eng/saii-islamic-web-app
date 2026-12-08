"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { EnginePhase } from "./use-tilawa";

type Options = {
  model: string;
  label: string;
  /** Whisper models need the language pinned, or they answer in English. */
  whisper?: boolean;
  dtype?: "q4" | "q8";
  /** "auto" uses the GPU when the browser has one, "wasm" pins the CPU. */
  device?: "auto" | "wasm";
  onText: (text: string) => void;
  onProgress: (loaded: number, total: number) => void;
};

/** What the diagnostics line shows: the microphone, the worker, and the last raw transcript. */
export type EngineDiagnostics = {
  model: string;
  device: string;
  deviceNote: string | null;
  micSamples: number;
  micPeak: number;
  ctxState: string;
  sentSamples: number;
  sentPeak: number;
  pending: number;
  pendingSince: number | null;
  chunks: number;
  lastRaw: string | null;
  lastAt: string | null;
  lastFailed: string | null;
  decodeMs: number | null;
  avgDecodeMs: number | null;
};

export function emptyDiagnostics(model: string): EngineDiagnostics {
  return {
    model,
    device: "—",
    deviceNote: null,
    micSamples: 0,
    micPeak: 0,
    ctxState: "—",
    sentSamples: 0,
    sentPeak: 0,
    pending: 0,
    pendingSince: null,
    chunks: 0,
    lastRaw: null,
    lastAt: null,
    lastFailed: null,
    decodeMs: null,
    avgDecodeMs: null,
  };
}

const WINDOW_SECONDS = 7;
const TICK_MS = 700;
const SAMPLE_RATE = 16000;

function clock() {
  return new Date().toLocaleTimeString("en-GB", { hour12: false });
}

/**
 * A chunk recogniser running in a worker, so decoding never blocks the page. It
 * transcribes the audio heard so far; the screen aligns the transcript to the ayah.
 * Everything it knows about the microphone and the model is kept in a ref, so the
 * diagnostics line can read it without re-rendering the mushaf.
 */
export function useCtcEngine({ model, label, whisper = false, dtype = "q4", device = "auto", onText, onProgress }: Options) {
  const [phase, setPhase] = useState<EnginePhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const workerRef = useRef<Worker | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const pcmRef = useRef<Float32Array[]>([]);
  const decodeTotalRef = useRef(0);
  const textRef = useRef(onText);
  const progressRef = useRef(onProgress);
  const diagRef = useRef<EngineDiagnostics>(emptyDiagnostics(model));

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
    diagRef.current = emptyDiagnostics(model);
    decodeTotalRef.current = 0;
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
      // No processing at all: the phone's own gain control pushed the input into
      // clipping, and echo/noise filtering colours the recitation the model hears.
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      streamRef.current = stream;
      const ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
      ctxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      pcmRef.current = [];
      processor.onaudioprocess = (event) => {
        const data = new Float32Array(event.inputBuffer.getChannelData(0));
        pcmRef.current.push(data);
        const diag = diagRef.current;
        diag.micSamples += data.length;
        for (let index = 0; index < data.length; index += 1) {
          const value = Math.abs(data[index]);
          if (value > diag.micPeak) diag.micPeak = value;
        }
      };
      source.connect(processor);
      processor.connect(ctx.destination);
      diagRef.current.ctxState = ctx.state;
      setPhase("listening");
      timerRef.current = window.setInterval(() => {
        diagRef.current.ctxState = ctx.state;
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
        diagRef.current.pending = inflight;
        diagRef.current.pendingSince = Date.now();
        setBusy(true);
        workerRef.current.postMessage({ type: "transcribe", id: Date.now(), audio: heard }, [heard.buffer]);
      }, TICK_MS);
    };

    worker.onmessage = (
      event: MessageEvent<{
        type: string;
        loaded?: number;
        total?: number;
        text?: string;
        message?: string;
        samples?: number;
        peak?: number;
        ms?: number;
        failed?: string;
        device?: string;
        dtype?: string;
        note?: string;
      }>,
    ) => {
      const message = event.data;
      if (message.type === "progress" && message.loaded && message.total) {
        progressRef.current(message.loaded, message.total);
        return;
      }
      if (message.type === "ready") {
        const active = `${message.device ?? "wasm"} ${message.dtype ?? dtype}`;
        diagRef.current.device = active;
        diagRef.current.deviceNote = message.note ?? null;
        setInfo(`${label} · ${active} · worker`);
        void openMic().catch((value) => {
          setError(
            value instanceof DOMException && value.name === "NotAllowedError"
              ? "المايك مرفوض. فعّله للسايت من إعدادات المتصفح واضغط ابدأ تاني."
              : `مش عارف أفتح المايك: ${value instanceof Error ? value.message : String(value)}`,
          );
          diagRef.current.ctxState = `mic error: ${value instanceof Error ? value.name : String(value)}`;
          setPhase("error");
        });
        return;
      }
      if (message.type === "audio") {
        diagRef.current.sentSamples = message.samples ?? 0;
        diagRef.current.sentPeak = message.peak ?? 0;
        return;
      }
      if (message.type === "text") {
        inflight = Math.max(0, inflight - 1);
        diagRef.current.pending = inflight;
        diagRef.current.pendingSince = inflight > 0 ? Date.now() : null;
        diagRef.current.chunks += 1;
        diagRef.current.lastRaw = message.text ?? "";
        diagRef.current.lastAt = clock();
        diagRef.current.decodeMs = message.ms ?? null;
        if (typeof message.ms === "number") {
          decodeTotalRef.current += message.ms;
          diagRef.current.avgDecodeMs = Math.round(decodeTotalRef.current / diagRef.current.chunks);
        }
        diagRef.current.lastFailed = message.failed ?? null;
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
    worker.postMessage({ type: "load", model, dtype, whisper, device });
  }, [device, dtype, label, model, teardown, whisper]);

  return { phase, error, info, busy, start, stop, diagRef };
}
