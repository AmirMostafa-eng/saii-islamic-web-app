/// <reference lib="webworker" />

import { env, pipeline } from "@huggingface/transformers";
import { MODEL_DEVICE, MODEL_DTYPE, MODEL_ID } from "@/lib/tasmee3/model-config";

type WorkerRequest =
  | { type: "load"; sessionId: number }
  | { type: "transcribe"; sessionId: number; id: number; audio: Float32Array; shifted?: Float32Array; purpose?: "selftest" }
  | { type: "dispose"; sessionId: number };

type Runner = (audio: Float32Array) => Promise<unknown>;
let runner: Runner | null = null;

function textOf(value: unknown): string {
  if (Array.isArray(value)) return (value[0] as { text?: string } | undefined)?.text ?? "";
  return (value as { text?: string } | null)?.text ?? "";
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const message = event.data;
  if (message.type === "load") {
    const wasm = env.backends.onnx.wasm as unknown as { numThreads?: number; proxy?: boolean };
    wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, navigator.hardwareConcurrency - 1)) : 1;
    wasm.proxy = false;
    const files = new Map<string, { loaded: number; total: number }>();
    try {
      runner = await pipeline("automatic-speech-recognition", MODEL_ID, {
        dtype: MODEL_DTYPE,
        device: MODEL_DEVICE,
        progress_callback: (progress: { status?: string; file?: string; loaded?: number; total?: number }) => {
          if (progress.status === "progress" && progress.file && progress.loaded !== undefined && progress.total !== undefined) {
            files.set(progress.file, { loaded: progress.loaded, total: progress.total });
            const loaded = [...files.values()].reduce((sum, file) => sum + file.loaded, 0);
            const total = [...files.values()].reduce((sum, file) => sum + file.total, 0);
            self.postMessage({ type: "progress", sessionId: message.sessionId, loaded, total });
          }
        },
      }) as unknown as Runner;
      self.postMessage({ type: "ready", sessionId: message.sessionId, backend: MODEL_DEVICE, dtype: MODEL_DTYPE });
    } catch (error) {
      const technicalMessage = error instanceof Error ? error.message : String(error);
      console.error("Tasmee3 model load failed:", technicalMessage);
      self.postMessage({ type: "load-error", sessionId: message.sessionId, message: technicalMessage });
    }
  }
  if (message.type === "transcribe" && runner) {
    const started = Date.now();
    try {
      const [first, shifted] = await Promise.all([
        runner(message.audio),
        message.shifted ? runner(message.shifted) : Promise.resolve(null),
      ]);
      self.postMessage({
        type: "hypothesis",
        sessionId: message.sessionId,
        id: message.id,
        text: textOf(first),
        redecoded: textOf(shifted),
        inferenceMs: Date.now() - started,
        purpose: message.purpose,
      });
    } catch (error) {
      const technicalMessage = error instanceof Error ? error.message : String(error);
      console.error("Tasmee3 inference failed:", technicalMessage);
      self.postMessage({ type: "hypothesis", sessionId: message.sessionId, id: message.id, text: "", redecoded: "", inferenceMs: Date.now() - started, failed: true, message: technicalMessage, purpose: message.purpose });
    }
  }
  if (message.type === "dispose") {
    runner = null;
  }
};
