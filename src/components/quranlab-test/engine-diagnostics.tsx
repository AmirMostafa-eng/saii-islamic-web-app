"use client";

import { useEffect, useState, type RefObject } from "react";
import { emptyDiagnostics, type EngineDiagnostics } from "./use-ctc";

type Props = {
  diagRef: RefObject<EngineDiagnostics>;
  engineLabel: string;
  /** Normalized words the page is waiting for, in order. */
  expected: string;
  dueLabel: string;
  normalize: (value: string) => string;
  active: boolean;
};

const POLL_MS = 400;

function seconds(samples: number) {
  return (samples / 16000).toFixed(1);
}

/**
 * Test-build only. Sits fixed over the bottom of the page so it never moves the
 * mushaf. It reads the engine's numbers from a ref on its own timer, so the page
 * around it does not re-render while it ticks.
 */
export function EngineDiagnosticsLine({ diagRef, engineLabel, expected, dueLabel, normalize, active }: Props) {
  const [snapshot, setSnapshot] = useState<EngineDiagnostics>(() => emptyDiagnostics(engineLabel));
  const [inFlight, setInFlight] = useState<number | null>(null);

  useEffect(() => {
    const read = () => {
      const current = diagRef.current;
      const next = { ...current, attempts: [...current.attempts] };
      setSnapshot((previous) => (JSON.stringify(previous) === JSON.stringify(next) ? previous : next));
      setInFlight(current.pending > 0 && current.pendingSince ? Math.round((Date.now() - current.pendingSince) / 1000) : null);
    };
    read();
    const id = window.setInterval(read, POLL_MS);
    return () => window.clearInterval(id);
  }, [diagRef, engineLabel]);

  const diag = snapshot;
  const raw = diag.lastRaw;
  const normalized = raw ? raw.split(/\s+/).map(normalize).filter(Boolean).join(" ") : "";

  return (
    <div
      id="engine-diag"
      dir="ltr"
      className="fixed inset-x-0 bottom-20 z-40 max-h-40 overflow-auto border-t border-lime-400/30 bg-black/90 px-2 py-1.5 font-mono text-[10px] leading-4 text-lime-300"
    >
      <div className="flex items-center justify-between text-lime-400/60">
        <span>
          diag · {engineLabel} · {active ? "listening" : "stopped"}
        </span>
        <span>{diag.model}</span>
      </div>
      <div>
        {diag.device}
        {diag.loadMs !== null ? ` · load ${diag.loadMs}ms` : ""}
        {diag.warmupMs !== null ? ` · shader ${diag.warmupMs}ms` : ""} · worker got {diag.sentSamples} (
        {seconds(diag.sentSamples)}s) peak {diag.sentPeak.toFixed(3)} · pending {diag.pending}
        {inFlight !== null ? ` (${inFlight}s)` : ""}
        {diag.lastFailed ? ` · failed: ${diag.lastFailed}` : ""}
      </div>
      <div>
        mic {diag.micSamples} ({seconds(diag.micSamples)}s) peak {diag.micPeak.toFixed(3)} · ctx {diag.ctxState} · decoded{" "}
        {diag.chunks}
        {diag.decodeMs !== null ? ` · last ${diag.decodeMs}ms` : ""}
        {diag.avgDecodeMs !== null ? ` · avg ${diag.avgDecodeMs}ms` : ""}
      </div>
      {diag.attempts.length || diag.watchdog ? (
        <div className="text-amber-300">
          {diag.watchdog ? `watchdog: ${diag.watchdog} · ` : ""}
          {diag.attempts.join(" → ")}
        </div>
      ) : null}
      <div>
        raw @{diag.lastAt ?? "—"}:{" "}
        <span dir="rtl" className="break-all text-lime-200">
          {raw === null ? "—" : raw.trim() ? raw : "(فاضي)"}
        </span>
      </div>
      <div>
        norm:{" "}
        <span dir="rtl" className="break-all text-lime-200">
          {normalized || "—"}
        </span>
      </div>
      <div>
        expect ({dueLabel}):{" "}
        <span dir="rtl" className="break-all text-lime-200">
          {expected || "—"}
        </span>
      </div>
    </div>
  );
}

/**
 * Test-build only: the raw engine events and the page's own decisions, newest last,
 * so a rejected word or a dead tracker can be read straight off the screen.
 */
export function EngineLogLine({ logRef, engineLabel }: { logRef: RefObject<string[]>; engineLabel: string }) {
  const [lines, setLines] = useState<string[]>([]);

  useEffect(() => {
    const read = () => {
      const next = logRef.current.slice(-8);
      setLines((previous) => (previous.join("\n") === next.join("\n") ? previous : next));
    };
    read();
    const id = window.setInterval(read, POLL_MS);
    return () => window.clearInterval(id);
  }, [logRef]);

  return (
    <div
      id="engine-log"
      dir="ltr"
      className="fixed inset-x-0 bottom-20 z-40 max-h-40 overflow-auto border-t border-sky-400/30 bg-black/90 px-2 py-1.5 font-mono text-[10px] leading-4 text-sky-300"
    >
      <div className="text-sky-400/60">{engineLabel} events · newest last</div>
      {lines.length ? lines.map((line, index) => <div key={index}>{line}</div>) : <div>—</div>}
    </div>
  );
}
