Resume: port checker.ts (/tmp/tilawa/packages/core/src/checker.ts) from line ~1130 ("Per-window cost tables: costLo/costHi/delCost/rowCosts").
Kotlin so far in /tmp/poc/core/src (also committed on /tmp/saii branch android-kotlin-tracker-checker-wip, experiments/android-kotlin-poc/core/src).
Checker.kt ends after sealOpen (checker.ts line ~816); also still to append: noteSpan, heldSlot, slotWords, resolveWatching, sureOf, releaseFrozen, freezeSlot, spanStillOpen, rebase, dropAnchor, clearLedger, growSpan, ayahText, copyText, wordPhones, spanFrames, ledgerFloor, closeGap, keepLedger, ayahFinished, noteLock, setWindow (checker.ts 816-1130, read already, NOT yet written to Kotlin).
Conventions: private C_ constants, no v2/gating/boundary/heads; Heard class; Step class; alignExact = align.ts.
Then: tables.json generator, harness Main, compile (kotlinc /tmp/kt/kotlinc/bin, ORT jar /tmp/poc/lib/onnxruntime-1.30.0.jar), parity vs /tmp/poc/out*/js_session_*.json.
Then glue port (mushaf-reciter.tsx / use-tilawa.ts in /tmp/saii branches qc/qt): fast reveal, last-word settle, backward within ayah.
Send bundle with parity report only.
judge begins at checker.ts line ~1585 (const judge = ...): read fully before writing; Checker.kt appended through suffixUnspoken
judge() ported through the waqf block (checker.ts ~2340). Next: checker.ts 2340-2840 (commit/push/end/confirm).
