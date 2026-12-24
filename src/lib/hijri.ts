import { formatPrayerTime, type PrayerDay } from "./prayer-times";

// One calendar everywhere: Umm al-Qura, the same one the shell header and the
// home hero already use, so the Hijri date never disagrees between screens.
// It is a calculated calendar; a local moon sighting can shift Ramadan by a
// day, which the page says out loud instead of pretending otherwise.
export const HIJRI_CALENDAR = "islamic-umalqura";

export type HijriParts = { day: number; month: number; year: number };

export function hijriParts(moment: number | Date, timeZone: string): HijriParts {
  const parts = new Intl.DateTimeFormat(`en-u-ca-${HIJRI_CALENDAR}`, {
    day: "numeric",
    month: "numeric",
    year: "numeric",
    timeZone,
  }).formatToParts(moment);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { day: value("day"), month: value("month"), year: value("year") };
}

export function formatHijriDate(moment: number | Date, timeZone: string): string {
  return new Intl.DateTimeFormat(`ar-EG-u-ca-${HIJRI_CALENDAR}`, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone,
  }).format(moment);
}

export function isRamadan(parts: HijriParts): boolean {
  return parts.month === 9;
}

/** The last ten nights begin with the night of the 21st. */
export function isLastTenNights(parts: HijriParts): boolean {
  return parts.month === 9 && parts.day >= 21;
}

export function isOddNight(parts: HijriParts): boolean {
  return parts.month === 9 && [21, 23, 25, 27, 29].includes(parts.day);
}

/**
 * Whole days from today (in the given zone) until 1 Ramadan, or 0 while
 * Ramadan is running. Steps one civil day at a time from the same wall-clock
 * moment, so it stays right across month lengths and leap years without a
 * table of Ramadan dates to keep updated.
 */
export function daysUntilRamadan(now: number, timeZone: string): number {
  if (isRamadan(hijriParts(now, timeZone))) return 0;
  for (let offset = 1; offset <= 400; offset += 1) {
    const parts = hijriParts(now + offset * 86_400_000, timeZone);
    if (parts.month === 9 && parts.day === 1) return offset;
  }
  return -1;
}

export function weekdayInTimeZone(now: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone }).format(now);
}

export function isFriday(now: number, timeZone: string): boolean {
  return weekdayInTimeZone(now, timeZone) === "Fri";
}

/** Days until the next Friday; 0 when today is Friday. */
export function daysUntilFriday(now: number, timeZone: string): number {
  const order = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const today = order.indexOf(weekdayInTimeZone(now, timeZone));
  return (5 - today + 7) % 7;
}

export type FastingEvent = {
  kind: "suhoor" | "iftar";
  /** Arabic label for the countdown heading. */
  label: string;
  at: Date;
  /** True while the fast is running (between Fajr and Maghrib). */
  fasting: boolean;
};

/**
 * The next fasting boundary: before Fajr the countdown runs to the end of
 * suhoor (Fajr), during the day to iftar (Maghrib), and after Maghrib to
 * tomorrow's Fajr. Works the same outside Ramadan, for voluntary fasts.
 */
export function nextFastingEvent(now: number, today: PrayerDay, tomorrow: PrayerDay): FastingEvent {
  const at = (day: PrayerDay, key: "fajr" | "maghrib") => day.entries.find((entry) => entry.key === key)!.dateTime;
  const fajr = at(today, "fajr");
  const maghrib = at(today, "maghrib");
  if (now < fajr.getTime()) return { kind: "suhoor", label: "ينتهي السحور ويدخل الفجر", at: fajr, fasting: false };
  if (now < maghrib.getTime()) return { kind: "iftar", label: "الإفطار عند المغرب", at: maghrib, fasting: true };
  return { kind: "suhoor", label: "ينتهي السحور ويدخل الفجر", at: at(tomorrow, "fajr"), fasting: false };
}

export function formatCountdown(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, "0")).join(":");
}

const gregorianMonthNames = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

/**
 * Plain-text monthly table for sharing (WhatsApp and friends): one line per
 * day with the Hijri day beside the Gregorian one, Fajr and Maghrib first
 * because those are the suhoor/iftar boundaries people share in Ramadan.
 */
export function monthlyPrayerShareText(days: PrayerDay[], locationName: string, timeZone: string): string {
  if (days.length === 0) return "";
  const [year, month] = days[0].date.split("-").map(Number);
  const lines = [
    `مواقيت الصلاة — ${gregorianMonthNames[month - 1]} ${year.toLocaleString("ar-EG", { useGrouping: false })}`,
    locationName,
    "",
  ];
  for (const day of days) {
    const [, , dayOfMonth] = day.date.split("-").map(Number);
    const noon = new Date(`${day.date}T12:00:00Z`);
    const hijri = hijriParts(noon, timeZone);
    const hijriMonth = new Intl.DateTimeFormat(`ar-EG-u-ca-${HIJRI_CALENDAR}`, { month: "long", timeZone }).format(noon);
    const time = (key: string) => formatPrayerTime(day.entries.find((entry) => entry.key === key)!.dateTime, timeZone);
    lines.push(
      `${dayOfMonth.toLocaleString("ar-EG")} ${gregorianMonthNames[month - 1]} (${hijri.day.toLocaleString("ar-EG")} ${hijriMonth}): ` +
        `الفجر ${time("fajr")} · الشروق ${time("sunrise")} · الظهر ${time("dhuhr")} · العصر ${time("asr")} · المغرب ${time("maghrib")} · العشاء ${time("isha")}`,
    );
  }
  lines.push("", "من تطبيق سعي — حساب محلي على الجهاز، والتاريخ الهجري بتقويم أم القرى.");
  return lines.join("\n");
}
