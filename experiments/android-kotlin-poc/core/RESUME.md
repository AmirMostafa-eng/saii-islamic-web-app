Resume notes. State as of the parity run: **core tracker+checker parity is green on all four files, free and declared**
(see WIP.md for the table, the build/run commands and the honest list of what is not ported).

## Where things are
- Sources: `/tmp/poc/core/src/*.kt` (package tilawa.core), harness `/tmp/poc/core/harness/{Main.kt,Json.kt}`.
  Mirrored in this repo at `experiments/android-kotlin-poc/core/`. Copy back over after any change, commit, re-bundle.
- Assets: `/tmp/saii/experiments/android-kotlin-poc/core/assets/{tables.json,phrases-v1.json}` (+ `ref-v2.json`
  copied from `/tmp/tilawa/packages/core/assets`, not committed).
- TS source of truth: `/tmp/tilawa/packages/core/src/*.ts`, `packages/sdk/src/session.ts`.
- Evidence dumps and JS reference events: `/tmp/poc/out{,_omit,_added,_swapped}/js_evidence.json` and
  `js_session_{free,mem_36_1_5}.json`.
- Comparison: `python3 /tmp/poc/compare2.py out/js_session_free.json=ktout/clean_session_free.json=label ...`
  (strips the capabilities event, deep-equals the rest). `/tmp/poc/compare_steps.py`, `/tmp/poc/compare_win.py` diff
  the KTDBG dumps.
- JS-side differential harness: `/tmp/tilawa/packages/sdk/src/bench/parity-cli.ts` runs the core SOURCE (not dist)
  through the same evidenceGrid; it reproduces `js_session_*.json` exactly, so it is the right reference for a
  future divergence hunt. Note `@tilawa/core` resolves to `dist`, so editing `src/checker.ts` alone does not affect
  the SDK path.

## Build / run
```
/tmp/kt/kotlinc/bin/kotlinc -nowarn -cp /tmp/poc/lib/onnxruntime-1.30.0.jar core/src/*.kt core/harness/*.kt -d build/core.jar
java -Xmx4g -cp build/core.jar:/tmp/poc/lib/onnxruntime-1.30.0.jar:/tmp/kt/kotlinc/lib/kotlin-stdlib.jar \
  tilawa.poc.MainKt <assets dir> <js_evidence.json> <out prefix>
```

## Next (parent's order): the glue behaviours, as their own small port
Source is in the Saii page glue, not in packages/core: `/tmp/saii` branches `qc`/`qt`,
`src/components/quranlab-test/mushaf-reciter.tsx` and `use-tilawa.ts`. Three behaviours Amir approved:
1. fast reveal on the current word,
2. the last word not hanging (settle at session end),
3. the backward move bounded to the current ayah.
Port them as a small Kotlin policy layer over the checker's events (they are pure functions of the event stream plus
the ayah boundaries), with the same evidence replay proving the same reveal sequence as the TS.

## Then
README results table, final bundle to the parent, and the honesty list in the report (WIP.md carries it).
