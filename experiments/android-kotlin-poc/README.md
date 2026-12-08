# Tilawa pipeline in Kotlin: proof of concept

Question: does a Kotlin port of the Tilawa lite model pipeline (yazinsai/tilawa, MIT, `packages/sdk`) give the same result as the JavaScript SDK on the same audio?

- `kotlin/Port.kt`: exact port of `wav.ts`, `audio.ts` (Resampler), `fbank.ts` (Fbank incl. FFT and mel bank), `listener.ts` (streaming window loop, state carry, top-k, CTC run decode, evidence chunking). ONNX Runtime Java API (`ai.onnxruntime`), the same API as the `onnxruntime-android` AAR. Uses `StrictMath` (fdlibm) where JS uses `Math.sin/cos/log/exp/pow`.
- `js/poc-ref.ts`: reference run with the SDK (Node, onnxruntime-node 1.30.0). Copy into `tilawa/packages/sdk/src/bench/`. Dumps resampled PCM, every fbank frame, every window's log_probs, evidence chunks, and engine events (free and declared 36:1-5).
- `js/poc-replay.ts`: feeds Kotlin evidence into the unchanged JS tracker/checker (`Session.pushEvidence`).
- `compare.py`, `run_variants.sh`: comparison helpers.

`core/`: the tracker and checker (`packages/core`, about 5 000 lines) ported to Kotlin and proven against the JS SDK: `core/WIP.md` has the parity table, the build/run commands and what is not ported. Word positions and error classes in the comparison below come from the JS tracker/checker fed with Kotlin's evidence; the `core/` run compares Kotlin's own tracker/checker against the same reference.

Model: https://tilawa.dev/v1/models/spliced-clean-lite/1-int8/ (model.onnx sha256 4974de78...0f1b, 24 650 054 bytes, verified). Not committed.

Build/run (JVM, Kotlin 2.0.21, JDK 11):
```
kotlinc kotlin/Port.kt -cp onnxruntime-1.30.0.jar -d port.jar
java -cp port.jar:onnxruntime-1.30.0.jar:kotlin-stdlib.jar tilawa.poc.PortKt <model dir> <file.wav> <out dir>
```

## Results (file: web/frontend/e2e/fixtures/multi_036_001_005.wav in yazinsai/tilawa, 28.6 s, 44.1 kHz, Surah Ya-Sin 1-5; plus three edited copies)

| Step | Kotlin vs JS |
|---|---|
| Resample 44.1 to 16 kHz (457 607 samples) | bit-identical |
| Fbank (2 858 frames x 80) | bit-identical |
| Model log_probs, same ORT version (1.30.0 both) | bit-identical (30 960 values) |
| Model log_probs, ORT 1.20.0 in Kotlin vs 1.30.0 in JS | max abs diff 0.27 to 0.36 in log-prob (int8 kernels differ between ORT versions) |
| Decoded phonemes (token, start, end, conf, top-5 posteriors) | identical with ORT 1.30.0; with ORT 1.20.0 same tokens and start frames, only confidence digits differ |
| Position events and mistakes (JS tracker/checker on Kotlin evidence vs JS on audio) | byte-identical with ORT 1.30.0 on all four files, free and declared mode |
| Position events and mistakes (Kotlin tracker/checker vs JS tracker/checker, same evidence) | byte-identical on all four files, free and declared mode (`core/WIP.md`) |

Edited files (spliced with ffmpeg from the same recording; the originals are not erroneous): `omit` (1.5 s cut at 10 s), `added` (1.4 s from 5 s repeated at 14 s), `swapped` (16 to 17.5 s replaced by 3 to 4.5 s).

Runtime (JVM on a desktop Linux CPU, 1 thread, int8 model, warm): about 2.6 to 3.2 s for 28.6 s audio (RTF about 0.09 to 0.11), of which the model is about 0.9 to 1.1 s. Session load 0.3 to 0.4 s. This is not a phone number.
