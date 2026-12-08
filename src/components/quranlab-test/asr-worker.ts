/// <reference lib="webworker" />

import { env, pipeline } from "@huggingface/transformers";

type Load = { type: "load"; model: string; dtype: "q4" | "q8"; whisper: boolean };
type Transcribe = { type: "transcribe"; id: number; audio: Float32Array };
type Message = Load | Transcribe | { type: "dispose" };

type Runner = (audio: Float32Array, options?: Record<string, unknown>) => Promise<unknown>;

let runner: Runner | null = null;
let whisper = false;

function textOf(value: unknown) {
  if (Array.isArray(value)) return (value[0] as { text?: string } | undefined)?.text ?? "";
  return (value as { text?: string } | null)?.text ?? "";
}

/** How loud the chunk that arrived actually is: zero means silence reached the worker. */
function peakOf(audio: Float32Array) {
  let peak = 0;
  for (let index = 0; index < audio.length; index += 1) {
    const value = Math.abs(audio[index]);
    if (value > peak) peak = value;
  }
  return peak;
}

self.onmessage = async (event: MessageEvent<Message>) => {
  const message = event.data;
  if (message.type === "load") {
    try {
      // One thread: a phone that cannot spawn shared threads stalls instead of running,
      // and a single thread keeps the tab usable while a chunk is decoded.
      const wasm = env.backends.onnx.wasm as unknown as { numThreads?: number; proxy?: boolean };
      wasm.numThreads = 1;
      wasm.proxy = false;
      const loaded = await pipeline("automatic-speech-recognition", message.model, {
        dtype: message.dtype,
        device: "wasm",
        progress_callback: (progress: { status?: string; loaded?: number; total?: number }) => {
          if (progress.status === "progress" && progress.loaded && progress.total) {
            self.postMessage({ type: "progress", loaded: progress.loaded, total: progress.total });
          }
        },
      });
      runner = loaded as unknown as Runner;
      whisper = message.whisper;
      self.postMessage({ type: "ready" });
    } catch (error) {
      self.postMessage({ type: "error", message: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (message.type === "transcribe") {
    // Report the audio before decoding, so a decode that never finishes is still
    // distinguishable from audio that never arrived.
    self.postMessage({ type: "audio", id: message.id, samples: message.audio.length, peak: peakOf(message.audio) });
    if (!runner) {
      self.postMessage({ type: "text", id: message.id, text: "", ms: 0, failed: "no runner" });
      return;
    }
    const started = Date.now();
    try {
      const out = await runner(message.audio, whisper ? { language: "ar", task: "transcribe" } : undefined);
      self.postMessage({ type: "text", id: message.id, text: textOf(out), ms: Date.now() - started });
    } catch (error) {
      self.postMessage({
        type: "text",
        id: message.id,
        text: "",
        ms: Date.now() - started,
        failed: error instanceof Error ? error.message : String(error),
      });
    }
    return;
  }
  if (message.type === "dispose") {
    runner = null;
    self.close();
  }
};
