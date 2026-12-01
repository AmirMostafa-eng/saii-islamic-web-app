import {
  CalculationMethod,
  Coordinates,
  HighLatitudeRule,
  Madhab,
  PrayerTimes,
} from "adhan";
import type { PrayerLocation, PrayerName, PrayerSettings } from "@/lib/storage";

export const prayerDefinitions = [
  { key: "fajr", label: "الفجر", isPrayer: true },
  { key: "sunrise", label: "الشروق", isPrayer: false },
  { key: "dhuhr", label: "الظهر", isPrayer: true },
  { key: "asr", label: "العصر", isPrayer: true },
  { key: "maghrib", label: "المغرب", isPrayer: true },
  { key: "isha", label: "العشاء", isPrayer: true },
] as const;

export type PrayerKey = (typeof prayerDefinitions)[number]["key"];
export type PrayerEntry = { key: PrayerKey; label: string; dateTime: Date; isPrayer: boolean };
export type PrayerDay = { date: string; timezone: string; entries: PrayerEntry[]; source: "ummahapi" | "local" };

const methodFactory = {
  Egyptian: CalculationMethod.Egyptian,
  MuslimWorldLeague: CalculationMethod.MuslimWorldLeague,
  UmmAlQura: CalculationMethod.UmmAlQura,
  Karachi: CalculationMethod.Karachi,
  NorthAmerica: CalculationMethod.NorthAmerica,
};

export function localPrayerDay(
  location: PrayerLocation,
  settings: Pick<PrayerSettings, "calcMethod" | "asrSchool" | "highLatitudeRule" | "adjustments">,
  date: string,
): PrayerDay {
  const [year, month, day] = date.split("-").map(Number);
  const calculationDate = new Date(year, month - 1, day);
  const parameters = methodFactory[settings.calcMethod]();
  parameters.madhab = settings.asrSchool === "Hanafi" ? Madhab.Hanafi : Madhab.Shafi;
  parameters.highLatitudeRule = {
    MiddleOfTheNight: HighLatitudeRule.MiddleOfTheNight,
    SeventhOfTheNight: HighLatitudeRule.SeventhOfTheNight,
    TwilightAngle: HighLatitudeRule.TwilightAngle,
  }[settings.highLatitudeRule];
  const result = new PrayerTimes(new Coordinates(location.latitude, location.longitude), calculationDate, parameters);
  const entries = prayerDefinitions.map((prayer) => {
    const raw = result[prayer.key];
    const adjusted = prayer.key === "sunrise" ? raw : addMinutes(raw, settings.adjustments[prayer.key as PrayerName] ?? 0);
    return { ...prayer, dateTime: adjusted };
  });
  return { date, timezone: location.timezone, entries, source: "local" };
}

export async function fetchPrayerDay(
  location: PrayerLocation,
  settings: PrayerSettings,
  date: string,
): Promise<PrayerDay> {
  const query = new URLSearchParams({
    lat: String(location.latitude),
    lng: String(location.longitude),
    date,
    method: settings.calcMethod,
    madhab: settings.asrSchool,
    highLatitudeRule: settings.highLatitudeRule,
    timezone: location.timezone,
  });
  try {
    const response = await fetch(`/api/prayer-times?${query.toString()}`, { signal: AbortSignal.timeout(8_000) });
    if (!response.ok) throw new Error("Prayer API response failed");
    const payload = (await response.json()) as PrayerApiPayload;
    if (!payload.success || !payload.data?.prayer_datetimes) throw new Error("Prayer data is missing");
    const prayerDatetimes = payload.data.prayer_datetimes;
    const entries = prayerDefinitions.map((prayer) => {
      const raw = prayerDatetimes[prayer.key];
      if (!raw) throw new Error("Prayer time is missing");
      const value = new Date(raw);
      if (Number.isNaN(value.getTime())) throw new Error("Invalid prayer time");
      const adjusted = prayer.key === "sunrise" ? value : addMinutes(value, settings.adjustments[prayer.key as PrayerName] ?? 0);
      return { ...prayer, dateTime: adjusted };
    });
    return { date, timezone: payload.data?.timezone || location.timezone, entries, source: "ummahapi" };
  } catch {
    return localPrayerDay(location, settings, date);
  }
}

export function localMonth(location: PrayerLocation, settings: PrayerSettings, year: number, month: number) {
  const count = new Date(year, month, 0).getDate();
  return Array.from({ length: count }, (_, index) => {
    const day = String(index + 1).padStart(2, "0");
    return localPrayerDay(location, settings, `${year}-${String(month).padStart(2, "0")}-${day}`);
  });
}

export async function fetchPrayerMonth(location: PrayerLocation, settings: PrayerSettings, year: number, month: number) {
  const query = new URLSearchParams({
    lat: String(location.latitude),
    lng: String(location.longitude),
    year: String(year),
    month: String(month),
    method: settings.calcMethod,
    madhab: settings.asrSchool,
    highLatitudeRule: settings.highLatitudeRule,
    timezone: location.timezone,
  });
  try {
    const response = await fetch(`/api/prayer-times?${query.toString()}`, { signal: AbortSignal.timeout(8_000) });
    if (!response.ok) throw new Error("Monthly prayer API response failed");
    const payload = (await response.json()) as PrayerMonthApiPayload;
    if (!payload.success || !Array.isArray(payload.data?.days)) throw new Error("Monthly prayer data is missing");
    return payload.data.days.map((day) => {
      const entries = prayerDefinitions.map((prayer) => {
        const raw = day.prayer_datetimes[prayer.key];
        if (!raw) throw new Error("Monthly prayer time is missing");
        const time = new Date(raw);
        if (Number.isNaN(time.getTime())) throw new Error("Invalid monthly prayer time");
        return { ...prayer, dateTime: prayer.key === "sunrise" ? time : addMinutes(time, settings.adjustments[prayer.key as PrayerName] ?? 0) };
      });
      return { date: day.date, timezone: location.timezone, entries, source: "ummahapi" as const };
    });
  } catch {
    return localMonth(location, settings, year, month);
  }
}

export function dateInTimeZone(timestamp: number, timezone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(timestamp);
}

export function formatPrayerTime(date: Date, timezone: string) {
  return new Intl.DateTimeFormat("ar-EG", {
    timeZone: timezone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

export function formatArabicDate(date: string, timezone: string, options: Intl.DateTimeFormatOptions = {}) {
  const value = new Date(`${date}T12:00:00Z`);
  return new Intl.DateTimeFormat("ar-EG", { timeZone: timezone, ...options }).format(value);
}

export function addMinutes(date: Date, minutes: number) {
  return new Date(date.getTime() + minutes * 60_000);
}

type PrayerApiPayload = {
  success: boolean;
  data?: {
    timezone?: string;
    prayer_datetimes?: Partial<Record<PrayerKey, string>>;
  };
};
type PrayerMonthApiPayload = {
  success: boolean;
  data?: { days?: Array<{ date: string; prayer_datetimes: Partial<Record<PrayerKey, string>> }> };
};
