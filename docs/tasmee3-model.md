# Tasmee3 model preparation

## Default

- Model: `tarteel-ai/whisper-base-ar-quran`
- License: Apache-2.0
- Runtime: Transformers.js pinned to 4.3.2
- ONNX Runtime Web pinned to 1.30.0
- Runtime task: Arabic transcription with `task=transcribe`, greedy decoding, and no expected-text prompt.

## Optimum conversion steps

1. Install Optimum: `pip install "optimum[onnxruntime]" transformers`.
2. Download the official model into an owned Hugging Face repository.
3. Export WebGPU variants:
   `optimum-cli export onnx --model tarteel-ai/whisper-base-ar-quran --task automatic-speech-recognition model-fp32`
4. Apply quantization for int8 WASM where supported.
5. Upload only ONNX files and required tokenizer/config files to the owner-controlled repository.
6. Pin the repository and revision in `asr-worker.ts`.
7. Add the repository base to Cache API handling.

Do not commit model weights or ONNX files to the project repository.
