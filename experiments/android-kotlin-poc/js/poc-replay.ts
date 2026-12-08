/** Android-port proof: feed a native port's evidence chunks to the JS tracker/checker. `tsx poc-replay.ts <model dir> <evidence.json> <out prefix>` */
import { readFileSync, writeFileSync } from "node:fs";
import { loadReferenceIndex } from "@tilawa/core";
import type { PhraseAsset } from "@tilawa/core";
import { loadNodeModel } from "../node.js";
import { createEngine } from "../session.js";
const [modelDir, evPath, prefix] = process.argv.slice(2);
const asset = (p: string) => JSON.parse(readFileSync(new URL(`../../../core/assets/${p}`, import.meta.url), "utf8"));
const reference = loadReferenceIndex(asset("ref-v2.json"));
const model = await loadNodeModel(modelDir);
const ev = JSON.parse(readFileSync(evPath, "utf8"));
for (const name of ["free", "mem_36_1_5"]) {
  const engine = createEngine({ reference, phrases: asset("phrases-v1.json") as PhraseAsset, model, recordEvidence: true });
  const s = name === "free" ? engine.startFreeRecitation() : engine.startMemorization({ surah: 36, fromAyah: 1, toAyah: 5 });
  const events: unknown[] = []; s.subscribe((e) => events.push(e));
  for (const c of ev.chunks) s.pushEvidence({ inventory: ev.inventory, frameMs: ev.frameMs, phonemes: c.phonemes, posteriors: c.posteriors });
  s.endEvidence();
  writeFileSync(`${prefix}_session_${name}.json`, JSON.stringify({ events, mistakes: s.mistakes() }));
  console.log(name, events.length, s.mistakes().length);
}
