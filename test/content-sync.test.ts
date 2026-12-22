import { describe, expect, it } from "vitest";
import { collectVerses, EMPTY_SYNC, runSync, SYNC_MAX_AGE_MS, SYNC_VERSION, syncDue, syncDueAt, type SyncRecord, type SyncStore } from "../src/lib/offline/sync";
import { pagesFromSnapshot } from "../src/lib/offline/content-sync";

function fakeStore(initial: SyncRecord | null = null) {
  const pages = new Map<number, unknown>();
  const verses: [string, number][] = [];
  let record = initial;
  const store: SyncStore = {
    readSync: async () => record,
    writeSync: async (next) => { record = next; return true; },
    putPages: async (entries) => { for (const [page, payload] of entries) pages.set(page, payload); return true; },
    putVerses: async (entries) => { verses.push(...entries); return true; },
  };
  return { store, pages, verses, record: () => record };
}

// A Mushaf snapshot as the docs describe it: positioned words with their page,
// line and QPC Hafs code.
const snapshot = [
  { record_type: "word", page_number: 1, line_number: 2, verse_key: "1:1", code_v2: "ﱁ" },
  { record_type: "word", page_number: 1, line_number: 2, verse_key: "1:1", code_v2: "ﱂ" },
  { record_type: "word", page_number: 2, line_number: 1, verse_key: "2:1", code_v2: "ﱃ" },
];

function fakeClient(urls = ["/api/v4/resources/snapshots/mushafs/1"]) {
  return {
    requestSession: async () => ({ accessToken: "token", clientId: "client" }),
    syncPages: async () => ({
      mutations: urls.map((url) => ({ type: "RESOURCE_CREATE", resource_group: "mushafs", snapshot_url: url })),
      nextSyncToken: "token-2",
      pages: 1,
    }),
    fetchSnapshot: async () => snapshot,
  };
}

describe("sync policy", () => {
  it("is due when nothing has ever been synced", () => {
    expect(syncDue(EMPTY_SYNC)).toBe(true);
    expect(syncDueAt(EMPTY_SYNC)).toBe(null);
  });

  it("is due again once the copy is seven days old", () => {
    const synced = { ...EMPTY_SYNC, lastSyncAt: 1_000, pages: 604 };
    expect(syncDue(synced, 1_000 + SYNC_MAX_AGE_MS - 1)).toBe(false);
    expect(syncDue(synced, 1_000 + SYNC_MAX_AGE_MS)).toBe(true);
    expect(syncDueAt(synced)).toBe(1_000 + SYNC_MAX_AGE_MS);
  });

  it("is due when the stored copy came from an older sync version", () => {
    expect(syncDue({ version: SYNC_VERSION - 1, lastSyncAt: Date.now(), pages: 604, failed: 0, syncToken: null })).toBe(true);
  });
});

describe("pages from the Mushaf snapshot", () => {
  it("groups the positioned words by page and by verse", () => {
    const pages = pagesFromSnapshot(snapshot);
    expect([...pages.keys()]).toEqual([1, 2]);
    const first = pages.get(1);
    expect(first?.verses).toHaveLength(1);
    expect(first?.verses?.[0]?.verse_key).toBe("1:1");
    expect(first?.verses?.[0]?.words).toHaveLength(2);
  });

  it("returns nothing for records that are not positioned words", () => {
    expect(pagesFromSnapshot([{ record_type: "mushaf", name: "Madinah" }]).size).toBe(0);
  });
});

describe("verse index", () => {
  it("reads the page number off each verse and falls back to the page asked for", () => {
    const index: Record<string, number> = {};
    collectVerses(index, 3, { verses: [{ verse_key: "2:6", page_number: 3 }, { verse_key: "2:7" }] });
    expect(index).toEqual({ "2:6": 3, "2:7": 3 });
  });
});

describe("runSync", () => {
  it("stores the pages from the snapshot and stamps the sync with the new token", async () => {
    const fake = fakeStore();
    const record = await runSync({ store: fake.store, client: fakeClient(), now: () => 5_000 });
    expect(record).toEqual({ version: SYNC_VERSION, lastSyncAt: 5_000, pages: 2, failed: 0, syncToken: "token-2" });
    expect(fake.pages.size).toBe(2);
    expect(fake.verses).toEqual([["1:1", 1], ["2:1", 2]]);
  });

  it("keeps the copy when the sync reports no Mushaf change", async () => {
    const fake = fakeStore({ version: SYNC_VERSION, lastSyncAt: 1_000, pages: 604, failed: 0, syncToken: "token-1" });
    const client = { ...fakeClient(), syncPages: async () => ({ mutations: [], nextSyncToken: "token-2", pages: 1 }) };
    const record = await runSync({ store: fake.store, client, now: () => 9_000 });
    expect(record.lastSyncAt).toBe(9_000);
    expect(record.pages).toBe(604);
    expect(record.syncToken).toBe("token-2");
  });

  it("refuses to claim a sync when the snapshot cannot be stored", async () => {
    const fake = fakeStore({ version: SYNC_VERSION, lastSyncAt: 1_000, pages: 604, failed: 0, syncToken: "token-1" });
    const store: SyncStore = { ...fake.store, putPages: async () => false };
    const record = await runSync({ store, client: fakeClient(), now: () => 9_000 });
    expect(record.failed).toBe(2);
    expect(record.lastSyncAt).toBe(1_000);
  });

  it("fails loudly on a first sync that brings no Mushaf snapshot", async () => {
    const fake = fakeStore();
    const client = { ...fakeClient(), syncPages: async () => ({ mutations: [], nextSyncToken: null, pages: 1 }) };
    await expect(runSync({ store: fake.store, client })).rejects.toThrow(/no Mushaf snapshot/);
  });
});
