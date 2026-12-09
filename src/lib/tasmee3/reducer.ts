import { createEngineState, evaluateHypothesis, type EngineState, type EngineVerdict } from "./engine";
import type { Tasmee3Word } from "./words";

export type Tasmee3State = {
  sessionId: number;
  phase: "selecting" | "listening" | "stopped";
  stopReason: "mistake" | "manual" | "finished" | null;
  pointer: number;
  revealed: number[];
  redWord: number | null;
  engine: EngineState;
};

export type Tasmee3Action =
  | { type: "START"; sessionId: number; pointer: number }
  | { type: "HYPOTHESIS"; sessionId: number; hypothesis: string; redecoded?: string }
  | { type: "STOP"; reason: "manual" | "finished" }
  | { type: "RESET"; sessionId: number }
  | { type: "AYAH_TAP"; sessionId: number };

export function createTasmee3State(sessionId = 1): Tasmee3State {
  return { sessionId, phase: "selecting", stopReason: null, pointer: 0, revealed: [], redWord: null, engine: createEngineState() };
}

export function tasmee3Reducer(
  state: Tasmee3State,
  action: Tasmee3Action,
  expectedWords: Tasmee3Word[],
): Tasmee3State {
  if (action.type === "HYPOTHESIS" && action.sessionId !== state.sessionId) return state;
  if (action.type === "START") {
    const engine = createEngineState(action.pointer);
    return { ...state, sessionId: action.sessionId, phase: "listening", stopReason: null, pointer: action.pointer, revealed: [], redWord: null, engine };
  }
  if (action.type === "STOP") {
    return { ...state, phase: "stopped", stopReason: action.reason };
  }
  if (action.type === "RESET" || action.type === "AYAH_TAP") {
    return createTasmee3State(action.sessionId);
  }
  if (action.type === "HYPOTHESIS" && state.phase === "listening") {
    const verdict: EngineVerdict = evaluateHypothesis(state.engine, expectedWords, action.hypothesis, action.redecoded);
    if (verdict.type === "match") {
      const revealed = [...new Set([...state.revealed, ...verdict.revealed.map((word) => expectedWords.indexOf(word)).filter((index) => index >= 0)])];
      return { ...state, pointer: verdict.pointer, revealed, engine: { ...state.engine, pointer: verdict.pointer, revealed } };
    }
    if (verdict.type === "mismatch") {
      const pointer = state.pointer;
      return { ...state, phase: "stopped", stopReason: "mistake", redWord: pointer, engine: { ...state.engine, mismatchHistory: [...state.engine.mismatchHistory, verdict.signature] } };
    }
    if (verdict.type === "candidate") {
      return { ...state, engine: { ...state.engine, mismatchHistory: [...state.engine.mismatchHistory.slice(-7), verdict.signature] } };
    }
    if (verdict.type === "finished") {
      return { ...state, phase: "stopped", stopReason: "finished" };
    }
  }
  return state;
}
