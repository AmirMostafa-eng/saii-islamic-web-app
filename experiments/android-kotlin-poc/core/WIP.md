# Kotlin port of packages/core tracker + checker: WORK IN PROGRESS, uncompiled, no parity run yet

Ported so far (package tilawa.core, source: yazinsai/tilawa packages/core/src):
Base.kt (ctc, align, fuzzy, reference), Local.kt, SlotSpans.kt, Marks.kt, Lexical.kt (checker-lexical),
Tracker.kt (tracker.ts complete for single-head evidence: no posteriors, no boundary token, no hypotheses, no trace),
Checker.kt (checker.ts lines 1-~1130 of 2840).
Not ported yet: checker.ts from the cost tables on, tables.json generator, harness Main, parity run.
None of this has been compiled.
