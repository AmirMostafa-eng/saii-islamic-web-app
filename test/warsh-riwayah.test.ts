import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { getBookmarks, getLastRead, importAppData, removeBookmark, saveBookmark, saveLastRead } from "../src/lib/storage";
import { splitAyah, warshAudioUrl, warshFamily, warshPageOfVerse } from "../src/lib/warsh";

class MemoryStorage {
  private map = new Map<string, string>();
  get length() { return this.map.size; }
  key(index: number) { return Array.from(this.map.keys())[index] ?? null; }
  getItem(key: string) { return this.map.has(key) ? this.map.get(key)! : null; }
  setItem(key: string, value: string) { this.map.set(key, String(value)); }
  removeItem(key: string) { this.map.delete(key); }
}

const lastReadKey = "sakina:v1:lastRead";
const bookmarksKey = "sakina:v1:bookmarks";
let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  (globalThis as unknown as Record<string, unknown>).window = { localStorage: storage, dispatchEvent: () => true };
});

describe("reading positions carry their riwayah", () => {
  it("saves and returns the riwayah with the position", () => {
    saveLastRead({ verseKey: "2:255", page: 42, riwayah: "warsh", updatedAt: "2026-12-28T00:00:00.000Z" });
    expect(getLastRead()).toMatchObject({ verseKey: "2:255", page: 42, riwayah: "warsh" });
  });

  it("reads a position saved before the riwayah existed as Hafs", () => {
    storage.setItem(lastReadKey, JSON.stringify({ verseKey: "2:255", page: 42, updatedAt: "2026-12-01T00:00:00.000Z" }));
    expect(getLastRead()).toMatchObject({ page: 42, riwayah: "hafs" });
  });

  it("keeps the same ayah number in the two riwayahs as two separate bookmarks", () => {
    saveBookmark({ verseKey: "2:255", page: 42, riwayah: "hafs", createdAt: "2026-12-01T00:00:00.000Z" });
    saveBookmark({ verseKey: "2:255", page: 38, riwayah: "warsh", createdAt: "2026-12-02T00:00:00.000Z" });
    expect(getBookmarks()).toHaveLength(2);
    removeBookmark("2:255", "warsh");
    expect(getBookmarks()).toMatchObject([{ verseKey: "2:255", page: 42, riwayah: "hafs" }]);
  });

  it("reads bookmarks saved before the riwayah existed as Hafs", () => {
    storage.setItem(bookmarksKey, JSON.stringify([{ verseKey: "18:10", page: 296, createdAt: "2026-12-01T00:00:00.000Z" }]));
    expect(getBookmarks()).toMatchObject([{ verseKey: "18:10", riwayah: "hafs" }]);
  });

  it("imports a backup written before the riwayah existed", () => {
    const imported = importAppData({
      version: 1,
      exportedAt: "2026-12-01T00:00:00.000Z",
      lastRead: { verseKey: "2:255", page: 42, updatedAt: "2026-12-01T00:00:00.000Z" },
      bookmarks: [{ verseKey: "18:10", page: 296, createdAt: "2026-12-01T00:00:00.000Z" }],
      settings: { location: { name: "القاهرة، مصر", latitude: 30.0444, longitude: 31.2357, timezone: "Africa/Cairo" }, calcMethod: "Egyptian", asrSchool: "Shafi", highLatitudeRule: "MiddleOfTheNight", reciterId: "1", tafsirId: "muyassar", theme: "light", fontSize: 100 },
      azkarProgress: {},
    });
    expect(imported).toBe(true);
    expect(getLastRead()?.riwayah).toBe("hafs");
    expect(getBookmarks()[0]?.riwayah).toBe("hafs");
  });
});

describe("Warsh helpers", () => {
  it("names the range fonts the way the bundle does", () => {
    expect(warshFamily(1)).toBe("QCF4_Warsh_01_W");
    expect(warshFamily(51)).toBe("QCF4_Warsh_51_W");
  });

  it("builds a per-ayah audio url in the Warsh numbering", () => {
    expect(warshAudioUrl("262", "2:285")).toBe("https://files.quranpedia.net/recitations/262/002285.mp3");
  });

  it("draws the ayah-number mark as its own glyph", () => {
    expect(splitAyah({ x: "\uF4E8\uF4EA\uF4EB" })).toEqual({ words: "\uF4E8 \uF4EA", mark: "\uF4EB" });
  });

  it("finds the page of an ayah from the page starts", () => {
    const starts = ["1:1", "2:1", "2:5", "2:10"];
    expect(warshPageOfVerse(starts, "1:1")).toBe(1);
    expect(warshPageOfVerse(starts, "1:7")).toBe(1);
    expect(warshPageOfVerse(starts, "2:1")).toBe(2);
    expect(warshPageOfVerse(starts, "2:4")).toBe(2);
    expect(warshPageOfVerse(starts, "2:5")).toBe(3);
    expect(warshPageOfVerse(starts, "2:9")).toBe(3);
    expect(warshPageOfVerse(starts, "2:10")).toBe(4);
  });
});

describe("Warsh page data", () => {
  const dir = join(process.cwd(), "public/data/warsh");
  const surahs: Array<{ number: number; verses_count: number; pages: [number, number] }> = JSON.parse(readFileSync(join(dir, "surahs.json"), "utf8"));
  const starts: string[] = JSON.parse(readFileSync(join(dir, "page-starts.json"), "utf8"));
  const files = readdirSync(join(dir, "pages"));

  it("holds the whole Warsh mushaf: 604 pages and 6214 ayat", () => {
    expect(surahs).toHaveLength(114);
    expect(surahs.reduce((total, surah) => total + surah.verses_count, 0)).toBe(6214);
    expect(files).toHaveLength(604);
    expect(starts).toHaveLength(604);
    expect(starts[0]).toBe("1:1");
  });

  it("numbers the surahs the Warsh way, not the Hafs way", () => {
    // An-Nahl is 128 ayat in Warsh and 127 in Hafs.
    expect(surahs[15]).toMatchObject({ number: 16, verses_count: 128 });
    expect(surahs[1]).toMatchObject({ number: 2, verses_count: 285 });
  });

  it("puts every ayah on exactly one page, with its glyphs and its font range", () => {
    const keys = new Set<string>();
    const perSurah = new Map<number, number>();
    let total = 0;
    for (let page = 1; page <= 604; page += 1) {
      const data: { p: number; a: Array<{ k: string; f: number; x: string; t: string }> } = JSON.parse(readFileSync(join(dir, "pages", `${String(page).padStart(3, "0")}.json`), "utf8"));
      expect(data.p).toBe(page);
      expect(data.a.length).toBeGreaterThan(0);
      expect(data.a[0].k).toBe(starts[page - 1]);
      for (const entry of data.a) {
        expect(entry.k).toMatch(/^\d{1,3}:\d{1,3}$/);
        expect(entry.f).toBeGreaterThanOrEqual(1);
        expect(entry.f).toBeLessThanOrEqual(51);
        expect(Array.from(entry.x).length).toBeGreaterThan(1);
        expect(entry.t.length).toBeGreaterThan(0);
        expect(keys.has(entry.k)).toBe(false);
        keys.add(entry.k);
        const surah = Number(entry.k.split(":")[0]);
        perSurah.set(surah, (perSurah.get(surah) ?? 0) + 1);
        total += 1;
      }
    }
    expect(total).toBe(6214);
    expect(keys.size).toBe(6214);
    for (const surah of surahs) expect(perSurah.get(surah.number)).toBe(surah.verses_count);
  });
});
