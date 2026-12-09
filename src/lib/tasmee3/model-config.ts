export const MODEL_ID =
  process.env.NEXT_PUBLIC_TASMEE3_MODEL_ID?.trim() || "Mustanad/whisper-base-ar-quran-onnx";

export const MODEL_DTYPE = "q8" as const;
export const MODEL_DEVICE = "wasm" as const;
