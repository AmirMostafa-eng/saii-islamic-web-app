// Prayer tracking, prayer qada counters and a fasting log, kept entirely in
// localStorage (sakina:v1:tracking, the same namespace as src/lib/storage.ts).
// Everything here is pure except getTracking/saveTracking, so the rules can be
// unit-tested without a browser. Dates are local calendar days as YYYY-MM-DD
// keys in the user's configured timezone; the component resolves "today".

export const PRAYERS = [
  { key: "fajr", label: "الفجر" },
  { key: "dhuhr", label: "الظهر" },
  { key: "asr", label: "العصر" },
  { key: "maghrib", label: "المغرب" },
  { key: "isha", label: "العشاء" },
] as const;

export type PrayerKey = (typeof PRAYERS)[number]["key"];

export const FASTING_KINDS = [
  { key: "ramadan", label: "رمضان" },
  { key: "qada", label: "قضاء" },
  { key: "voluntary", label: "تطوع" },
] as const;

export type FastingKind = (typeof FASTING_KINDS)[number]["key"];

export type TrackingData = {
  version: 1;
  // date -> prayers marked done that day (only true entries are stored)
  prayers: Record<string, Partial<Record<PrayerKey, boolean>>>;
  // prayers still owed, per prayer
  qada: Record<PrayerKey, number>;
  // date -> kind of fast kept that day (one fast per day)
  fasting: Record<string, FastingKind>;
  // fasting days still owed (qada), adjusted by hand or by logging a qada fast
  fastingQadaOwed: number;
};

export type TrackingExport = {
  app: "saii";
  kind: "tracking";
  version: 1;
  exportedAt: string;
  data: TrackingData;
};

const STORAGE_KEY = "sakina:v1:tracking";
const MAX_QADA = 100000;

export function emptyTracking(): TrackingData {
  return {
    version: 1,
    prayers: {},
    qada: { fajr: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 },
    fasting: {},
    fastingQadaOwed: 0,
  };
}

export function isValidDateKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function shiftDate(dateKey: string, deltaDays: number): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + deltaDays));
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** The last `count` date keys ending at `today`, oldest first. */
export function lastNDates(today: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => shiftDate(today, index - (count - 1)));
}

function pickCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(MAX_QADA, Math.max(0, Math.floor(value)))
    : 0;
}

/**
 * Stored and imported data is untrusted: unknown prayers, bad dates and
 * out-of-range counters are dropped or clamped, the good parts are kept.
 */
export function sanitizeTracking(value: unknown): TrackingData {
  const source = (value && typeof value === "object" ? value : {}) as Partial<TrackingData>;
  const data = emptyTracking();

  if (source.prayers && typeof source.prayers === "object") {
    for (const [date, day] of Object.entries(source.prayers)) {
      if (!isValidDateKey(date) || !day || typeof day !== "object") continue;
      const kept: Partial<Record<PrayerKey, boolean>> = {};
      for (const prayer of PRAYERS) {
        if ((day as Record<string, unknown>)[prayer.key] === true) kept[prayer.key] = true;
      }
      if (Object.keys(kept).length > 0) data.prayers[date] = kept;
    }
  }

  if (source.qada && typeof source.qada === "object") {
    for (const prayer of PRAYERS) {
      data.qada[prayer.key] = pickCount((source.qada as Record<string, unknown>)[prayer.key]);
    }
  }

  if (source.fasting && typeof source.fasting === "object") {
    const kinds = FASTING_KINDS.map((kind) => kind.key) as string[];
    for (const [date, kind] of Object.entries(source.fasting)) {
      if (isValidDateKey(date) && typeof kind === "string" && kinds.includes(kind)) {
        data.fasting[date] = kind as FastingKind;
      }
    }
  }

  data.fastingQadaOwed = pickCount(source.fastingQadaOwed);
  return data;
}

export function togglePrayer(data: TrackingData, date: string, prayer: PrayerKey): TrackingData {
  if (!isValidDateKey(date)) return data;
  const day = { ...(data.prayers[date] ?? {}) };
  if (day[prayer]) delete day[prayer];
  else day[prayer] = true;
  const prayers = { ...data.prayers };
  if (Object.keys(day).length > 0) prayers[date] = day;
  else delete prayers[date];
  return { ...data, prayers };
}

