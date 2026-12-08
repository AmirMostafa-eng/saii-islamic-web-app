import { readFileSync, writeFileSync } from "node:fs";
import { waqfMarked, procliticOnset, LISTENER_CHANNEL } from "@tilawa/core";
const ref = JSON.parse(readFileSync("../core/assets/ref-v2.json", "utf8"));
let n = 0; for (const a of ref.ayahs) n += a.w.length;
const bits = (f: (i: number) => boolean) => {
  const out = new Array(Math.ceil(n / 8)).fill(0);
  for (let i = 0; i < n; i++) if (f(i)) out[i >> 3] |= 1 << (i & 7);
  return Buffer.from(out).toString("base64");
};
writeFileSync(process.argv[2], JSON.stringify({ waqf: bits(waqfMarked), proclitic: bits(procliticOnset), listenerChannel: LISTENER_CHANNEL }));
console.log("words", n, "bytes", readFileSync(process.argv[2]).length);
