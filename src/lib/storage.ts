const STORAGE_VERSION = "v1";

export type LastRead = {
  verseKey: string;
  page: number;
  updatedAt: string;
};

export type Bookmark = { verseKey: string; page: number; note?: string; createdAt: string };
export type AppExport = { version: 1; exportedAt: string; lastRead: LastRead | null; bookmarks: Bookmark[]; settings: PrayerSettings; azkarProgress: AzkarProgress };

export type PrayerLocation = {
  name: string;
  latitude: number;
  longitude: number;
  timezone: string;
};

export type PrayerName = "fajr" | "dhuhr" | "asr" | "maghrib" | "isha";
export type PrayerSettings = {
  location: PrayerLocation;
  calcMethod: "Egyptian" | "MuslimWorldLeague" | "UmmAlQura" | "Karachi" | "NorthAmerica";
  asrSchool: "Shafi" | "Hanafi";
  highLatitudeRule: "MiddleOfTheNight" | "SeventhOfTheNight" | "TwilightAngle";
  adjustments: Record<PrayerName, number>;
  reciterId: string;
  tafsirId: string;
  theme: "light" | "dark";
  fontSize: number;
};

export const defaultSettings: PrayerSettings = {
  location: {
    name: "القاهرة، مصر",
    latitude: 30.0444,
    longitude: 31.2357,
    timezone: "Africa/Cairo",
  },
  calcMethod: "Egyptian",
  asrSchool: "Shafi",
  highLatitudeRule: "MiddleOfTheNight",
  adjustments: { fajr: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 },
  reciterId: "1",
  tafsirId: "muyassar",
  theme: "light",
  fontSize: 100,
};

const keys = {
  lastRead: `sakina:${STORAGE_VERSION}:lastRead`,
  settings: `sakina:${STORAGE_VERSION}:settings`,
  azkarProgress: `sakina:${STORAGE_VERSION}:azkarProgress`,
  bookmarks: `sakina:${STORAGE_VERSION}:bookmarks`,
};

function readJson<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function getLastRead(): LastRead | null {
  const value = readJson<LastRead>(keys.lastRead);
  if (
    !value ||
    typeof value.verseKey !== "string" ||
    !/^\d{1,3}:\d{1,3}$/.test(value.verseKey) ||
    typeof value.page !== "number"
  ) {
    return null;
  }
  return value;
}

export function getBookmarks(): Bookmark[] {
  const value = readJson<Bookmark[]>(keys.bookmarks);
  return Array.isArray(value) ? value.filter((item) => typeof item.verseKey === "string" && /^\d{1,3}:\d{1,3}$/.test(item.verseKey) && Number.isInteger(item.page) && item.page >= 1 && item.page <= 604) : [];
}

export function saveBookmark(value: Bookmark) {
  const next = getBookmarks().filter((item) => item.verseKey !== value.verseKey);
  next.unshift(value);
  writeJson(keys.bookmarks, next);
}

export function removeBookmark(verseKey: string) {
  writeJson(keys.bookmarks, getBookmarks().filter((item) => item.verseKey !== verseKey));
}

function writeJson(key: string, value: unknown) {
  if (typeof window === "undefined") return;
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* Storage may be unavailable. */ }
}

export function saveLastRead(value: LastRead) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(keys.lastRead, JSON.stringify(value));
    window.dispatchEvent(new Event("sakina:last-read-updated"));
  } catch {
    // Storage can be unavailable in private browsing or after its quota is reached.
  }
}

export function getSettings(): PrayerSettings {
  const value = readJson<Partial<PrayerSettings>>(keys.settings);
  return {
    ...defaultSettings,
    ...value,
    location: { ...defaultSettings.location, ...value?.location },
    adjustments: { ...defaultSettings.adjustments, ...value?.adjustments },
  };
}

export function updateSettings(patch: Partial<PrayerSettings>) {
  if (typeof window === "undefined") return;
  try {
    const current = getSettings();
    window.localStorage.setItem(keys.settings, JSON.stringify({
      ...current,
      ...patch,
      location: { ...current.location, ...patch.location },
      adjustments: { ...current.adjustments, ...patch.adjustments },
    }));
    window.dispatchEvent(new Event("sakina:settings-updated"));
  } catch {
    // Settings still work for this session when storage is unavailable.
  }
}

export function getSavedTheme(): "light" | "dark" {
  return getSettings().theme;
}

export function saveTheme(value: "light" | "dark") {
  updateSettings({ theme: value });
}

export type AzkarProgress = Record<string, { date: string; remaining: number[] }>;

export function getAzkarProgress(): AzkarProgress {
  return readJson<AzkarProgress>(keys.azkarProgress) ?? {};
}

export function saveAzkarProgress(value: AzkarProgress) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(keys.azkarProgress, JSON.stringify(value));
  } catch {
    // The current count remains usable for this session if storage is unavailable.
  }
}

export function exportAppData(): AppExport {
  return { version: 1, exportedAt: new Date().toISOString(), lastRead: getLastRead(), bookmarks: getBookmarks(), settings: getSettings(), azkarProgress: getAzkarProgress() };
}

export function importAppData(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<AppExport>;
  if (data.version !== 1 || !Array.isArray(data.bookmarks) || !data.settings || typeof data.settings !== "object" || !data.azkarProgress || typeof data.azkarProgress !== "object") return false;
  if (data.lastRead && (typeof data.lastRead.verseKey !== "string" || !/^\d{1,3}:\d{1,3}$/.test(data.lastRead.verseKey) || !Number.isInteger(data.lastRead.page) || data.lastRead.page < 1 || data.lastRead.page > 604)) return false;
  if (data.lastRead) saveLastRead(data.lastRead);
  writeJson(keys.bookmarks, data.bookmarks.filter((item) => item && typeof item.verseKey === "string" && /^\d{1,3}:\d{1,3}$/.test(item.verseKey) && Number.isInteger(item.page) && item.page >= 1 && item.page <= 604));
  updateSettings(data.settings);
  saveAzkarProgress(data.azkarProgress);
  return true;
}

export function resetAppData() {
  if (typeof window === "undefined") return;
  Object.values(keys).forEach((key) => window.localStorage.removeItem(key));
  window.dispatchEvent(new Event("sakina:settings-updated"));
  window.dispatchEvent(new Event("sakina:last-read-updated"));
}
