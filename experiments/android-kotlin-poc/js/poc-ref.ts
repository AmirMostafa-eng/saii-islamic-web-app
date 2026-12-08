/**
 * Android-port proof: JS reference run. `tsx src/bench/poc-ref.ts <model dir> <wav> <out dir>`
 * Dumps resampled audio length, every fbank frame, every model window's log_probs, the listener's evidence chunks,
 * and the engine's events for one file, so a native port can be compared step by step.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { loadReferenceIndex } from "@tilawa/core";
import type { PhraseAsset, PhonemeEvidence } from "@tilawa/core";
import { loadNodeModel } from "../node.js";
import { createListener } from "../listener.js";
import { createEngine } from "../session.js";
import { decodeWav } from "../wav.js";
import { Resampler } from "../audio.js";
import { Fbank } from "../fbank.js";

const [modelDir, wavPath, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const asset = (p: string) => JSON.parse(readFileSync(new URL(`../../../core/assets/${p}`, import.meta.url), "utf8"));
const phrases = asset("phrases-v1.json") as PhraseAsset;
const reference = loadReferenceIndex(asset("ref-v2.json"));
const wav = decodeWav(new Uint8Array(readFileSync(wavPath)));
const PUSH = Math.round(0.02 * wav.sampleRate);

// 1. resample + fbank, standalone (same classes the listener uses), 20 ms pushes
{
  const rs = new Resampler(wav.sampleRate, 16000);
  const fb = new Fbank();
  const pcm: Float32Array[] = [];
  const frames: Float32Array[] = [];
  const take = (x: Float32Array) => { pcm.push(Float32Array.from(x)); frames.push(...fb.push(x)); };
  for (let a = 0; a < wav.samples.length; a += PUSH) take(rs.push(wav.samples.subarray(a, a + PUSH)));
  take(rs.flush());
  const n = pcm.reduce((s, p) => s + p.length, 0);
  const flat = new Float32Array(frames.length * 80);
  frames.forEach((f, i) => flat.set(f, i * 80));
  const pcmFlat = new Float32Array(n); let o = 0; for (const p of pcm) { pcmFlat.set(p, o); o += p.length; }
  writeFileSync(`${outDir}/js_pcm16k.f32`, Buffer.from(pcmFlat.buffer));
  writeFileSync(`${outDir}/js_fbank.f32`, Buffer.from(flat.buffer));
  console.log("input", wav.samples.length, "@", wav.sampleRate, "-> 16k samples", n, "fbank frames", frames.length);
}

// 2. listener with log_probs capture
const model = await loadNodeModel(modelDir);
const lps: Float32Array[] = [];
const run0 = model.backend.run.bind(model.backend);
model.backend.run = async (f) => { const out = await run0(f); lps.push(Float32Array.from(out.log_probs.data as Float32Array)); return out; };
const listener = createListener(model, { posteriors: true });
const chunks: PhonemeEvidence[] = [];
let t0 = performance.now();
for (let a = 0; a < wav.samples.length; a += PUSH) { const e = await listener.push(wav.samples.subarray(a, a + PUSH), wav.sampleRate); if (e) chunks.push(e); }
const last = await listener.end(); if (last) chunks.push(last);
const listenerMs = performance.now() - t0;
const lpFlat = new Float32Array(lps.reduce((s, x) => s + x.length, 0)); { let o = 0; for (const x of lps) { lpFlat.set(x, o); o += x.length; } }
writeFileSync(`${outDir}/js_logprobs.f32`, Buffer.from(lpFlat.buffer));
const ser = (e: PhonemeEvidence) => ({ phonemes: e.phonemes, posteriors: e.posteriors && { k: e.posteriors.k, startFrame: e.posteriors.startFrame, nFrames: e.posteriors.nFrames, ids: Array.from(e.posteriors.ids), probs: Array.from(e.posteriors.probs) } });
writeFileSync(`${outDir}/js_evidence.json`, JSON.stringify({ inventory: model.manifest.inventory, frameMs: model.manifest.frameMs, windows: lps.length, chunks: chunks.map(ser) }));
console.log("listener ms", listenerMs.toFixed(0), "windows", lps.length, "chunks", chunks.length);

// 3. engine from audio (the SDK reference), free and declared passage
for (const [name, mk] of [["free", (e: ReturnType<typeof createEngine>) => e.startFreeRecitation()], ["mem_36_1_5", (e: ReturnType<typeof createEngine>) => e.startMemorization({ surah: 36, fromAyah: 1, toAyah: 5 })]] as const) {
  const engine = createEngine({ reference, phrases, model, recordEvidence: true });
  const s = mk(engine);
  const events: unknown[] = [];
  s.subscribe((e) => events.push(e));
  const t = performance.now();
  for (let a = 0; a < wav.samples.length; a += PUSH) await s.pushAudio(wav.samples.subarray(a, a + PUSH), wav.sampleRate);
  await s.end();
  const ms = performance.now() - t;
  writeFileSync(`${outDir}/js_session_${name}.json`, JSON.stringify({ events, mistakes: s.mistakes(), ms }));
  console.log(name, "events", events.length, "mistakes", s.mistakes().length, "ms", ms.toFixed(0));
}
