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

// A namespace keeps a second mushaf's pages apart from the first's: the same
// page number is a different page in Warsh, and each store keeps its own index
// so one reading mode cannot evict the other's pages.
function pageKey(page: number, namespace = "") {
  return `${PAGE_KEY}${namespace}${page}`;
}

function indexKey(namespace = "") {
  return namespace ? `${INDEX_KEY}:${namespace}` : INDEX_KEY;
}

function isQuotaError(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const name = (error as { name?: string }).name ?? "";
  const code = (error as { code?: number }).code;
  return name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED" || code === 22 || code === 1014;
}

// Pages held in the cache, oldest first. Falls back to scanning the store when
// the index is missing, which also adopts pages written before the cap existed.
export function cachedPages(store: CacheStore, namespace = ""): number[] {
  try {
    const raw = store.getItem(indexKey(namespace));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.filter((item): item is number => typeof item === "number" && Number.isFinite(item));
    }
  } catch { /* fall through to the scan */ }
  const found: number[] = [];
  if (typeof store.key === "function" && typeof store.length === "number") {
    for (let index = 0; index < store.length; index += 1) {
      const key = store.key(index);
      const prefix = `${PAGE_KEY}${namespace}`;
      if (!key?.startsWith(prefix)) continue;
      const page = Number(key.slice(prefix.length));
      if (Number.isFinite(page)) found.push(page);
    }
  }
  return found;
}

function writeIndex(store: CacheStore, pages: number[], namespace = "") {
  try { store.setItem(indexKey(namespace), JSON.stringify(pages)); } catch { /* the index is best effort */ }
}

function dropPages(store: CacheStore, pages: number[], namespace = "") {
  for (const page of pages) {
    try { store.removeItem(pageKey(page, namespace)); } catch { /* nothing else to do */ }
  }
}

function remember(store: CacheStore, page: number, cap: number, namespace = "") {
  const index = cachedPages(store, namespace).filter((item) => item !== page);
  index.push(page);
  const overflow = index.length - cap;
  if (overflow > 0) dropPages(store, index.splice(0, overflow), namespace);
  writeIndex(store, index, namespace);
}

// Throws only when the stored JSON cannot be parsed; the caller shows its own
// message for that case. A missing page returns null.
export function readCachedPage<T>(store: CacheStore, page: number, namespace = ""): T | null {
  const raw = store.getItem(pageKey(page, namespace));
  if (!raw) return null;
  return JSON.parse(raw) as T;
}

export function storeCachedPage(store: CacheStore, page: number, data: unknown, cap = PAGE_CACHE_CAP, namespace = ""): boolean {
  try {
    store.setItem(pageKey(page, namespace), JSON.stringify(data));
    remember(store, page, cap, namespace);
    return true;
  } catch (error) {
    if (!isQuotaError(error)) return false;
    const older = cachedPages(store, namespace).filter((item) => item !== page);
    if (!older.length) return false;
    dropPages(store, older.splice(0, Math.max(1, Math.ceil(older.length / 2))), namespace);
    writeIndex(store, older, namespace);
    try {
      store.setItem(pageKey(page, namespace), JSON.stringify(data));
      remember(store, page, cap, namespace);
      return true;
    } catch {
      return false;
    }
  }
}
