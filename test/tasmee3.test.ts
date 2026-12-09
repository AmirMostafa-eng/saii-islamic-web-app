import { describe, expect, it } from "vitest";
import { normalizeTasmee3, normalizedWords } from "../src/lib/tasmee3/normalize";
import { normalizedSimilarity } from "../src/lib/tasmee3/similarity";
import { createEngineState, evaluateHypothesis } from "../src/lib/tasmee3/engine";
import { createTasmee3State, tasmee3Reducer } from "../src/lib/tasmee3/reducer";
import type { Tasmee3Word } from "../src/lib/tasmee3/words";

const words: Tasmee3Word[] = [
  { surah: 1, ayah: 1, wordIndex: 0, text: "بسم", verseKey: "1:1" },
  { surah: 1, ayah: 1, wordIndex: 1, text: "الله", verseKey: "1:1" },
  { surah: 1, ayah: 1, wordIndex: 2, text: "الرحمن", verseKey: "1:1" },
  { surah: 1, ayah: 1, wordIndex: 3, text: "الرحيم", verseKey: "1:1" },
];

describe("tasmee3 normalization", () => {
  it("removes marks and unifies Quran letters", () => {
    expect(normalizeTasmee3("أَإِلَىٰ ة")).toBe("الي ه");
  });
  it("splits normalized words", () => {
    expect(normalizedWords("بِسْمِ الله")).toEqual(["بسم", "الله"]);
  });
  it("scores similarity", () => {
    expect(normalizedSimilarity("الله", "الله")).toBe(1);
    expect(normalizedSimilarity("الرحمن", "الرحيم")).toBeGreaterThan(0.5);
  });
});

describe("tasmee3 engine and reducer", () => {
  it("reveals in-order matches", () => {
    expect(evaluateHypothesis(createEngineState(), words, "بسم الله")).toEqual({ type: "match", revealed: words.slice(0, 2), pointer: 2 });
  });
  it("does not stop on harakat-only difference", () => {
    expect(evaluateHypothesis(createEngineState(), words, "بِسْمِ")).toEqual({ type: "match", revealed: [words[0]], pointer: 1 });
  });
  it("does not stop on uncertainty or silence", () => {
    expect(evaluateHypothesis(createEngineState(), words, "")).toEqual({ type: "uncertain" });
    expect(evaluateHypothesis(createEngineState(), words, "مممم")).toEqual({ type: "uncertain" });
  });
  it("requires two confirmed mismatch hypotheses", () => {
    let state = createEngineState();
    const first = evaluateHypothesis(state, words, "حصان", "حصان");
    expect(first.type).toBe("candidate");
    if (first.type !== "candidate") return;
    state = { ...state, mismatchHistory: [first.signature] };
    expect(evaluateHypothesis(state, words, "حصان", "حصان").type).toBe("mismatch");
  });
  it("ignores stale session results", () => {
    const state = { ...createTasmee3State(7), phase: "stopped" as const, stopReason: "manual" as const };
    expect(tasmee3Reducer(state, { type: "HYPOTHESIS", sessionId: 6, hypothesis: "بسم" }, words)).toBe(state);
  });
  it("reset clears all previous take state", () => {
    const state = { ...createTasmee3State(2), phase: "stopped" as const, stopReason: "mistake" as const, revealed: [0, 1], redWord: 2 };
    expect(tasmee3Reducer(state, { type: "RESET", sessionId: 3 }, words)).toEqual(createTasmee3State(3));
  });
});
