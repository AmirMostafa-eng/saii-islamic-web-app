import { describe, expect, it } from "vitest";
import { PAGE_CACHE_CAP, cachedPages, readCachedPage, storeCachedPage, type CacheStore } from "../src/lib/quran-page-cache";

// A localStorage stand-in with a byte quota, so the quota path can be exercised
// without a browser.
class MemoryStore implements CacheStore {
  private map = new Map<string, string>();
  constructor(private quota = Number.POSITIVE_INFINITY) {}
  get length() { return this.map.size; }
  key(index: number) { return Array.from(this.map.keys())[index] ?? null; }
  getItem(key: string) { return this.map.has(key) ? this.map.get(key)! : null; }
  removeItem(key: string) { this.map.delete(key); }
  setItem(key: string, value: string) {
    let used = key.length + value.length;
    for (const [storedKey, storedValue] of this.map) {
      if (storedKey !== key) used += storedKey.length + storedValue.length;
    }
    if (used > this.quota) {
      const error = new Error("quota exceeded");
      error.name = "QuotaExceededError";
      throw error;
    }
    this.map.set(key, value);
  }
  pages() { return this.map.size; }
}

const payload = (page: number) => ({ source: "test", verses: [{ verse_key: `2:${page}`, verse_number: page, page_number: page, words: [{ text_uthmani: "ٱللَّه", line_number: 1, char_type_name: "word" }] }] });

describe("Quran page cache", () => {
  it("keeps the most recent pages and evicts the oldest once past the cap", () => {
    const store = new MemoryStore();
    for (let page = 1; page <= PAGE_CACHE_CAP + 8; page += 1) {
      expect(storeCachedPage(store, page, payload(page))).toBe(true);
    }
    const kept = cachedPages(store);
    expect(kept).toHaveLength(PAGE_CACHE_CAP);
    expect(kept).toEqual(Array.from({ length: PAGE_CACHE_CAP }, (_, index) => index + 9));
    expect(readCachedPage(store, 1)).toBeNull();
    expect(readCachedPage<{ verses: Array<{ page_number: number }> }>(store, 20)?.verses[0].page_number).toBe(20);
  });

  it("treats a quota error as its own case: evicts older pages, retries, and never throws", () => {
    const onePage = JSON.stringify(payload(1)).length + "sakina:v1:quranPage:1".length;
    // Room for roughly three pages plus the index, so the fourth write hits the quota.
    const store = new MemoryStore(onePage * 3 + 200);
    const results: boolean[] = [];
    for (let page = 1; page <= 8; page += 1) {
      results.push(storeCachedPage(store, page, payload(page)));
    }
    expect(results.every((stored) => stored)).toBe(true);
    // The newest page survived the eviction that made room for it.
    expect(readCachedPage(store, 8)).not.toBeNull();
    expect(cachedPages(store).length).toBeLessThanOrEqual(PAGE_CACHE_CAP);
    // Nothing older than the evicted window is still claimed by the index.
    for (const page of cachedPages(store)) expect(readCachedPage(store, page)).not.toBeNull();
  });

  it("reports failure without throwing for a non-quota error", () => {
    const store: CacheStore = {
      getItem: () => null,
      setItem: () => { throw new Error("storage disabled"); },
      removeItem: () => undefined,
    };
    expect(() => storeCachedPage(store, 3, payload(3))).not.toThrow();
    expect(storeCachedPage(store, 3, payload(3))).toBe(false);
  });

  it("adopts pages cached before the index existed", () => {
    const store = new MemoryStore();
    store.setItem("sakina:v1:quranPage:5", JSON.stringify(payload(5)));
    store.setItem("sakina:v1:quranPage:6", JSON.stringify(payload(6)));
    expect(cachedPages(store).sort()).toEqual([5, 6]);
    storeCachedPage(store, 7, payload(7));
    expect(cachedPages(store)).toEqual([5, 6, 7]);
  });

  it("distinguishes a missing page from an unreadable one", () => {
    const store = new MemoryStore();
    expect(readCachedPage(store, 2)).toBeNull();
    store.setItem("sakina:v1:quranPage:2", "{not json");
    expect(() => readCachedPage(store, 2)).toThrow();
  });
});
