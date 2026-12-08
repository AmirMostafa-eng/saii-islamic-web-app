# Kotlin port of packages/core (tracker + checker): parity green on the four files

Source: yazinsai/tilawa, MIT, `packages/core/src` (checker.ts 2840 lines, tracker.ts, plus align/fuzzy/ctc/local/
slot-spans/mushaf-marks/ayah-ledger/checker-lexical/checker-swap-tail/parallel-phrases/madd-drops). Package
`tilawa.core`, pure Kotlin (kotlin.math/StrictMath, java.util collections), no JVM-desktop-only API, so it drops into
an Android app.

## Result

Kotlin tracker+checker vs the JS SDK on the same evidence, lite int8 model, ORT 1.30.0, ref-v2, phrases-v1:

| File | Mode | Events | Mistakes | Events identical | Mistakes identical |
|---|---|---|---|---|---|
| clean | free | 16 | 0 | yes | yes |
| clean | declared 36:1-5 | 13 | 0 | yes | yes |
| omit | free | 19 | 1 (`omitted_word` 36:3:2) | yes | yes |
| omit | declared | 17 | 1 (`omitted_word` 36:3:2) | yes | yes |
| added | free | 21 | 0 | yes | yes |
| added | declared | 18 | 0 | yes | yes |
| swapped | free | 17 | 1 (`omitted_word` 36:4:1) | yes | yes |
| swapped | declared | 15 | 1 (`omitted_word` 36:4:1) | yes | yes |

"Identical" is a deep-equal of the parsed JSON of `events` and `mistakes` against
`js_session_{free,mem_36_1_5}.json` from the SDK audio run, field for field: every `position` event (expected word,
observed candidates with span/confidence/cost/per, state, hold/relocated/spanHold/withdrawn) and every `checker`
event (id, state, errorClass, location, expected, observed, confidence, due). The only excluded item is the
`capabilities` event, which the SDK emits from `session.ts` (model manifest + capability table), not from core.

Runtime (JVM, desktop CPU): free 5.4-6.5 s, declared 0.9-1.3 s for the same 28.6 s audio; asset+evidence load 1.1 s
(ref-v2.json 4.7 MB parsed by the harness's own JSON reader). This is not a phone number.

## Layout

- `core/src/`: Base.kt (events, evidence, reference, ctc, align, fuzzy), Local.kt, SlotSpans.kt, Marks.kt
  (ayah-ledger, mushaf-marks, seam-excision helpers, madd-drops, formula-slots, checker-swap-tail), Lexical.kt
  (checker-lexical), Tracker.kt, Checker.kt.
- `core/harness/Main.kt`: drives the port exactly as `packages/sdk/src/session.ts` does (evidenceGrid -> tracker.push
  -> checker.push, then tracker.end -> checker.end) and writes the SDK's event JSON shape.
- `core/harness/Json.kt`: minimal JSON reader.
- `core/assets/tables.json`: the base64 tables the TS embeds (waqf marks, proclitic onsets, LISTENER_CHANNEL), extracted
  from `mushaf-marks.ts` and `listener-channel.ts` by `gen-tables.ts`. Bit `i` is ref-v2 word `i`, low bit first.
- `core/assets/phrases-v1.json`: copied from `packages/core/assets`.
- `ref-v2.json` is not committed (4.7 MB); copy it from `packages/core/assets` next to the other two.

Build and run:
```
kotlinc core/src/*.kt core/harness/*.kt -cp onnxruntime-1.30.0.jar -d core.jar
java -Xmx4g -cp core.jar:onnxruntime-1.30.0.jar:kotlin-stdlib.jar tilawa.poc.MainKt <assets dir> <js_evidence.json> <out prefix>
```
`<js_evidence.json>` is the evidence dump of a JS run (`{inventory, frameMs, chunks:[{phonemes, posteriors}]}`).
It writes `<out prefix>_session_free.json` and `<out prefix>_session_mem_36_1_5.json`.

## What is NOT ported, and what that means for output

Ported for single-head ref-v2 evidence only. Left out, with the effect each one can have:

1. **Seam excision** (`seam-excision.ts`, `options.seamInsertion`, the warm-crop teacher path). Off in these runs:
   the JS session is created without an insertion teacher, and `recordLegacyGaps` needs `index.boundary`, which
   ref-v2 does not have, so the legacy gap splice (`spliceContextFreeGaps`) is off too. A session that enables the
   teacher or a ref-v3 index would need this; until then the Kotlin engine cannot certify seam additions.
2. **Boundary windows / legal readings** (`boundary-windows.ts`, `v2.boundaryWindows`, `verifySkips`,
   `declaredFlankAnchor`): all off unless `index.boundary` (ref-v3). They change which omission a skip is scored
   against and how a skip is verified. With ref-v2 the TS turns them off as well, so the four files do not exercise
   them; on ref-v3 the port would silently behave like ref-v2, i.e. no legal-reading verification.
3. **ref-v3 / Tilawa-v2 features**: gating (absence gating, `gatingOn`), dual-head evidence (`HeadFrames`,
   `heads`), duration models, occurrence tracking (`occurrence`, `#n` ids), `v2.occurrences`, `v2.durations`,
   `v2.verifySkips`. All default off for ref-v2. Output difference: `occurrence` is never emitted, and a repeated
   word is judged on the same rules as a first occurrence.
4. **Tracker extras**: posteriors never reach the tracker (`trackerInput` strips them, as the SDK does), no
   hypotheses and no `trace` field, so an `ambiguous` event never carries `hypotheses` and `trace: true` is not
   supported.
5. **The capability event** (`capabilities(model.supported)`) is SDK-level and not ported; the app's own capability
   table has to supply it.
6. Pure-optimisation caches are not ported (`dp` row reuse in `align`, the `chains` cache in `PosteriorFrames` is
   ported but unbounded-free), and `align` recomputes the whole window each push. Same values, slower.

Ported exactly, including the parts that are easy to get wrong: the pausal-manner block, the madd twin block, the
lexical candidate gate (`supported(candidate, true)` only adds a candidate, and deletes it from `right`), the added
word blocks (ayah seam, waqf, inside-word resplit), the swap-tail union, the ledger/`bound` skip dedup, and the
`judge` return value (`furthest: reached`, `visits: counts`-filtered, `bound: last.keys()`).

## Debug hook

`KTDBG=1` prints one line per `checker.push` (anchor, obs length, step count, furthest, right set, open issues);
`KTDBG=2` adds the full step list and the window. It is what found the four divergences that mattered: judge
returning the member `furthest` instead of `reached`, `visits` unfiltered by `counts`, lexical candidates merged in
`judge` instead of gated in `evaluate`, and the missing pausal-manner/madd blocks.
