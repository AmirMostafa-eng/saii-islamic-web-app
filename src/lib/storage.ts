import { asRiwayah, type Riwayah } from "@/lib/riwayah";

const STORAGE_VERSION = "v1";

// riwayah is part of the key: 2:255 in Warsh is not the ayah that 2:255 names in
// Hafs, and the two mushafs divide their pages differently.
export type LastRead = {
  verseKey: string;
  page: number;
  riwayah: Riwayah;
  updatedAt: string;
};

export type Bookmark = { verseKey: string; page: number; riwayah: Riwayah; note?: string; createdAt: string };
export type AppExport = { version: 1; exportedAt: string; lastRead: LastRead | null; bookmarks: Bookmark[]; settings: PrayerSettings; azkarProgress: AzkarProgress };

export type PrayerLocation = {
  name: string;
  latitude: number;
  longitude: number;
  timezone: string;
};

export type PrayerSettings = {
  location: PrayerLocation;
  calcMethod: "Egyptian" | "MuslimWorldLeague" | "UmmAlQura" | "Karachi" | "NorthAmerica";
  asrSchool: "Shafi" | "Hanafi";
  highLatitudeRule: "MiddleOfTheNight" | "SeventhOfTheNight" | "TwilightAngle";
  reciterId: string;
  warshReciterId: string;
  tafsirId: string;
  riwayah: Riwayah;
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
  reciterId: "1",
  warshReciterId: "262",
  tafsirId: "muyassar",
  riwayah: "hafs",
  theme: "light",
  fontSize: 100,
};

const calcMethods = ["Egyptian", "MuslimWorldLeague", "UmmAlQura", "Karachi", "NorthAmerica"] as const;
const asrSchools = ["Shafi", "Hanafi"] as const;
const highLatitudeRules = ["MiddleOfTheNight", "SeventhOfTheNight", "TwilightAngle"] as const;
const themes = ["light", "dark"] as const;
const riwayahIds = ["hafs", "warsh"] as const;

function pickEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

function pickText(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() !== "" ? value : fallback;
}

function pickNumber(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : fallback;
}

const knownTimezones = new Set<string>();

function pickTimezone(value: unknown, fallback: string): string {
  if (typeof value !== "string" || value.trim() === "") return fallback;
  if (value === fallback || knownTimezones.has(value)) return value;
  try {
    // An unusable zone would throw on the first date format on any page.
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    knownTimezones.add(value);
    return value;
  } catch {
    return fallback;
  }
}

/**
 * Settings come from storage and from imported backup files, so every field is
 * checked here: a bad value falls back to its default and the good fields of the
 * same object are kept exactly as they are. Without this, an unknown calcMethod
 * reaches methodFactory[settings.calcMethod]() and the page goes blank.
 */
function sanitizeSettings(value: unknown): PrayerSettings {
  const source = (value && typeof value === "object" ? value : {}) as Partial<PrayerSettings>;
  const location = (source.location && typeof source.location === "object" ? source.location : {}) as Partial<PrayerLocation>;
  const defaults = defaultSettings;
  return {
    location: {
      name: pickText(location.name, defaults.location.name),
      latitude: pickNumber(location.latitude, defaults.location.latitude, -90, 90),
      longitude: pickNumber(location.longitude, defaults.location.longitude, -180, 180),
      timezone: pickTimezone(location.timezone, defaults.location.timezone),
    },
    calcMethod: pickEnum(source.calcMethod, calcMethods, defaults.calcMethod),
    asrSchool: pickEnum(source.asrSchool, asrSchools, defaults.asrSchool),
    highLatitudeRule: pickEnum(source.highLatitudeRule, highLatitudeRules, defaults.highLatitudeRule),
    reciterId: pickText(source.reciterId, defaults.reciterId),
    warshReciterId: pickText(source.warshReciterId, defaults.warshReciterId),
    tafsirId: pickText(source.tafsirId, defaults.tafsirId),
    riwayah: pickEnum(source.riwayah, riwayahIds, defaults.riwayah),
    theme: pickEnum(source.theme, themes, defaults.theme),
    // The reader offers 80-150%; keep any sane stored size as it is.
    fontSize: pickNumber(source.fontSize, defaults.fontSize, 50, 300),
  };
}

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
  // A position saved before the riwayah existed was a Hafs position.
  return { ...value, riwayah: asRiwayah(value.riwayah) };
}

export function getBookmarks(): Bookmark[] {
  const value = readJson<Bookmark[]>(keys.bookmarks);
  return Array.isArray(value)
    ? value
        .filter((item) => typeof item.verseKey === "string" && /^\d{1,3}:\d{1,3}$/.test(item.verseKey) && Number.isInteger(item.page) && item.page >= 1 && item.page <= 604)
        .map((item) => ({ ...item, riwayah: asRiwayah(item.riwayah) }))
    : [];
}

export function saveBookmark(value: Bookmark) {
  const next = getBookmarks().filter((item) => !(item.verseKey === value.verseKey && item.riwayah === value.riwayah));
  next.unshift(value);
  writeJson(keys.bookmarks, next);
}

export function removeBookmark(verseKey: string, riwayah: Riwayah = "hafs") {
  writeJson(keys.bookmarks, getBookmarks().filter((item) => !(item.verseKey === verseKey && item.riwayah === riwayah)));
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
  return sanitizeSettings(readJson<Partial<PrayerSettings>>(keys.settings));
}

export function updateSettings(patch: Partial<PrayerSettings>) {
  if (typeof window === "undefined") return;
  try {
    const current = getSettings();
    const location = patch.location && typeof patch.location === "object" ? { ...current.location, ...patch.location } : current.location;
    window.localStorage.setItem(keys.settings, JSON.stringify(sanitizeSettings({ ...current, ...patch, location })));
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
  if (data.lastRead) saveLastRead({ ...data.lastRead, riwayah: asRiwayah(data.lastRead.riwayah) });
  writeJson(keys.bookmarks, data.bookmarks.filter((item) => item && typeof item.verseKey === "string" && /^\d{1,3}:\d{1,3}$/.test(item.verseKey) && Number.isInteger(item.page) && item.page >= 1 && item.page <= 604).map((item) => ({ ...item, riwayah: asRiwayah(item.riwayah) })));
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
