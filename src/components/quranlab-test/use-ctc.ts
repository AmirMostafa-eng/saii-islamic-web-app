"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { EnginePhase } from "./use-tilawa";

type Options = {
  model: string;
  label: string;
  /** Whisper models need the language pinned, or they answer in English. */
  whisper?: boolean;
  dtype?: "q4" | "q8";
  /** "auto" tries the GPU and falls back to the CPU, "wasm" pins the CPU. */
  device?: "auto" | "wasm";
  onText: (text: string) => void;
  onProgress: (loaded: number, total: number) => void;
};

type Step = { device: "webgpu" | "wasm"; dtype: string };

/** What the diagnostics line shows: the microphone, the worker, and the last raw transcript. */
export type EngineDiagnostics = {
  model: string;
  device: string;
  loadMs: number | null;
  warmupMs: number | null;
  attempts: string[];
  watchdog: string | null;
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
    loadMs: null,
    warmupMs: null,
    attempts: [],
    watchdog: null,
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
/** A GPU that has not answered the first decode by then is not slow, it is stuck. */
const FIRST_DECODE_TIMEOUT_MS = 20000;
const storeKey = (model: string) => `quranlab-test:compute:${model}`;

function clock() {
  return new Date().toLocaleTimeString("en-GB", { hour12: false });
}

function readSaved(model: string): Step | null {
  try {
    const raw = window.localStorage.getItem(storeKey(model));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Step;
    return parsed?.device && parsed?.dtype ? parsed : null;
  } catch {
    return null;
  }
}

function saveStep(model: string, step: Step) {
  try {
    window.localStorage.setItem(storeKey(model), JSON.stringify(step));
  } catch {
    // A phone in private mode has no storage: the next run just tries again.
  }
}

/**
 * A chunk recogniser running in a worker, so decoding never blocks the page. It
 * transcribes the audio heard so far; the screen aligns the transcript to the ayah.
 * On the GPU it walks a short ladder of precisions, and any step that does not
 * answer in time is killed and the next one tried, ending on the CPU.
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
  const watchdogRef = useRef<number | null>(null);
  const pcmRef = useRef<Float32Array[]>([]);
  const inflightRef = useRef(0);
  const decodeTotalRef = useRef(0);
  const planRef = useRef<Step[]>([]);
  const stepRef = useRef(0);
  const textRef = useRef(onText);
  const progressRef = useRef(onProgress);
  const diagRef = useRef<EngineDiagnostics>(emptyDiagnostics(model));

  useEffect(() => {
    textRef.current = onText;
    progressRef.current = onProgress;
  }, [onText, onProgress]);

  const clearWatchdog = useCallback(() => {
    if (watchdogRef.current !== null) {
      window.clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
  }, []);

  const stopEverything = useCallback(() => {
    clearWatchdog();
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    void ctxRef.current?.close().catch(() => undefined);
    ctxRef.current = null;
    pcmRef.current = [];
    inflightRef.current = 0;
    const worker = workerRef.current;
    workerRef.current = null;
    if (worker) {
      worker.postMessage({ type: "dispose" });
      worker.terminate();
    }
    setBusy(false);
  }, [clearWatchdog]);

  const teardown = stopEverything;

  // Switching engine or leaving the page drops the old model instead of keeping it.
  useEffect(() => () => teardown(), [teardown]);

  const stop = useCallback(async () => {
    teardown();
    setPhase(workerRef.current ? "ready" : "idle");
  }, [teardown]);

  const start = useCallback(async () => {
    setError(null);
    setPhase("loading");
    stopEverything();
    diagRef.current = emptyDiagnostics(model);
    decodeTotalRef.current = 0;

    const cpu: Step = { device: "wasm", dtype };
    const saved = device === "auto" ? readSaved(model) : null;
    planRef.current =
      device === "wasm"
        ? [cpu]
        : saved
          ? [saved]
          : [
              { device: "webgpu", dtype: "fp16" },
              { device: "webgpu", dtype: "fp32" },
              { device: "webgpu", dtype: "q4" },
              cpu,
            ];
    stepRef.current = 0;

    const openMic = (step: Step) => {
      void (async () => {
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
          if (inflightRef.current > 0 || !workerRef.current) return;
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
          inflightRef.current += 1;
          diagRef.current.pending = inflightRef.current;
          diagRef.current.pendingSince = Date.now();
          if (diagRef.current.chunks === 0) {
            // The first decode is the one that can hang on a GPU: watch it.
            clearWatchdog();
            watchdogRef.current = window.setTimeout(() => {
              diagRef.current.watchdog = `first decode on ${step.device} ${step.dtype} killed after ${
                FIRST_DECODE_TIMEOUT_MS / 1000
              }s`;
              diagRef.current.attempts = [...diagRef.current.attempts, `killed: ${step.device} ${step.dtype} (no answer in ${
                FIRST_DECODE_TIMEOUT_MS / 1000
              }s)`];
              nextStep();
            }, FIRST_DECODE_TIMEOUT_MS);
          }
          setBusy(true);
          workerRef.current.postMessage({ type: "transcribe", id: Date.now(), audio: heard }, [heard.buffer]);
        }, TICK_MS);
      })().catch((value) => {
        setError(
          value instanceof DOMException && value.name === "NotAllowedError"
            ? "المايك مرفوض. فعّله للسايت من إعدادات المتصفح واضغط ابدأ تاني."
            : `مش عارف أفتح المايك: ${value instanceof Error ? value.message : String(value)}`,
        );
        diagRef.current.ctxState = `mic error: ${value instanceof Error ? value.name : String(value)}`;
        setPhase("error");
      });
    };

    const startStep = () => {
      const step = planRef.current[stepRef.current];
      if (!step) {
        setError("مفيش تركيبة اشتغلت على الجهاز ده. جرّب wasm من الزرار فوق.");
        setPhase("error");
        return;
      }
      stopEverything();
      diagRef.current.device = `${step.device} ${step.dtype}`;
      let worker: Worker;
      try {
        worker = new Worker(new URL("./asr-worker.ts", import.meta.url), { type: "module" });
      } catch (value) {
        setError(`مش عارف أشغّل الـ worker: ${value instanceof Error ? value.message : String(value)}`);
        setPhase("error");
        return;
      }
      workerRef.current = worker;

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
          loadMs?: number;
          ok?: boolean;
        }>,
      ) => {
        const message = event.data;
        if (message.type === "progress" && message.loaded && message.total) {
          progressRef.current(message.loaded, message.total);
          return;
        }
        if (message.type === "load-start") {
          clearWatchdog();
          watchdogRef.current = window.setTimeout(() => {
            diagRef.current.watchdog = `load on ${step.device} ${step.dtype} killed after ${
              FIRST_DECODE_TIMEOUT_MS / 1000
            }s`;
            diagRef.current.attempts = [...diagRef.current.attempts, `killed: ${step.device} ${step.dtype} (load stuck)`];
            nextStep();
          }, FIRST_DECODE_TIMEOUT_MS);
          return;
        }
        if (message.type === "ready") {
          clearWatchdog();
          diagRef.current.loadMs = message.loadMs ?? null;
          const active = `${message.device ?? step.device} ${message.dtype ?? step.dtype}`;
          diagRef.current.device = active;
          setInfo(`${label} · ${active} · worker`);
          if (message.device === "webgpu") {
            // Wait for the shader warmup before opening the microphone.
            watchdogRef.current = window.setTimeout(() => {
              diagRef.current.watchdog = `shader warmup on ${step.device} ${step.dtype} killed after ${
                FIRST_DECODE_TIMEOUT_MS / 1000
              }s`;
              diagRef.current.attempts = [
                ...diagRef.current.attempts,
                `killed: ${step.device} ${step.dtype} (warmup stuck)`,
              ];
              nextStep();
            }, FIRST_DECODE_TIMEOUT_MS);
            return;
          }
          openMic(step);
          return;
        }
        if (message.type === "warmup") {
          clearWatchdog();
          diagRef.current.warmupMs = message.ms ?? null;
          if (message.ok === false) {
            diagRef.current.attempts = [
              ...diagRef.current.attempts,
              `failed: ${step.device} ${step.dtype} (${(message.message ?? "").slice(0, 60)})`,
            ];
            nextStep();
            return;
          }
          openMic(step);
          return;
        }
        if (message.type === "audio") {
          diagRef.current.sentSamples = message.samples ?? 0;
          diagRef.current.sentPeak = message.peak ?? 0;
          return;
        }
        if (message.type === "text") {
          const first = diagRef.current.chunks === 0;
          if (first) {
            clearWatchdog();
            diagRef.current.watchdog = null;
            saveStep(model, step);
          }
          inflightRef.current = Math.max(0, inflightRef.current - 1);
          diagRef.current.pending = inflightRef.current;
          diagRef.current.pendingSince = inflightRef.current > 0 ? Date.now() : null;
          diagRef.current.chunks += 1;
          diagRef.current.lastRaw = message.text ?? "";
          diagRef.current.lastAt = clock();
          diagRef.current.decodeMs = message.ms ?? null;
          if (typeof message.ms === "number") {
            decodeTotalRef.current += message.ms;
            diagRef.current.avgDecodeMs = Math.round(decodeTotalRef.current / diagRef.current.chunks);
          }
          diagRef.current.lastFailed = message.failed ?? null;
          setBusy(inflightRef.current > 0);
          if (message.text) textRef.current(message.text);
          return;
        }
        if (message.type === "error") {
          diagRef.current.attempts = [
            ...diagRef.current.attempts,
            `failed: ${step.device} ${step.dtype} (${(message.message ?? "").slice(0, 60)})`,
          ];
          nextStep();
        }
      };
      worker.onerror = () => {
        diagRef.current.attempts = [...diagRef.current.attempts, `crashed: ${step.device} ${step.dtype}`];
        nextStep();
      };
      worker.postMessage({ type: "load", model, dtype: step.dtype, whisper, device: step.device });
    };

    const nextStep = () => {
      stepRef.current += 1;
      startStep();
    };

    startStep();
  }, [clearWatchdog, device, dtype, label, model, stopEverything, whisper]);

  return { phase, error, info, busy, start, stop, diagRef };
}
