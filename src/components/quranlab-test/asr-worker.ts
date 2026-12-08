/// <reference lib="webworker" />

import { env, pipeline } from "@huggingface/transformers";

type Load = { type: "load"; model: string; dtype: string; whisper: boolean; device: "webgpu" | "wasm" };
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
    // One thread for the CPU path: a phone that cannot spawn shared threads stalls
    // instead of running, and one thread keeps the tab usable while a chunk decodes.
    const wasm = env.backends.onnx.wasm as unknown as { numThreads?: number; proxy?: boolean };
    wasm.numThreads = 1;
    wasm.proxy = false;

    self.postMessage({ type: "load-start", device: message.device, dtype: message.dtype, at: Date.now() });
    const started = Date.now();
    try {
      runner = (await pipeline("automatic-speech-recognition", message.model, {
        dtype: message.dtype as "q8",
        device: message.device,
        progress_callback: (progress: { status?: string; loaded?: number; total?: number }) => {
          if (progress.status === "progress" && progress.loaded && progress.total) {
            self.postMessage({ type: "progress", loaded: progress.loaded, total: progress.total });
          }
        },
      })) as unknown as Runner;
    } catch (error) {
      self.postMessage({
        type: "error",
        phase: "load",
        message: error instanceof Error ? error.message : String(error),
      });
      return;
    }
    whisper = message.whisper;
    self.postMessage({ type: "ready", device: message.device, dtype: message.dtype, loadMs: Date.now() - started });

    // The GPU builds its shaders on the first inference, so time one now, before the
    // microphone opens: that number is the compile cost, not a hang in the decoder.
    if (message.device === "webgpu") {
      self.postMessage({ type: "warmup-start", at: Date.now() });
      const warm = Date.now();
      try {
        await runner(new Float32Array(16000), whisper ? { language: "ar", task: "transcribe" } : undefined);
        self.postMessage({ type: "warmup", ms: Date.now() - warm, ok: true });
      } catch (error) {
        self.postMessage({
          type: "warmup",
          ms: Date.now() - warm,
          ok: false,
          message: error instanceof Error ? error.message : String(error),
        });
      }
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
