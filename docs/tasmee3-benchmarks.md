# Tasmee3 benchmarks

No model files or benchmark host are available in this checkout, so benchmark values are not fabricated.

## Required matrix

- Community and official variants
- WebGPU fp16/fp32
- WASM int8
- 2 s, 4 s, and 8 s windows
- Load time, median/p95 inference, end-of-word reveal latency, stop latency

## Acceptance targets

- Desktop WebGPU reveal: ≤ 800 ms
- Mid-range phone reveal: ≤ 1500 ms
- Correct real takes: zero false stops

## Status

Pending owner-provided model exports and real recordings. The worker and harness are prepared for measured runs.