export function adjustQada(data: TrackingData, prayer: PrayerKey, delta: number): TrackingData {
  return setQada(data, prayer, data.qada[prayer] + delta);
}

export function setQada(data: TrackingData, prayer: PrayerKey, count: number): TrackingData {
  return { ...data, qada: { ...data.qada, [prayer]: pickCount(count) } };
}

export function adjustFastingQadaOwed(data: TrackingData, delta: number): TrackingData {
  return { ...data, fastingQadaOwed: pickCount(data.fastingQadaOwed + delta) };
}

/**
 * Log (or clear, with null) the fast for a day. Logging a qada fast pays one
 * owed day down; removing or reclassifying it puts the day back, so the owed
 * counter stays in step with the log. It never goes below zero.
 */
export function setFasting(data: TrackingData, date: string, kind: FastingKind | null): TrackingData {
  if (!isValidDateKey(date)) return data;
  const previous = data.fasting[date] ?? null;
  if (previous === kind) return data;
  const fasting = { ...data.fasting };
  if (kind) fasting[date] = kind;
  else delete fasting[date];
  let owed = data.fastingQadaOwed;
  if (previous === "qada" && kind !== "qada") owed = pickCount(owed + 1);
  if (kind === "qada" && previous !== "qada") owed = pickCount(owed - 1);
  return { ...data, fasting, fastingQadaOwed: owed };
}

export function prayersDoneOn(data: TrackingData, date: string): number {
  const day = data.prayers[date];
  if (!day) return 0;
  return PRAYERS.filter((prayer) => day[prayer.key]).length;
}

export function totalQada(data: TrackingData): number {
  return PRAYERS.reduce((sum, prayer) => sum + data.qada[prayer.key], 0);
}

export function fastingCounts(data: TrackingData): Record<FastingKind, number> & { total: number } {
  const counts = { ramadan: 0, qada: 0, voluntary: 0, total: 0 };
  for (const kind of Object.values(data.fasting)) {
    counts[kind] += 1;
    counts.total += 1;
  }
  return counts;
}

/**
 * Consecutive days with all five prayers done, ending today — or yesterday,
 * so an unfinished today does not break the streak before the day is over.
 */
export function prayerStreak(data: TrackingData, today: string): number {
  let cursor = prayersDoneOn(data, today) === PRAYERS.length ? today : shiftDate(today, -1);
  let streak = 0;
  while (prayersDoneOn(data, cursor) === PRAYERS.length) {
    streak += 1;
    cursor = shiftDate(cursor, -1);
  }
  return streak;
}

/** Consecutive fasted days ending today, or yesterday if today is not logged yet. */
export function fastingStreak(data: TrackingData, today: string): number {
  let cursor = data.fasting[today] ? today : shiftDate(today, -1);
  let streak = 0;
  while (data.fasting[cursor]) {
    streak += 1;
    cursor = shiftDate(cursor, -1);
  }
  return streak;
}

export function getTracking(): TrackingData {
  if (typeof window === "undefined") return emptyTracking();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? sanitizeTracking(JSON.parse(raw)) : emptyTracking();
  } catch {
    return emptyTracking();
  }
}

export function saveTracking(data: TrackingData): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    window.dispatchEvent(new Event("sakina:tracking-updated"));
  } catch {
    /* Storage may be unavailable. */
  }
}

export function exportTracking(data: TrackingData, exportedAt = new Date().toISOString()): TrackingExport {
  return { app: "saii", kind: "tracking", version: 1, exportedAt, data: sanitizeTracking(data) };
}

/** Accepts a TrackingExport file, or a bare TrackingData object. */
export function importTracking(value: unknown): TrackingData | null {
  if (!value || typeof value !== "object") return null;
  const source = value as Partial<TrackingExport> & Partial<TrackingData>;
  if (source.kind === "tracking" && source.data) return sanitizeTracking(source.data);
  if (source.prayers || source.qada || source.fasting) return sanitizeTracking(source);
  return null;
}
