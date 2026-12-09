# Tasmee3 model preparation

## Default

- Default model: `Mustanad/whisper-base-ar-quran-onnx`
- Override with `NEXT_PUBLIC_TASMEE3_MODEL_ID`.
- License: Apache-2.0
- Runtime: Transformers.js pinned to 4.3.2
- ONNX Runtime Web pinned to 1.30.0
- Runtime: `automatic-speech-recognition` with q8 and WASM. Do not pass `language` or `task` options to this mono-lingual community export.
- WebGPU must not be used with this q8 export. Only consider WebGPU for an fp16 export after a self-test.

Run `npm run check:model` to verify that the selected repository has the tokenizer, Whisper config, feature extractor config, and both quantized ONNX graphs. Builds run this check before Next.js.
When available, `public/audio/selftest.wav` is transcribed after load. In debug mode only, if that file is absent, Tasmee3 uses the first WAV in `test/takes`; if neither exists, the debug panel reports that no self-test clip is available.

## Optimum conversion steps

1. Install Optimum: `pip install "optimum[onnxruntime]" transformers`.
2. Download the official model into an owned Hugging Face repository.
3. Export a Transformers.js-compatible Whisper ONNX model and tokenizer/config files, then validate the exact required filenames with `npm run check:model`.
4. Apply quantization for int8 WASM where supported. Export separate fp16 files if WebGPU is to be evaluated.
5. Upload only ONNX files and required tokenizer/config files to the owner-controlled repository.
6. Set `NEXT_PUBLIC_TASMEE3_MODEL_ID` to the owned repository. `src/lib/tasmee3/model-config.ts` contains the single default and runtime config.
7. Add the repository base to Cache API handling.

Do not commit model weights or ONNX files to the project repository.
