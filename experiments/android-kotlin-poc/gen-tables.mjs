// Generates core/assets/tables.json from the TS sources: the base64 tables mushaf-marks.ts embeds (waqf marks,
// proclitic onsets) plus LISTENER_CHANNEL from listener-channel.ts. Run from the root of yazinsai/tilawa:
//   node gen-tables.mjs experiments/android-kotlin-poc/core/assets/tables.json
// (No @tilawa/core import, so it does not need the workspace built. Bit i is ref-v2 word i, low bit first.)
import { readFileSync, writeFileSync } from "node:fs";

const marks = readFileSync("packages/core/src/mushaf-marks.ts", "utf8");
const grab = (name) => {
  const m = marks.match(new RegExp("const " + name + " = \"([A-Za-z0-9+/=]+)\";"));
  if (!m) throw new Error("no " + name + " in mushaf-marks.ts");
  return m[1];
};
const waqf = grab("WAQF");
const proclitic = grab("PROCLITIC");
const lcSrc = readFileSync("packages/core/src/listener-channel.ts", "utf8");
const listenerChannel = JSON.parse(lcSrc.slice(lcSrc.indexOf("= {") + 2, lcSrc.lastIndexOf("};") + 1));
const out = process.argv[2];
writeFileSync(out, JSON.stringify({ waqf, proclitic, listenerChannel }));
const j = JSON.parse(readFileSync(out, "utf8"));
console.log("waqf b64", waqf.length, "proclitic b64", proclitic.length,
  "phones", j.listenerChannel.phones.length, "sub rows", j.listenerChannel.sub.length,
  "nWritten", j.listenerChannel.nWritten, "cut", j.listenerChannel.cut, "->", out);
