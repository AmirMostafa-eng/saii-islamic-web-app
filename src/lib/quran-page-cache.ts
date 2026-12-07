// Page cache for the Quran reader.
//
// Pages are kept in localStorage so a page can be shown again offline, but the
// store is capped: the most recent pages stay, the oldest are dropped first, so
// a long reading session cannot grow until the browser quota fails. A write
// that does hit the quota evicts older pages and retries once. Nothing in here
// throws at the caller: a cache miss is not a page error.

// 50 pages is about 700 KB at roughly 14 KB a page, well inside the usual 5 MB
// origin budget, and covers a long reading session without touching the quota.
export const PAGE_CACHE_CAP = 50;

const PAGE_KEY = "sakina:v1:quranPage:";
const INDEX_KEY = "sakina:v1:quranPageIndex";

export type CacheStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  readonly length?: number;
  key?(index: number): string | null;
};

function pageKey(page: number) {
  return `${PAGE_KEY}${page}`;
}

function isQuotaError(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const name = (error as { name?: string }).name ?? "";
  const code = (error as { code?: number }).code;
  return name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED" || code === 22 || code === 1014;
}

// Pages held in the cache, oldest first. Falls back to scanning the store when
// the index is missing, which also adopts pages written before the cap existed.
export function cachedPages(store: CacheStore): number[] {
  try {
    const raw = store.getItem(INDEX_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.filter((item): item is number => typeof item === "number" && Number.isFinite(item));
    }
  } catch { /* fall through to the scan */ }
  const found: number[] = [];
  if (typeof store.key === "function" && typeof store.length === "number") {
    for (let index = 0; index < store.length; index += 1) {
      const key = store.key(index);
      if (!key?.startsWith(PAGE_KEY)) continue;
      const page = Number(key.slice(PAGE_KEY.length));
      if (Number.isFinite(page)) found.push(page);
    }
  }
  return found;
}

function writeIndex(store: CacheStore, pages: number[]) {
  try { store.setItem(INDEX_KEY, JSON.stringify(pages)); } catch { /* the index is best effort */ }
}

function dropPages(store: CacheStore, pages: number[]) {
  for (const page of pages) {
    try { store.removeItem(pageKey(page)); } catch { /* nothing else to do */ }
  }
}

function remember(store: CacheStore, page: number, cap: number) {
  const index = cachedPages(store).filter((item) => item !== page);
  index.push(page);
  const overflow = index.length - cap;
  if (overflow > 0) dropPages(store, index.splice(0, overflow));
  writeIndex(store, index);
}

// Throws only when the stored JSON cannot be parsed; the caller shows its own
// message for that case. A missing page returns null.
export function readCachedPage<T>(store: CacheStore, page: number): T | null {
  const raw = store.getItem(pageKey(page));
  if (!raw) return null;
  return JSON.parse(raw) as T;
}

export function storeCachedPage(store: CacheStore, page: number, data: unknown, cap = PAGE_CACHE_CAP): boolean {
  try {
    store.setItem(pageKey(page), JSON.stringify(data));
    remember(store, page, cap);
    return true;
  } catch (error) {
    if (!isQuotaError(error)) return false;
    const older = cachedPages(store).filter((item) => item !== page);
    if (!older.length) return false;
    dropPages(store, older.splice(0, Math.max(1, Math.ceil(older.length / 2))));
    writeIndex(store, older);
    try {
      store.setItem(pageKey(page), JSON.stringify(data));
      remember(store, page, cap);
      return true;
    } catch {
      return false;
    }
  }
}
