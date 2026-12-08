Resume notes. Both pieces the parent asked for are done and reported:

1. **Core tracker+checker**: parity green on all four files, free and declared (branch `android-kotlin-tracker-checker-wip`,
   f633b0d). Table, build/run and the honest list of what is not ported: `core/WIP.md`.
2. **Reveal policy** (fast reveal, last-word settle, backward move inside the ayah): Kotlin port + headless reference,
   identical action logs on twelve replays (branch `android-kotlin-reveal-policy`, 37a63b6). Spec, driver contract and
   result: `core/GLUE.md`.

## Where things are
- Sources: `/tmp/poc/core/src/*.kt` (package tilawa.core; `Reveal.kt` is package tilawa.reveal), harness
  `/tmp/poc/core/harness/{Main.kt,GlueMain.kt,Json.kt}`. Mirrored here under `core/`. Copy back over after any change.
- Glue reference + driver: `glue/reveal.ts`, `glue/replay.ts`; reference logs in `glue/*.json`.
- Assets: `core/assets/{tables.json,phrases-v1.json}`; `ref-v2.json` comes from `/tmp/tilawa/packages/core/assets`.
- Evidence + JS reference events: `/tmp/poc/out{,_omit,_added,_swapped}/`.
- Comparisons: `/tmp/poc/compare2.py` (core events, strips the capabilities event), `/tmp/poc/compare_steps.py` and
  `compare_win.py` (KTDBG dumps), `diff` of `glue/js_*.json` vs `glue/kt_*.json` (reveal policy).

## Build / run
```
/tmp/kt/kotlinc/bin/kotlinc -nowarn -cp /tmp/poc/lib/onnxruntime-1.30.0.jar \
  core/src/*.kt core/harness/Main.kt core/harness/Json.kt core/harness/GlueMain.kt -d build/core.jar
java -Xmx4g -cp build/core.jar:/tmp/poc/lib/onnxruntime-1.30.0.jar:/tmp/kt/kotlinc/lib/kotlin-stdlib.jar \
  tilawa.poc.MainKt <assets dir> <js_evidence.json> <out prefix>            # core events + mistakes
java -cp <same> tilawa.poc.GlueMainKt <ref-v2.json> <events.json> <out.json> [scenario]
(cd /tmp/tilawa/packages/sdk && npx tsx <repo>/glue/replay.ts <ref-v2.json> <events.json> <out.json> [scenario])
```

## If there is more work
- The one thing not proven for the reveal policy: the React component itself never ran headless, so the proof is
  Kotlin == transcription (verified by reading the handlers). A browser harness page running the real component
  against a scripted stream would close that.
- Not ported in core (unchanged, see WIP.md): seam excision, boundary windows / legal readings, ref-v3 heads, gating,
  durations, occurrences, tracker hypotheses and trace. All are inert for ref-v2 without an insertion teacher, which
  is why the four files do not exercise them.
