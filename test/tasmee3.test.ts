import { beforeEach, describe, expect, it, vi } from "vitest";
import { getLocalVerses } from "../src/lib/arabic-search";
import {
  getTasmee3Mistakes,
  getTasmee3Selection,
  saveTasmee3Mistakes,
  saveTasmee3Selection,
} from "../src/lib/storage";

class MemoryStorage {
  private map = new Map<string, string>();
  get length() { return this.map.size; }
  key(index: number) { return Array.from(this.map.keys())[index] ?? null; }
  getItem(key: string) { return this.map.has(key) ? this.map.get(key)! : null; }
  setItem(key: string, value: string) { this.map.set(key, String(value)); }
  removeItem(key: string) { this.map.delete(key); }
  clear() { this.map.clear(); }
}

let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  (globalThis as unknown as Record<string, unknown>).window = {
    localStorage: storage,
    dispatchEvent: () => true,
  };
});

describe("tasmee3 collected mistakes storage", () => {
  it("round-trips mistakes sorted by surah and ayah", () => {
    saveTasmee3Mistakes([
      { verseKey: "112:2", text: "ٱللَّهُ ٱلصَّمَدُ", count: 3, lastMarkedAt: "2026-12-24T00:00:00.000Z" },
      { verseKey: "1:5", text: "إِيَّاكَ نَعْبُدُ", count: 1, lastMarkedAt: "2026-12-24T00:00:00.000Z" },
    ]);
    expect(getTasmee3Mistakes().map((item) => item.verseKey)).toEqual(["1:5", "112:2"]);
    expect(getTasmee3Mistakes()[1].count).toBe(3);
  });

  it("drops malformed records and merges duplicates instead of breaking", () => {
    storage.setItem("sakina:v1:tasmee3Mistakes", JSON.stringify([
      { verseKey: "2:255", text: "ٱللَّهُ لَآ إِلَٰهَ إِلَّا هُوَ", count: 2, lastMarkedAt: "" },
      { verseKey: "2:255", text: "ٱللَّهُ لَآ إِلَٰهَ إِلَّا هُوَ", count: 1, lastMarkedAt: "" },
      { verseKey: "999:1", text: "x", count: 1, lastMarkedAt: "" },
      { verseKey: "2:300", text: "x", count: 1, lastMarkedAt: "" },
      { verseKey: "not-a-verse", text: "x", count: 1, lastMarkedAt: "" },
      { verseKey: "3:1", text: "   ", count: 1, lastMarkedAt: "" },
      "junk",
      null,
    ]));
    const mistakes = getTasmee3Mistakes();
    expect(mistakes).toHaveLength(1);
    expect(mistakes[0]).toMatchObject({ verseKey: "2:255", count: 3 });
  });

  it("returns an empty list for unreadable storage", () => {
    storage.setItem("sakina:v1:tasmee3Mistakes", "{not json");
    expect(getTasmee3Mistakes()).toEqual([]);
  });
});

describe("tasmee3 selection storage", () => {
  it("round-trips a valid range and rejects an invalid one", () => {
    saveTasmee3Selection({ surah: 18, fromAyah: 1, toAyah: 10 });
    expect(getTasmee3Selection()).toEqual({ surah: 18, fromAyah: 1, toAyah: 10 });

    storage.setItem("sakina:v1:tasmee3Selection", JSON.stringify({ surah: 18, fromAyah: 10, toAyah: 1 }));
    expect(getTasmee3Selection()).toBeNull();
    storage.setItem("sakina:v1:tasmee3Selection", JSON.stringify({ surah: 200, fromAyah: 1, toAyah: 1 }));
    expect(getTasmee3Selection()).toBeNull();
  });
});

describe("getLocalVerses", () => {
  it("returns the requested range in order and nothing for a bad range", async () => {
    const snapshot = {
      quran: [
        { chapter: 112, verse: 1, text: "قُلۡ هُوَ ٱللَّهُ أَحَدٌ" },
        { chapter: 112, verse: 2, text: "ٱللَّهُ ٱلصَّمَدُ" },
        { chapter: 112, verse: 3, text: "لَمۡ يَلِدۡ وَلَمۡ يُولَدۡ" },
        { chapter: 112, verse: 4, text: "وَلَمۡ يَكُن لَّهُۥ كُفُوًا أَحَدُۢ" },
      ],
    };
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => snapshot })));

    const verses = await getLocalVerses(112, 2, 3);
    expect(verses.map((verse) => verse.verse)).toEqual([2, 3]);
    expect(verses[0].text).toBe("ٱللَّهُ ٱلصَّمَدُ");
    expect(await getLocalVerses(112, 3, 2)).toEqual([]);
    expect(await getLocalVerses(115, 1, 1)).toEqual([]);
    vi.unstubAllGlobals();
  });
});
