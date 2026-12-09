import { TASME3_THRESHOLDS } from "./constants";
import { normalizedWords, normalizeTasmee3 } from "./normalize";
import { normalizedSimilarity } from "./similarity";
import type { Tasmee3Word } from "./words";

export type EngineVerdict =
  | { type: "match"; revealed: Tasmee3Word[]; pointer: number }
  | { type: "mismatch"; ayah: number; word: Tasmee3Word; signature: string }
  | { type: "candidate"; signature: string }
  | { type: "uncertain" }
  | { type: "finished" };

export type EngineState = {
  pointer: number;
  revealed: number[];
  mismatchHistory: string[];
  backFollowHistory: number[];
};

export function createEngineState(pointer = 0): EngineState {
  return { pointer, revealed: [], mismatchHistory: [], backFollowHistory: [] };
}

function isMatch(heard: string, expected: string) {
  const normalizedExpected = normalizeTasmee3(expected);
  if (normalizedExpected.length <= TASME3_THRESHOLDS.shortWordMaxLetters) {
    return normalizeTasmee3(heard) === normalizedExpected;
  }
  return normalizedSimilarity(normalizeTasmee3(heard), normalizedExpected) >= TASME3_THRESHOLDS.matchSimilarity;
}

export function evaluateHypothesis(
  state: EngineState,
  expectedWords: Tasmee3Word[],
  hypothesis: string,
  redecoded: string = "",
): EngineVerdict {
  if (state.pointer >= expectedWords.length) return { type: "finished" };
  const heard = normalizedWords(hypothesis);
  if (!heard.length) return { type: "uncertain" };

  const matches: Tasmee3Word[] = [];
  let cursor = state.pointer;
  for (let heardIndex = 0; heardIndex < heard.length && cursor < expectedWords.length; heardIndex += 1) {
    if (!isMatch(heard[heardIndex], expectedWords[cursor].text)) break;
    matches.push(expectedWords[cursor]);
    cursor += 1;
  }
  if (matches.length) return { type: "match", revealed: matches, pointer: cursor };

  const expected = expectedWords[state.pointer];
  const heardAtPointer = heard[0] ?? "";
  const expectedSimilarity = normalizedSimilarity(normalizeTasmee3(heardAtPointer), normalizeTasmee3(expected.text));

  let mismatchReason = "";
  if (expectedSimilarity < TASME3_THRESHOLDS.mismatchSimilarity) mismatchReason = "different";
  for (let k = 1; k < heard.length && k < 20; k += 1) {
    if (isMatch(heard[k], expectedWords[state.pointer + k]?.text ?? "")) {
      mismatchReason = "skipped-or-swapped";
      break;
    }
  }
  if (!mismatchReason && heard.length > 1 && normalizedSimilarity(normalizeTasmee3(heard[0]), normalizeTasmee3(expected.text)) < 0.5) {
    mismatchReason = "extra";
  }
  if (!mismatchReason) return { type: "uncertain" };

  const redecodedWords = normalizedWords(redecoded);
  const agreed = redecodedWords.length > 0 && redecodedWords[0] === heardAtPointer;
  if (agreed) {
    const signature = `${mismatchReason}:${normalizeTasmee3(heardAtPointer)}:${state.pointer}`;
    if (state.mismatchHistory.at(-1) === signature) return { type: "mismatch", ayah: expected.ayah, word: expected, signature };
    return { type: "candidate", signature };
  }
  return { type: "uncertain" };
}
