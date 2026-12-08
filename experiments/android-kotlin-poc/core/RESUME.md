Resume: port checker.ts (/tmp/tilawa/packages/core/src/checker.ts) from line ~1130 ("Per-window cost tables: costLo/costHi/delCost/rowCosts").
Kotlin so far in /tmp/poc/core/src (also committed on /tmp/saii branch android-kotlin-tracker-checker-wip, experiments/android-kotlin-poc/core/src).
Checker.kt ends after sealOpen (checker.ts line ~816); also still to append: noteSpan, heldSlot, slotWords, resolveWatching, sureOf, releaseFrozen, freezeSlot, spanStillOpen, rebase, dropAnchor, clearLedger, growSpan, ayahText, copyText, wordPhones, spanFrames, ledgerFloor, closeGap, keepLedger, ayahFinished, noteLock, setWindow (checker.ts 816-1130, read already, NOT yet written to Kotlin).
Conventions: private C_ constants, no v2/gating/boundary/heads; Heard class; Step class; alignExact = align.ts.
Then: tables.json generator, harness Main, compile (kotlinc /tmp/kt/kotlinc/bin, ORT jar /tmp/poc/lib/onnxruntime-1.30.0.jar), parity vs /tmp/poc/out*/js_session_*.json.
Then glue port (mushaf-reciter.tsx / use-tilawa.ts in /tmp/saii branches qc/qt): fast reveal, last-word settle, backward within ayah.
Send bundle with parity report only.
judge begins at checker.ts line ~1585 (const judge = ...): read fully before writing; Checker.kt appended through suffixUnspoken
judge() ported through the waqf block (checker.ts ~2340). Next: checker.ts 2340-2840 (commit/push/end/confirm).

## Remaining checklist (next runs)
1. checker.ts 2340-2840: push/end, the commit loop, confirmations, mistakes(). Port into Checker.kt, then `push`/`end`/`mistakes` overrides.
2. tables.json generator (node, in /tmp/tilawa): dump Tables.data {waqf, proclitic, listenerChannel} from mushaf-marks.ts + listener-channel.ts.
   Copy core/assets/ref-v2.json and phrases-v1.json as runtime assets.
3. Harness Main.kt: load evidence json (k130/kt_evidence.json), run tracker+checker free and memorization(36:1-5), emit events+mistakes json,
   same call order as session.ts.
4. Compile: /tmp/kt/kotlinc/bin/kotlinc -cp /tmp/poc/lib/onnxruntime-1.30.0.jar (+ stdlib). Expect many errors; fix.
5. Parity: compare with /tmp/poc/out*/js_session_*.json via /tmp/poc/compare.py.
6. Glue port (next phase per parent): /tmp/saii branches qc/qt, src/components/quranlab-test/mushaf-reciter.tsx + use-tilawa.ts:
   fast reveal on current word, last word not hanging, backward move bounded to current ayah.
7. Final report only with green parity; attach bundle then.

## Porting gotchas learned
- Tracker top-level `refOrder(ReferenceWord, WordRef)`; in Checker there is a member `ref` (string) shadowing, so word-order compares use wordRefCmp.
- Checker constants are C_-prefixed to avoid clashing with Tracker/Local top-levels (HELD etc).
- Visit and Issue fields are `var` because judge/resplit mutate them.
- Step is a flat class (op, ref, obs, at) with StepOp enum; "obs" presence checks are `op != DEL && op != JUMP`.
- ALIGN: alignSubstring returns SpanAlignment(cost Int, per Double, path). alignExact = align.ts `align`.
- jsRound for Math.round; StrictMath for Math.log.

## Checker port complete (uncompiled) as of this run
Checker.kt now covers checker.ts in full except: the seam-excision block (needs options.seamInsertion), the
boundaryWindows/legalReadings path, the pausal-manner block at checker.ts ~2300-2340 (needs `slot` context),
and v2 features (gating/heads/durations/occurrences/declaredFlankAnchor). parallelCandidates is ported.
NEXT: tables.json generator, harness Main.kt, compile with kotlinc, fix errors, parity run, then the glue port.

## Tables generator: attempted, not working yet
/tmp/tilawa/packages/sdk/src/bench/gen-tables.ts (copied to experiments/android-kotlin-poc/) imports
waqfMarked/procliticOnset/LISTENER_CHANNEL from "@tilawa/core" and fails to resolve. Fix: import directly from
../core/src/mushaf-marks.js and ../core/src/listener-channel.js with npx tsx run from packages/sdk, or export them
from core's index. Output shape wanted: {waqf: b64 bitmask per word, proclitic: b64, listenerChannel: ChannelCounts},
matching Tables.data in Marks.kt (waqf/proclitic are ByteArray from base64).
