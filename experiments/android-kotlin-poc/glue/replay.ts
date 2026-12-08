/**
 * Drives the reveal policy (reveal.ts) over recorded engine event streams and writes its action log, so the Kotlin
 * port can be compared action for action. The driver rules are part of the contract: the clock is the event's timeMs,
 * the 300 ms tick runs before an event when it is due, and the log is flushed to the end of the stream.
 *
 *   npx tsx glue/replay.ts <ref-v2.json> <events.json> <out.json> [scenario]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { RevealPolicy, passageFrom, type Action, type Word } from "./reveal.js";

const [refPath, evPath, outPath, scenario] = process.argv.slice(2);

type Ev =
  | { type: "position"; timeMs: number; state: string; observed: Array<{ word: Word; confidence: number }> }
  | { type: "checker"; timeMs: number; state: string; errorClass: string; location: Word };

const ref = JSON.parse(readFileSync(refPath, "utf8"));
const ayahs = (ref.ayahs as Array<{ s: number; a: number; w: string[] }>).filter((a) => a.s === 36 && a.a >= 1 && a.a <= 5);
const list: Word[] = passageFrom(ayahs, 36, 1, 5);

function synthetic(name: string): Ev[] {
  const pos = (timeMs: number, ayah: number, word: number): Ev => ({
    type: "position", timeMs, state: "locked", observed: [{ word: { ayah, word }, confidence: 1 }],
  });
  switch (name) {
    case "back-inside-ayah":
      return [pos(1000, 3, 1), pos(2000, 3, 2), pos(3000, 3, 1)];
    case "back-earlier-ayah":
      return [pos(1000, 3, 1), pos(2000, 3, 2), pos(3000, 2, 1)];
    case "double-back":
      return [pos(1000, 3, 1), pos(2000, 3, 2), pos(3000, 3, 1), pos(3300, 3, 1)];
    case "last-word":
      return [pos(1000, 5, 2), pos(2000, 5, 3), pos(4000, 5, 3)];
    default:
      throw new Error(`unknown scenario ${name}`);
  }
}

const events: Ev[] = scenario ? synthetic(scenario) : JSON.parse(readFileSync(evPath, "utf8")).events;

const actions: Action[] = [];
let clock = 0;
const pol = new RevealPolicy(list, () => clock, (a) => actions.push(a), (due) => {
  actions.push({ at: clock, kind: "resync", word: due ? `${due.ayah}:${due.word}` : undefined, said: pol.said ? `${pol.said.ayah}:${pol.said.word}` : null });
});
let nextTick = 0;
const tick = (until: number) => {
  while (nextTick + 300 <= until) {
    nextTick += 300;
    pol.tick();
  }
};
for (const ev of events) {
  clock = ev.timeMs;
  if (ev.type !== "position" && ev.type !== "checker") continue;
  tick(clock);
  if (ev.type === "position") {
    const top = ev.observed[0];
    pol.onPosition(ev.state, top ? { ayah: top.word.ayah, word: top.word.word } : null, top ? top.confidence : 0);
  } else {
    pol.onChecker({ ayah: ev.location.ayah, word: ev.location.word }, ev.state, ev.errorClass);
  }
}
clock = (events.at(-1)?.timeMs ?? 0) + 10000;
tick(clock);
writeFileSync(outPath, JSON.stringify({ scenario: scenario ?? null, actions }, null, 0));
console.log(`${scenario ?? "stream"}: ${actions.length} actions -> ${outPath}`);
