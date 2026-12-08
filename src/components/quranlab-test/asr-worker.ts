/// <reference lib="webworker" />

import { env, pipeline } from "@huggingface/transformers";

type Load = { type: "load"; model: string; dtype: "q4" | "q8"; whisper: boolean; device: "auto" | "wasm" };
type Transcribe = { type: "transcribe"; id: number; audio: Float32Array };
type Message = Load | Transcribe | { type: "dispose" };

type Runner = (audio: Float32Array, options?: Record<string, unknown>) => Promise<unknown>;
type Adapter = { features: { has(name: string): boolean } };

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

/** The GPU when the browser has one, otherwise the CPU. Never throws. */
async function probeGpu(): Promise<{ adapter: Adapter | null; note?: string }> {
  const gpu = (self as unknown as { navigator?: { gpu?: { requestAdapter(): Promise<Adapter | null> } } }).navigator?.gpu;
  if (!gpu) return { adapter: null, note: "no navigator.gpu" };
  try {
    const adapter = await gpu.requestAdapter();
    return adapter ? { adapter } : { adapter: null, note: "no adapter" };
  } catch (error) {
    return { adapter: null, note: `adapter failed: ${error instanceof Error ? error.message : String(error)}` };
  }
}

self.onmessage = async (event: MessageEvent<Message>) => {
  const message = event.data;
  if (message.type === "load") {
    // One thread for the CPU path: a phone that cannot spawn shared threads stalls
    // instead of running, and one thread keeps the tab usable while a chunk decodes.
    const wasm = env.backends.onnx.wasm as unknown as { numThreads?: number; proxy?: boolean };
    wasm.numThreads = 1;
    wasm.proxy = false;

    let device: "webgpu" | "wasm" = "wasm";
    let dtype: string = message.dtype;
    let note: string | undefined;

    if (message.device !== "wasm") {
      const probe = await probeGpu();
      note = probe.note;
      if (probe.adapter) {
        device = "webgpu";
        // fp16 halves the work per weight when the adapter can do it.
        dtype = probe.adapter.features.has("shader-f16") ? "fp16" : "fp32";
      }
    }

    const build = (target: "webgpu" | "wasm", type: string) =>
      pipeline("automatic-speech-recognition", message.model, {
        dtype: type as "q8",
        device: target,
        progress_callback: (progress: { status?: string; loaded?: number; total?: number }) => {
          if (progress.status === "progress" && progress.loaded && progress.total) {
            self.postMessage({ type: "progress", loaded: progress.loaded, total: progress.total });
          }
        },
      });

    try {
      runner = (await build(device, dtype)) as unknown as Runner;
    } catch (error) {
      if (device !== "webgpu") {
        self.postMessage({ type: "error", message: error instanceof Error ? error.message : String(error) });
        return;
      }
      // A GPU that will not build the model is not an error: fall back to the CPU.
      note = `webgpu failed: ${error instanceof Error ? error.message : String(error)}`.slice(0, 120);
      device = "wasm";
      dtype = message.dtype;
      try {
        runner = (await build("wasm", dtype)) as unknown as Runner;
      } catch (fallbackError) {
        self.postMessage({
          type: "error",
          message: fallbackError instanceof Error ? fallbackError.message : String(fallbackError),
        });
        return;
      }
    }

    whisper = message.whisper;
    self.postMessage({ type: "ready", device, dtype, note });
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
