// Content Sync: the Quran pages the reader draws are downloaded to the device and
// kept there, so the app reads the Mushaf with no network at all.
//
// Quran Foundation's terms make Content Sync the only permitted path for an
// offline copy of Quran content, and ask for the next sync at least every seven
// days while there is connectivity. SYNC_MAX_AGE_MS is that window: the app
// re-syncs on its own when the stored copy is older than that, and keeps reading
// its copy if the device has been offline longer.
//
// Fonts and Mushaf images are not synced: they ship inside the app bundle, which
// the terms allow. Only the page text, and the verse→page index built from it,
// come through here.

import { QURAN_LAST_PAGE, type PagePayload } from "../quran-page-source";
import { fetchSnapshot, pagesFromSnapshot, requestSession, syncPages, type ContentSyncSession } from "./content-sync";
import { getRecord, putPages, putRecord, putRecords, STORE_META, STORE_VERSES } from "./store";

export const SYNC_VERSION = 2;
export const SYNC_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const SYNC_TOTAL_PAGES = QURAN_LAST_PAGE;
export const SYNC_RECORD_KEY = "sync";

export type SyncRecord = { version: number; lastSyncAt: number | null; pages: number; failed: number; syncToken: string | null };

export const EMPTY_SYNC: SyncRecord = { version: SYNC_VERSION, lastSyncAt: null, pages: 0, failed: 0, syncToken: null };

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
  putPages(entries: [number, PagePayload][]): Promise<boolean>;
  putVerses(entries: [string, number][]): Promise<boolean>;
};

export const indexedDbSyncStore: SyncStore = {
  readSync: () => getRecord<SyncRecord>(STORE_META, SYNC_RECORD_KEY),
  writeSync: (record) => putRecord(STORE_META, SYNC_RECORD_KEY, record),
  putPages: (entries) => putPages(entries),
  putVerses: (entries) => putRecords(STORE_VERSES, entries),
};

export type SyncClient = {
  requestSession: () => Promise<ContentSyncSession>;
  syncPages: typeof syncPages;
  fetchSnapshot: typeof fetchSnapshot;
};

export const contentSyncClient: SyncClient = { requestSession: () => requestSession(), syncPages, fetchSnapshot };

// The verse→page index the reader needs to jump to an ayah without a lookup
// call. Built from the pages as they land, so it costs nothing extra.
export function collectVerses(index: Record<string, number>, page: number, payload: PagePayload) {
  const verses = payload?.verses;
  if (!Array.isArray(verses)) return;
  for (const verse of verses) {
    if (typeof verse?.verse_key !== "string") continue;
    const pageNumber = typeof verse.page_number === "number" ? verse.page_number : page;
    index[verse.verse_key] = pageNumber;
  }
}

export type SyncOptions = {
  store?: SyncStore;
  client?: SyncClient;
  onProgress?: (progress: SyncProgress) => void;
  signal?: AbortSignal;
  now?: () => number;
  // A refresh asks the Content Sync API for what changed since the stored token;
  // with no token it bootstraps from scratch.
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
  const client = options.client ?? contentSyncClient;
  const now = options.now ?? (() => Date.now());
  const previous = (await store.readSync()) ?? EMPTY_SYNC;
  let failed = 0;
  const report = (phase: SyncPhase, done: number) => options.onProgress?.({ phase, done, total: SYNC_TOTAL_PAGES, failed });

  report("pages", 0);
  const session = await client.requestSession();
  const { mutations, nextSyncToken } = await client.syncPages(session, { syncToken: previous.syncToken, signal: options.signal });
  if (options.signal?.aborted) throw new SyncAborted();

  // A snapshot is a full copy of one resource; the Mushaf one is what the reader
  // needs. The other resources in the filter carry the canonical text.
  const snapshotUrls = mutations
    .filter((mutation) => mutation.snapshot_url && (mutation.type === "RESOURCE_CREATE" || mutation.type === "RESOURCE_INVALIDATE"))
    .filter((mutation) => !mutation.resource_group || mutation.resource_group === "mushafs")
    .map((mutation) => mutation.snapshot_url as string);

  let built: Map<number, PagePayload> | null = null;
  for (const url of snapshotUrls) {
    const records = await client.fetchSnapshot(session, url, options.signal);
    const pages = pagesFromSnapshot(records);
    if (pages.size > 0) built = pages;
  }

  if (!built) {
    // Nothing changed for the Mushaf: the copy on the device is still current.
    if (previous.pages > 0) {
      const record: SyncRecord = { ...previous, version: SYNC_VERSION, lastSyncAt: now(), syncToken: nextSyncToken ?? previous.syncToken };
      await store.writeSync(record);
      report("done", previous.pages);
      return record;
    }
    throw new Error("the sync returned no Mushaf snapshot");
  }

  const entries = [...built.entries()];
  const stored = await store.putPages(entries);
  if (!stored) failed = entries.length;

  const verseIndex: Record<string, number> = {};
  for (const [page, payload] of entries) collectVerses(verseIndex, page, payload);
  report("index", entries.length);
  const indexEntries = Object.entries(verseIndex);
  if (indexEntries.length) await store.putVerses(indexEntries);

  const record: SyncRecord = {
    version: SYNC_VERSION,
    lastSyncAt: failed === 0 ? now() : previous.lastSyncAt,
    pages: failed === 0 ? entries.length : previous.pages,
    failed,
    syncToken: nextSyncToken ?? previous.syncToken,
  };
  await store.writeSync(record);
  report("done", entries.length);
  return record;
}

export async function readSyncRecord(store: SyncStore = indexedDbSyncStore): Promise<SyncRecord> {
  return (await store.readSync()) ?? EMPTY_SYNC;
}
