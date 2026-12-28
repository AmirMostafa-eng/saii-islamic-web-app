import { beforeEach, describe, expect, it } from "vitest";
import { defaultSettings, exportAppData, getSettings, importAppData, updateSettings, type AppExport, type PrayerSettings } from "../src/lib/storage";
import { localPrayerDay } from "../src/lib/prayer-times";

class MemoryStorage {
  private map = new Map<string, string>();
  get length() { return this.map.size; }
  key(index: number) { return Array.from(this.map.keys())[index] ?? null; }
  getItem(key: string) { return this.map.has(key) ? this.map.get(key)! : null; }
  setItem(key: string, value: string) { this.map.set(key, String(value)); }
  removeItem(key: string) { this.map.delete(key); }
  clear() { this.map.clear(); }
}

const settingsKey = "sakina:v1:settings";
let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  (globalThis as unknown as Record<string, unknown>).window = {
    localStorage: storage,
    dispatchEvent: () => true,
  };
});

const backup = (settings: unknown): AppExport => ({
  version: 1,
  exportedAt: "2026-12-07T00:00:00.000Z",
  lastRead: { verseKey: "2:255", page: 42, riwayah: "hafs", updatedAt: "2026-12-01T00:00:00.000Z" },
  bookmarks: [{ verseKey: "18:10", page: 296, riwayah: "hafs", createdAt: "2026-12-01T00:00:00.000Z" }],
  settings: settings as PrayerSettings,
  azkarProgress: { "2026-12-07": { date: "2026-12-07", remaining: [1, 2] } },
});

const validSettings: PrayerSettings = {
  location: { name: "الإسكندرية، مصر", latitude: 31.2001, longitude: 29.9187, timezone: "Africa/Cairo" },
  calcMethod: "Karachi",
  asrSchool: "Hanafi",
  highLatitudeRule: "TwilightAngle",
  reciterId: "7",
  warshReciterId: "263",
  tafsirId: "muyassar",
  riwayah: "warsh",
  theme: "dark",
  fontSize: 120,
};

const prayerDayWorks = () => {
  const settings = getSettings();
  const day = localPrayerDay(settings.location, settings, "2026-12-07");
  return day.entries.length;
};

describe("settings validation", () => {
  it("imports a valid backup unchanged", () => {
    expect(importAppData(backup(validSettings))).toBe(true);
    expect(getSettings()).toEqual(validSettings);
    expect(prayerDayWorks()).toBe(6);
  });

  it("round-trips an exported file", () => {
    updateSettings(validSettings);
    const exported = exportAppData();
    expect(importAppData(JSON.parse(JSON.stringify(exported)))).toBe(true);
    expect(getSettings()).toEqual(validSettings);
  });

  it("falls back to the default for an unknown calcMethod and keeps the other fields", () => {
    expect(importAppData(backup({ ...validSettings, calcMethod: "Bogus" }))).toBe(true);
    const settings = getSettings();
    expect(settings.calcMethod).toBe(defaultSettings.calcMethod);
    expect(settings.asrSchool).toBe("Hanafi");
    expect(settings.fontSize).toBe(120);
    expect(settings.location).toEqual(validSettings.location);
    expect(prayerDayWorks()).toBe(6);
  });

  it("validates every enum the settings type declares", () => {
    expect(importAppData(backup({ ...validSettings, asrSchool: "Hanbali", highLatitudeRule: "None", theme: "sepia" }))).toBe(true);
    const settings = getSettings();
    expect(settings.asrSchool).toBe(defaultSettings.asrSchool);
    expect(settings.highLatitudeRule).toBe(defaultSettings.highLatitudeRule);
    expect(settings.theme).toBe(defaultSettings.theme);
    expect(settings.calcMethod).toBe("Karachi");
    expect(prayerDayWorks()).toBe(6);
  });

  it("survives missing, null and wrong-typed fields", () => {
    expect(importAppData(backup({}))).toBe(true);
    expect(getSettings()).toEqual(defaultSettings);

    storage.setItem(settingsKey, JSON.stringify({ calcMethod: null, location: null, fontSize: "big", reciterId: 42, asrSchool: [], theme: {} }));
    expect(() => getSettings()).not.toThrow();
    expect(getSettings()).toEqual(defaultSettings);
    expect(prayerDayWorks()).toBe(6);

    storage.setItem(settingsKey, JSON.stringify({ location: { name: 7, latitude: "north", longitude: null, timezone: 5 }, highLatitudeRule: null }));
    expect(() => getSettings()).not.toThrow();
    expect(getSettings().location).toEqual(defaultSettings.location);
    expect(prayerDayWorks()).toBe(6);
  });

  it("keeps a hand-edited store from crashing on a bad zone or an out-of-range coordinate", () => {
    storage.setItem(settingsKey, JSON.stringify({ calcMethod: "Nope", location: { timezone: "Mars/Olympus", latitude: 500, longitude: -999 } }));
    const settings = getSettings();
    expect(settings.calcMethod).toBe(defaultSettings.calcMethod);
    expect(settings.location.timezone).toBe(defaultSettings.location.timezone);
    expect(settings.location.latitude).toBe(defaultSettings.location.latitude);
    expect(settings.location.longitude).toBe(defaultSettings.location.longitude);
    expect(() => new Intl.DateTimeFormat("ar-EG", { timeZone: settings.location.timezone }).format(new Date())).not.toThrow();
    expect(prayerDayWorks()).toBe(6);
  });

  it("stores the default instead of an invalid value on update", () => {
    updateSettings({ calcMethod: "Bogus" as PrayerSettings["calcMethod"] });
    expect(getSettings().calcMethod).toBe(defaultSettings.calcMethod);
    expect(JSON.parse(storage.getItem(settingsKey)!).calcMethod).toBe(defaultSettings.calcMethod);
  });

  it("keeps a valid update exactly as given", () => {
    updateSettings({ fontSize: 135, theme: "dark", asrSchool: "Hanafi" });
    const settings = getSettings();
    expect(settings.fontSize).toBe(135);
    expect(settings.theme).toBe("dark");
    expect(settings.asrSchool).toBe("Hanafi");
    expect(settings.location).toEqual(defaultSettings.location);
  });
});
