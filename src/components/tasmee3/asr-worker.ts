/// <reference lib="webworker" />

import { env, pipeline } from "@huggingface/transformers";

type WorkerRequest =
  | { type: "load"; sessionId: number; model: string; dtype: "fp32" | "fp16" | "q8"; backend: "webgpu" | "wasm" }
  | { type: "transcribe"; sessionId: number; id: number; audio: Float32Array; shifted?: Float32Array }
  | { type: "dispose"; sessionId: number };

type Runner = (audio: Float32Array, options: Record<string, unknown>) => Promise<unknown>;
let runner: Runner | null = null;

function textOf(value: unknown): string {
  if (Array.isArray(value)) return (value[0] as { text?: string } | undefined)?.text ?? "";
  return (value as { text?: string } | null)?.text ?? "";
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const message = event.data;
  if (message.type === "load") {
    const wasm = env.backends.onnx.wasm as unknown as { numThreads?: number; proxy?: boolean };
    wasm.numThreads = 1;
    wasm.proxy = false;
    try {
      runner = await pipeline("automatic-speech-recognition", message.model, {
        dtype: message.dtype,
        device: message.backend,
        progress_callback: (progress: { status?: string; loaded?: number; total?: number }) => {
          if (progress.status === "progress" && progress.loaded && progress.total) {
            self.postMessage({ type: "progress", sessionId: message.sessionId, loaded: progress.loaded, total: progress.total });
          }
        },
      }) as unknown as Runner;
      const warm = new Float32Array(16000);
      await runner(warm, { language: "ar", task: "transcribe" });
      self.postMessage({ type: "ready", sessionId: message.sessionId, backend: message.backend, dtype: message.dtype });
    } catch (error) {
      self.postMessage({ type: "load-error", sessionId: message.sessionId, message: error instanceof Error ? error.message : "تعذر تجهيز المستمع" });
    }
  }
  if (message.type === "transcribe" && runner) {
    const started = Date.now();
    try {
      const [first, shifted] = await Promise.all([
        runner(message.audio, { language: "ar", task: "transcribe" }),
        message.shifted ? runner(message.shifted, { language: "ar", task: "transcribe" }) : Promise.resolve(null),
      ]);
      self.postMessage({
        type: "hypothesis",
        sessionId: message.sessionId,
        id: message.id,
        text: textOf(first),
        redecoded: textOf(shifted),
        inferenceMs: Date.now() - started,
      });
    } catch (error) {
      self.postMessage({ type: "hypothesis", sessionId: message.sessionId, id: message.id, text: "", redecoded: "", inferenceMs: Date.now() - started, failed: true, message: error instanceof Error ? error.message : "" });
    }
  }
  if (message.type === "dispose") {
    runner = null;
  }
};
