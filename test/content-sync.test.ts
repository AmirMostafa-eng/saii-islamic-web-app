import { describe, expect, it } from "vitest";
import { collectVerses, EMPTY_SYNC, runSync, SYNC_MAX_AGE_MS, SYNC_TOTAL_PAGES, SYNC_VERSION, syncDue, syncDueAt, type SyncRecord, type SyncStore } from "../src/lib/offline/sync";

function fakeStore(initial: SyncRecord | null = null) {
  const pages = new Map<number, unknown>();
  const verses: [string, number][] = [];
  let record = initial;
  const store: SyncStore = {
    readSync: async () => record,
    writeSync: async (next) => { record = next; return true; },
    putPage: async (page, payload) => { pages.set(page, payload); return true; },
    putVerses: async (entries) => { verses.push(...entries); return true; },
    pageKeys: async () => [...pages.keys()],
  };
  return { store, pages, verses, record: () => record };
}

const page = (number: number) => ({ verses: [{ verse_key: `${number}:1`, page_number: number }] });

describe("sync policy", () => {
  it("is due when nothing has ever been synced", () => {
    expect(syncDue(EMPTY_SYNC)).toBe(true);
    expect(syncDueAt(EMPTY_SYNC)).toBe(null);
  });

  it("is due again once the copy is seven days old", () => {
    const synced = { ...EMPTY_SYNC, lastSyncAt: 1_000, pages: SYNC_TOTAL_PAGES };
    expect(syncDue(synced, 1_000 + SYNC_MAX_AGE_MS - 1)).toBe(false);
    expect(syncDue(synced, 1_000 + SYNC_MAX_AGE_MS)).toBe(true);
    expect(syncDueAt(synced)).toBe(1_000 + SYNC_MAX_AGE_MS);
  });

  it("is due when the stored copy came from an older sync version", () => {
    const old = { version: SYNC_VERSION - 1, lastSyncAt: Date.now(), pages: 604, failed: 0 };
    expect(syncDue(old)).toBe(true);
  });
});

describe("verse index", () => {
  it("reads the page number off each verse and falls back to the page asked for", () => {
    const index: Record<string, number> = {};
    collectVerses(index, 3, { verses: [{ verse_key: "2:6", page_number: 3 }, { verse_key: "2:7" }] });
    expect(index).toEqual({ "2:6": 3, "2:7": 3 });
  });

  it("uses word keys when the payload only has words", () => {
    const index: Record<string, number> = {};
    collectVerses(index, 9, { data: { words: [{ verse_key: "2:40" }, { verse_key: "2:40" }] } });
    expect(index).toEqual({ "2:40": 9 });
  });
});

describe("runSync", () => {
  it("stores every page and stamps the sync", async () => {
    const fake = fakeStore();
    const progress: number[] = [];
    const record = await runSync({
      store: fake.store,
      fetchPage: async (number) => page(number),
      now: () => 5_000,
      onProgress: (value) => { if (value.phase === "pages") progress.push(value.done); },
    });
    expect(record).toEqual({ version: SYNC_VERSION, lastSyncAt: 5_000, pages: SYNC_TOTAL_PAGES, failed: 0 });
    expect(fake.pages.size).toBe(SYNC_TOTAL_PAGES);
    expect(fake.verses).toHaveLength(SYNC_TOTAL_PAGES);
    expect(progress.at(-1)).toBe(SYNC_TOTAL_PAGES);
  });

  it("keeps the old timestamp and reports failures instead of claiming a sync", async () => {
    const fake = fakeStore({ version: SYNC_VERSION, lastSyncAt: 1_000, pages: 604, failed: 0 });
    const record = await runSync({
      store: fake.store,
      refresh: true,
      fetchPage: async (number) => { if (number === 7) throw new Error("offline"); return page(number); },
    });
    expect(record.failed).toBe(1);
    expect(record.lastSyncAt).toBe(1_000);
  });

  it("fills only the pages that are missing, so an interrupted sync resumes", async () => {
    const fake = fakeStore();
    await fake.store.putPage(1, page(1));
    await fake.store.putPage(2, page(2));
    let asked: number[] = [];
    await runSync({ store: fake.store, fetchPage: async (number) => { asked.push(number); return page(number); } });
    expect(asked).not.toContain(1);
    expect(asked).not.toContain(2);
    expect(asked).toHaveLength(SYNC_TOTAL_PAGES - 2);
  });
});
