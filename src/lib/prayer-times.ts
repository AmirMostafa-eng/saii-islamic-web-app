import {
  CalculationMethod,
  Coordinates,
  HighLatitudeRule,
  Madhab,
  PrayerTimes,
} from "adhan";
import type { PrayerLocation, PrayerSettings } from "@/lib/storage";

export const prayerDefinitions = [
  { key: "fajr", isPrayer: true },
  { key: "sunrise", isPrayer: false },
  { key: "dhuhr", isPrayer: true },
  { key: "asr", isPrayer: true },
  { key: "maghrib", isPrayer: true },
  { key: "isha", isPrayer: true },
] as const;

export type PrayerKey = (typeof prayerDefinitions)[number]["key"];
export type PrayerEntry = { key: PrayerKey; dateTime: Date; isPrayer: boolean };
export type PrayerDay = { date: string; timezone: string; entries: PrayerEntry[]; source: "local" };

const methodFactory = {
  Egyptian: CalculationMethod.Egyptian,
  MuslimWorldLeague: CalculationMethod.MuslimWorldLeague,
  UmmAlQura: CalculationMethod.UmmAlQura,
  Karachi: CalculationMethod.Karachi,
  NorthAmerica: CalculationMethod.NorthAmerica,
};

export function localPrayerDay(
  location: PrayerLocation,
  settings: Pick<PrayerSettings, "calcMethod" | "asrSchool" | "highLatitudeRule">,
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
    return { ...prayer, dateTime: result[prayer.key] };
  });
  return { date, timezone: location.timezone, entries, source: "local" };
}

// Prayer times are computed on the device with adhan: the app must give them with no
// network, and a calculation that never leaves the phone cannot fail. Kept async so
// call sites do not change.
export async function fetchPrayerDay(
  location: PrayerLocation,
  settings: PrayerSettings,
  date: string,
): Promise<PrayerDay> {
  return localPrayerDay(location, settings, date);
}

export function localMonth(location: PrayerLocation, settings: PrayerSettings, year: number, month: number) {
  const count = new Date(year, month, 0).getDate();
  return Array.from({ length: count }, (_, index) => {
    const day = String(index + 1).padStart(2, "0");
    return localPrayerDay(location, settings, `${year}-${String(month).padStart(2, "0")}-${day}`);
  });
}

export async function fetchPrayerMonth(location: PrayerLocation, settings: PrayerSettings, year: number, month: number) {
  return localMonth(location, settings, year, month);
}

export function dateInTimeZone(timestamp: number, timezone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(timestamp);
}

export function formatPrayerTime(date: Date, timezone: string, locale: "ar" | "en" = "ar") {
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "ar-EG", {
    timeZone: timezone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

export function formatDate(date: string, timezone: string, locale: "ar" | "en" = "ar", options: Intl.DateTimeFormatOptions = {}) {
  const value = new Date(`${date}T12:00:00Z`);
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "ar-EG", { timeZone: timezone, ...options }).format(value);
}

// Kept for callers that still format in Arabic only.
export function formatArabicDate(date: string, timezone: string, options: Intl.DateTimeFormatOptions = {}) {
  return formatDate(date, timezone, "ar", options);
}
