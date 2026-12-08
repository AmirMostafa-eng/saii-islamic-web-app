# Reveal policy (the three glue behaviours): spec, source, and the proof plan

These live in the Saii page glue, not in packages/core:
`src/components/quranlab-test/mushaf-reciter.tsx` at branch **qc**, commit `289bd11` ("reveal a word as soon as the
tracker passes it, move back inside the ayah on a repeat, and settle the last word"), plus the signal plumbing in
`src/components/quranlab-test/use-tilawa.ts` at branch **qt**.

The goal of this piece: the same three behaviours as pure Kotlin, no UI, driven only by the engine's event stream, so
the Android app can render from it. Branch: `android-kotlin-reveal-policy` (stacked on
`android-kotlin-tracker-checker-wip`).

## Inputs the policy sees

1. `position` events from the tracker (already proven identical to the JS in the core port).
2. `checker` events (id, state, errorClass, location).
3. A clock. In the page it is `Date.now()`; in the port it is an injected `now()` so a replay is deterministic.

`use-tilawa.ts` turns a `position` event into a signal like this (lines 74-87):
- `head = event.observed[0]`; if there is no head, nothing.
- Take it only when `event.state === "locked"`, or `event.state === "ambiguous"` with `head.confidence >= 0.3`.
  Otherwise drop the event.
- Signal: `{observed: {ayah: head.word.ayah, word: head.word.word}, error: null}`.

A `checker` event in state `suspected` for an error class becomes `{observed: null, error: {ayah, word}}` of its
location; every other checker state goes to `onJudge` only. (Re-read `use-tilawa.ts` 88-110 before porting: the exact
error-class filter and the suspected-only rule matter.)

## The state machine (mushaf-reciter.tsx)

Passage list: the words of the passage in mushaf order, `{ayah, word}` (`passageWords`, filters `!word.end` and
`ayah >= startAyah`). `placeOf(list, ref)` is the index in that list. `nextDue(after, list)` is the word after `after`
(or `list[0]` when `after` is null or not in the list).

State:
- `said`: the last word revealed, or null.
- `verdicts: Map<key, {state, error}>` where `key = "ayah:word"`; `error` is true when the class is one of
  wrong_word / omitted_word / added_word / skipped_passage.
- `blocked: Set<key>`: words that may not be revealed until they are said again.
- `rejected: {word, at} | null`, `backAt`, `lockAt: Map<key, firstSeenAt>`, `lastPos`, `resyncAt`.

`settle(word)` (the reveal): `said = word`; unblock it; clear `rejected`; `lastHeard = now`; drop any pending word;
record `reveal key +Nms` from `lockAt`.

`retract(word)` (the checker takes a word back): block it; `rejected = {word, now}`; `said = ` the word before it in
the list.

`onSignal`:
1. If the signal carries an error and it is the due word: block it, `rejected = {due, now}`, waiting. Return.
2. No `observed` → return.
3. `due = nextDue(said, list)`; `dueAt = placeOf(due)`, `observedAt = placeOf(observed)`; if either is out of the list,
   return.
4. **Backward move (behaviour 3):** if `observedAt < dueAt`:
   - `ayahStart = ` the first index in the list whose ayah is `due.ayah`;
   - return unless `observedAt >= ayahStart` (inside the current ayah) and `now - backAt >= 600 ms` (BACK_LIMIT_MS);
   - `backAt = now`; clear the verdict and the block on the observed word; clear `rejected`;
   - `said = list[observedAt - 1]` (the word before it, or null at the ayah start), then `settle(list[observedAt])`;
   - re-arm the engine at the word it is on (the page calls `tilawa.start(surah, due.ayah, endAyah)` again).
   - Return. The 600 ms limit is what stops a repeated word from bouncing the page.
5. **Fast reveal (behaviour 1) and the last word (behaviour 2):** otherwise, for `index` from `dueAt` to
   `observedAt` inclusive: if that word is blocked or its verdict says error, block it, `rejected = {word, now}`,
   waiting, and return; else `settle(word)`. Then not waiting.
   There is no checker window and no queue any more: the last word of the passage reveals the moment the tracker
   reports it, which is exactly what "the last word must not hang" means. `289bd11` deleted the 1600 ms
   CHECKER_WINDOW_MS / 4000 ms SUSPECT_CAP_MS queue that used to delay it.

`onJudge(location, state, errorClass)`:
- record the verdict; if the class is not an error, done.
- block the word; if `state === "suspected"`, done (a suspicion keeps it dark but takes nothing back).
- else, if the page has already shown that word or a later one (`saidAt >= at`), `retract(location)`.

Tick (every 300 ms): if `rejected` is older than 8000 ms and no resync in the last 10000 ms, re-arm the engine at the
word it is on (`resync`). Also `waiting = true` when nothing was heard for 2600 ms. `waiting` and the resync are page
affordances; the port keeps them because they change when the engine is re-armed.

## What the port must emit (the observable surface to compare)

For each engine event, in order: the action (`settle`/`retract`/`reject`/`back`/`resync`) and the resulting `said`
word, plus the reveal latency for each word (`lockAt` → settle). That is the whole visible behaviour of the page's
position, so it is what "identical" has to mean.

## Proof plan (same standard as core)

1. `glue/reveal.ts`: a headless transcription of the component's handlers and `use-tilawa`'s signal filter, no React,
   clock injected, driven by an event array. It must be a transcription, line by line, of the component: it is the
   reference, so it may not "improve" anything.
2. `glue/reveal.kt` (package `tilawa.reveal`): the Kotlin port of that transcription, same injected clock.
3. `glue/replay.ts` / the Kotlin harness: feed the recorded event stream (`ktout/*_session_*.json`, the same eight
   streams the core parity used) through both, and deep-equal the action log. Cases to cover: clean, omit, added,
   swapped, free and declared, plus a synthetic back case (a repeated word inside the ayah) and a back case that must
   be refused (a word in an earlier ayah, and a second back inside 600 ms).
4. Honest caveat to report with the result: the component itself cannot run headless, so parity proves
   Kotlin == the transcription; the transcription is verified against the component by review, and the review is
   named in the report.

Not in scope: `onText` (the CTC/transcription engines' path), tapping to reveal, rendering, and the page's React
state. Only the three behaviours and the reject/retract/resync rules they depend on.

## Result (this run)

`glue/reveal.ts` (headless transcription) and `core/src/Reveal.kt` (package `tilawa.reveal`) produce identical action
logs on twelve replays: the eight engine event streams of the core parity run (clean, omit, added, swapped, free and
declared 36:1-5) and four synthetic cases. The comparison is `diff` of the two JSON logs, so it is exact, not a
tolerance: 17, 17, 18, 18, 23, 23, 22, 22 actions for the streams and 4, 6, 4, 13 for the cases.

- `back-inside-ayah` (3:1, 3:2, then 3:1 again): accepted, the position goes back to 3:1 and the log carries the
  `back` action with `was at 3:3`.
- `back-earlier-ayah` (3:1, 3:2, then 2:1): refused, no action, the position stays on 3:2.
- `double-back` (the same 3:1 twice, 300 ms apart): the second is refused by the 600 ms limit.
- `last-word` (5:2, 5:3, then 5:3 again): 5:3 settles on the first report, nothing hangs.
- the eight streams cover the checker taking a word back and the reject path (omit and swapped).

Driver rules, identical on both sides and part of the contract: the clock is the event's `timeMs`, the 300 ms tick
runs before an event when it is due, non position/checker events are skipped, and the log is flushed 10 s past the
last event.

Caveat to carry into the report: the React component cannot run headless, so this proves Kotlin equals the
transcription. The transcription was checked against `mushaf-reciter.tsx` (qc 289bd11) and `use-tilawa.ts` (qt) by
reading them line by line: `settle`, `retract`, `onSignal`'s three branches, `onJudge`, the 300 ms tick, and the
signal filter (locked, or ambiguous with confidence >= 0.3; the error signal only for wrong_word and omitted_word on a
final state).
