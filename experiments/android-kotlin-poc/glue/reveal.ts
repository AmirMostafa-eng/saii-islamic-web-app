/**
 * Headless transcription of the reveal policy in src/components/quranlab-test/mushaf-reciter.tsx (qc 289bd11) and
 * the signal filter in use-tilawa.ts (qt). No React, clock injected. This is the reference the Kotlin port must match;
 * it is a transcription, line by line, of those handlers and it may not "improve" anything.
 *
 * Inputs: the engine event stream (position + checker). Outputs: one log line per decision, carrying the position the
 * page is on after it.
 */
export type Word = { ayah: number; word: number };
export type Action = {
  at: number;
  kind: "settle" | "retract" | "reject" | "back" | "resync" | "waiting";
  word?: string;
  said: string | null;
  note?: string;
};

export const BACK_LIMIT_MS = 600;
const RESYNC_AFTER_MS = 8000;
const RESYNC_GAP_MS = 10000;
const QUIET_MS = 2600;

const key = (w: Word) => `${w.ayah}:${w.word}`;
const isErrorClass = (c: string) =>
  c === "wrong_word" || c === "omitted_word" || c === "added_word" || c === "skipped_passage";

export class RevealPolicy {
  said: Word | null = null;
  waiting = false;
  private verdicts = new Map<string, { state: string; error: boolean }>();
  private blocked = new Set<string>();
  private rejected: { word: Word; at: number } | null = null;
  private backAt = 0;
  private lockAt = new Map<string, number>();
  private lastHeard = 0;
  private lastPos = 0;
  private resyncAt = 0;

  constructor(
    private readonly list: Word[],
    private readonly now: () => number,
    private readonly out: (a: Action) => void,
    private readonly resync: (due: Word | null) => void,
  ) {}

  private placeOf(ref: Word): number {
    return this.list.findIndex((w) => w.ayah === ref.ayah && w.word === ref.word);
  }

  private nextDue(): Word | null {
    if (!this.list.length) return null;
    if (!this.said) return this.list[0] ?? null;
    const index = this.placeOf(this.said);
    if (index < 0) return this.list[0] ?? null;
    return this.list[index + 1] ?? null;
  }

  private emit(kind: Action["kind"], word?: string, note?: string) {
    this.out({ at: this.now(), kind, word, said: this.said ? key(this.said) : null, note });
  }

  private settle(word: Word) {
    this.blocked.delete(key(word));
    this.rejected = null;
    this.said = word;
    this.lastHeard = this.now();
    this.waiting = false;
    this.emit("settle", key(word));
  }

  private retract(word: Word) {
    const at = this.placeOf(word);
    const before = at > 0 ? this.list[at - 1] ?? null : null;
    this.blocked.add(key(word));
    this.rejected = { word, at: this.now() };
    this.said = before;
    this.waiting = true;
    this.emit("retract", key(word));
  }

  /** use-tilawa.ts handle(): the position branch. */
  onPosition(state: string, observed: Word | null, confidence: number) {
    if (!observed) return;
    if (state !== "locked" && !(state === "ambiguous" && confidence >= 0.3)) return;
    this.signal({ observed, error: null });
  }

  /** use-tilawa.ts handle(): the checker branch. */
  onChecker(location: Word, state: string, errorClass: string) {
    this.judge(location, state, errorClass);
    if (state === "suspected") return;
    if (errorClass === "wrong_word" || errorClass === "omitted_word")
      this.signal({ observed: null, error: location });
  }

  private judge(location: Word, state: string, errorClass: string) {
    const k = key(location);
    const error = isErrorClass(errorClass);
    this.verdicts.set(k, { state, error });
    if (!error) return;
    this.blocked.add(k);
    if (state === "suspected") return;
    const saidAt = this.said ? this.placeOf(this.said) : -1;
    const at = this.placeOf(location);
    if (at >= 0 && saidAt >= at) this.retract(location);
  }

  private signal(s: { observed: Word | null; error: Word | null }) {
    const due = this.nextDue();
    if (!due) return;
    const dueKey = key(due);
    if (s.error) {
      if (s.error.ayah === due.ayah && s.error.word === due.word) {
        this.blocked.add(dueKey);
        this.rejected = { word: due, at: this.now() };
        this.waiting = true;
        this.emit("reject", dueKey, "engine error");
      }
      return;
    }
    const observed = s.observed;
    if (!observed) return;
    this.lastPos = this.now();
    const observedKey = key(observed);
    if (!this.lockAt.has(observedKey)) this.lockAt.set(observedKey, this.now());
    const dueAt = this.placeOf(due);
    const observedAt = this.placeOf(observed);
    if (observedAt < 0) return;

    if (observedAt < dueAt) {
      const ayahStart = this.list.findIndex((w) => w.ayah === due.ayah);
      const now = this.now();
      if (ayahStart < 0 || observedAt < ayahStart || now - this.backAt < BACK_LIMIT_MS) return;
      this.backAt = now;
      const before = observedAt > 0 ? this.list[observedAt - 1] ?? null : null;
      this.verdicts.delete(observedKey);
      this.blocked.delete(observedKey);
      this.rejected = null;
      this.said = before;
      this.settle(this.list[observedAt]!);
      this.emit("back", observedKey, `was at ${dueKey}`);
      this.resync(this.nextDue());
      return;
    }

    for (let index = dueAt; index <= observedAt; index += 1) {
      const word = this.list[index];
      if (!word) continue;
      const k = key(word);
      const verdict = this.verdicts.get(k);
      if (this.blocked.has(k) || verdict?.error) {
        this.blocked.add(k);
        this.rejected = { word, at: this.now() };
        this.emit("reject", k, "checker");
        this.waiting = true;
        return;
      }
      this.settle(word);
    }
    this.waiting = false;
  }

  /** The page's 300 ms interval. */
  tick() {
    if (this.rejected && this.now() - this.rejected.at > RESYNC_AFTER_MS && this.now() - this.resyncAt > RESYNC_GAP_MS) {
      this.resyncAt = this.now();
      this.emit("resync", key(this.rejected.word), "stuck");
      this.resync(this.nextDue());
    }
    if (this.lastHeard && this.now() - this.lastHeard > QUIET_MS && !this.waiting) {
      this.waiting = true;
      this.emit("waiting");
    }
  }
}

/** The passage list for the replay: the words of surah 36 ayahs 1..5, in mushaf order (from ref-v2). */
export function passageFrom(ayahs: Array<{ a: number; w: string[] }>, surah: number, fromAyah: number, toAyah: number): Word[] {
  const out: Word[] = [];
  for (const ayah of ayahs) {
    if (ayah.a < fromAyah || ayah.a > toAyah) continue;
    ayah.w.forEach((_, i) => out.push({ ayah: ayah.a, word: i + 1 }));
  }
  return out;
}
