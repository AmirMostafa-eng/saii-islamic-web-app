// Content Sync: the Quran pages the reader draws are downloaded to the device and
// kept there, so the app reads the Mushaf with no network at all. Quran
// Foundation's terms require the copy on the device to be refreshed at least
// every seven days; that is SYNC_MAX_AGE_MS, and the app re-syncs on its own
// when the stored copy is older than that.
//
// Fonts and Mushaf images are not synced: they ship inside the app bundle, which
// the terms allow. Only the text of the pages, and the verse→page index built
// from it, come through here.

import { fetchPageUpstream, QURAN_FIRST_PAGE, QURAN_LAST_PAGE, type PagePayload } from "../quran-page-source";
import { getRecord, putRecord, putRecords, storeKeys, STORE_META, STORE_PAGES, STORE_VERSES } from "./store";

export const SYNC_VERSION = 1;
export const SYNC_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const SYNC_TOTAL_PAGES = QURAN_LAST_PAGE - QURAN_FIRST_PAGE + 1;
export const SYNC_RECORD_KEY = "sync";

export type SyncRecord = { version: number; lastSyncAt: number | null; pages: number; failed: number };

export const EMPTY_SYNC: SyncRecord = { version: SYNC_VERSION, lastSyncAt: null, pages: 0, failed: 0 };

export function syncDue(record: SyncRecord, now = Date.now()): boolean {
  if (record.version !== SYNC_VERSION) return true;
  if (!record.lastSyncAt) return true;
  return now - record.lastSyncAt >= SYNC_MAX_AGE_MS;
}

export function syncDueAt(record: SyncRecord): number | null {
  if (!record.lastSyncAt || record.version !== SYNC_VERSION) return null;
  return record.lastSyncAt + SYNC_MAX_AGE_MS;
}

export type SyncPhase = "pages" | "index" | "done";
export type SyncProgress = { phase: SyncPhase; done: number; total: number; failed: number };

export type SyncStore = {
  readSync(): Promise<SyncRecord | null>;
  writeSync(record: SyncRecord): Promise<boolean>;
  putPage(page: number, payload: unknown): Promise<boolean>;
  putVerses(entries: [string, number][]): Promise<boolean>;
  pageKeys(): Promise<number[]>;
};

export const indexedDbSyncStore: SyncStore = {
  readSync: () => getRecord<SyncRecord>(STORE_META, SYNC_RECORD_KEY),
  writeSync: (record) => putRecord(STORE_META, SYNC_RECORD_KEY, record),
  putPage: (page, payload) => putRecord(STORE_PAGES, page, payload),
  putVerses: (entries) => putRecords(STORE_VERSES, entries),
  pageKeys: () => storeKeys(STORE_PAGES).then((keys) => keys.filter((key): key is number => typeof key === "number")),
};

// The verse→page index the reader needs to jump to an ayah without a lookup
// call. Built from the pages as they land, so it costs nothing extra.
export function collectVerses(index: Record<string, number>, page: number, payload: PagePayload) {
  const verses = payload?.verses;
  if (Array.isArray(verses)) {
    for (const verse of verses) {
      if (typeof verse?.verse_key !== "string") continue;
      const pageNumber = typeof verse.page_number === "number" ? verse.page_number : page;
      index[verse.verse_key] = pageNumber;
    }
    return;
  }
  const words = payload?.data?.words;
  if (Array.isArray(words)) {
    for (const word of words) {
      if (typeof word?.verse_key === "string") index[word.verse_key] = page;
    }
  }
}

export type SyncOptions = {
  store?: SyncStore;
  fetchPage?: (page: number, signal?: AbortSignal) => Promise<PagePayload>;
  onProgress?: (progress: SyncProgress) => void;
  signal?: AbortSignal;
  concurrency?: number;
  now?: () => number;
  // A refresh re-downloads every page; the first sync fills only what is missing,
  // so an interrupted first sync picks up where it stopped.
  refresh?: boolean;
};

export class SyncAborted extends Error {
  constructor() {
    super("sync aborted");
    this.name = "SyncAborted";
  }
}

export async function runSync(options: SyncOptions = {}): Promise<SyncRecord> {
  const store = options.store ?? indexedDbSyncStore;
  const fetchPage = options.fetchPage ?? ((page, signal) => fetchPageUpstream(page, signal));
  const concurrency = Math.max(1, Math.min(8, options.concurrency ?? 6));
  const now = options.now ?? (() => Date.now());
  const total = SYNC_TOTAL_PAGES;

  const previous = (await store.readSync()) ?? EMPTY_SYNC;
  const already = previous.version === SYNC_VERSION && !options.refresh ? new Set(await store.pageKeys()) : new Set<number>();

  const queue: number[] = [];
  for (let page = QURAN_FIRST_PAGE; page <= QURAN_LAST_PAGE; page += 1) if (!already.has(page)) queue.push(page);
  const pending = queue.length;
  let done = 0;
  let failed = 0;
  const verseIndex: Record<string, number> = {};

  const report = (phase: SyncPhase) => options.onProgress?.({ phase, done, total: pending, failed });

  async function worker() {
    for (;;) {
      if (options.signal?.aborted) return;
      const page = queue.shift();
      if (page === undefined) return;
      try {
        const payload = await fetchPage(page, options.signal);
        const stored = await store.putPage(page, payload);
        if (!stored) throw new Error("store refused the page");
        collectVerses(verseIndex, page, payload);
        done += 1;
      } catch (error) {
        if (options.signal?.aborted || (error instanceof Error && error.name === "AbortError")) return;
        failed += 1;
        done += 1;
      }
      report("pages");
    }
  }

  report("pages");
  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, pending)) }, worker));
  if (options.signal?.aborted) throw new SyncAborted();

  report("index");
  const entries = Object.entries(verseIndex);
  if (entries.length) await store.putVerses(entries);

  // A run with failures keeps the old timestamp, so the next launch tries again
  // and the pages that did land are kept.
  const record: SyncRecord = {
    version: SYNC_VERSION,
    lastSyncAt: failed === 0 ? now() : previous.lastSyncAt,
    pages: failed === 0 ? total : Math.max(previous.pages, total - failed),
    failed,
  };
  await store.writeSync(record);
  report("done");
  return record;
}

export async function readSyncRecord(store: SyncStore = indexedDbSyncStore): Promise<SyncRecord> {
  return (await store.readSync()) ?? EMPTY_SYNC;
}
