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

export type PrayerSettings = {
  location: PrayerLocation;
  calcMethod: "Egyptian" | "MuslimWorldLeague" | "UmmAlQura" | "Karachi" | "NorthAmerica";
  asrSchool: "Shafi" | "Hanafi";
  highLatitudeRule: "MiddleOfTheNight" | "SeventhOfTheNight" | "TwilightAngle";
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
  reciterId: "1",
  tafsirId: "muyassar",
  theme: "light",
  fontSize: 100,
};

const calcMethods = ["Egyptian", "MuslimWorldLeague", "UmmAlQura", "Karachi", "NorthAmerica"] as const;
const asrSchools = ["Shafi", "Hanafi"] as const;
const highLatitudeRules = ["MiddleOfTheNight", "SeventhOfTheNight", "TwilightAngle"] as const;
const themes = ["light", "dark"] as const;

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
    tafsirId: pickText(source.tafsirId, defaults.tafsirId),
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
  tasmee3Mistakes: `sakina:${STORAGE_VERSION}:tasmee3Mistakes`,
  tasmee3Selection: `sakina:${STORAGE_VERSION}:tasmee3Selection`,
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

/**
 * Tasmee3 (show/hide recitation practice) collected mistakes. The user marks
 * an ayah by hand; `count` is how many sessions it was marked in, so the
 * errors list can show what keeps slipping. The ayah text is kept with the
 * record so the list reads correctly without loading the Quran snapshot.
 */
export type Tasmee3Mistake = {
  verseKey: string;
  text: string;
  count: number;
  lastMarkedAt: string;
};

export type Tasmee3Selection = {
  surah: number;
  fromAyah: number;
  toAyah: number;
};

function sanitizeTasmee3Mistakes(value: unknown): Tasmee3Mistake[] {
  if (!Array.isArray(value)) return [];
  const byVerseKey = new Map<string, Tasmee3Mistake>();
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const record = item as Partial<Tasmee3Mistake>;
    if (typeof record.verseKey !== "string" || !/^\d{1,3}:\d{1,3}$/.test(record.verseKey)) continue;
    const [surah, ayah] = record.verseKey.split(":").map(Number);
    if (surah < 1 || surah > 114 || ayah < 1 || ayah > 286) continue;
    if (typeof record.text !== "string" || record.text.trim() === "") continue;
    const count = typeof record.count === "number" && Number.isFinite(record.count)
      ? Math.max(1, Math.min(9999, Math.floor(record.count)))
      : 1;
    const existing = byVerseKey.get(record.verseKey);
    byVerseKey.set(record.verseKey, {
      verseKey: record.verseKey,
      text: record.text,
      count: existing ? Math.min(9999, existing.count + count) : count,
      lastMarkedAt: typeof record.lastMarkedAt === "string" ? record.lastMarkedAt : "",
    });
  }
  return [...byVerseKey.values()].sort((a, b) => {
    const [aSurah, aAyah] = a.verseKey.split(":").map(Number);
    const [bSurah, bAyah] = b.verseKey.split(":").map(Number);
    return aSurah - bSurah || aAyah - bAyah;
  });
}

export function getTasmee3Mistakes(): Tasmee3Mistake[] {
  return sanitizeTasmee3Mistakes(readJson<unknown>(keys.tasmee3Mistakes));
}

export function saveTasmee3Mistakes(value: Tasmee3Mistake[]) {
  writeJson(keys.tasmee3Mistakes, sanitizeTasmee3Mistakes(value));
}

export function getTasmee3Selection(): Tasmee3Selection | null {
  const value = readJson<Partial<Tasmee3Selection>>(keys.tasmee3Selection);
  if (!value || typeof value !== "object") return null;
  const { surah, fromAyah, toAyah } = value;
  if (!Number.isInteger(surah) || (surah as number) < 1 || (surah as number) > 114) return null;
  if (!Number.isInteger(fromAyah) || !Number.isInteger(toAyah)) return null;
  if ((fromAyah as number) < 1 || (toAyah as number) < (fromAyah as number) || (toAyah as number) > 286) return null;
  return { surah: surah as number, fromAyah: fromAyah as number, toAyah: toAyah as number };
}

export function saveTasmee3Selection(value: Tasmee3Selection) {
  writeJson(keys.tasmee3Selection, value);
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
