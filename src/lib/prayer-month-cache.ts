// The month table is secondary, so its 31 days are only fetched when the month
// view is open. What comes back is kept under the request it answered, so
// reopening the same month, or a settings object that changed identity without
// changing values, does not hit the API again.

import type { PrayerDay } from "./prayer-times";
import type { PrayerSettings } from "./storage";

export type MonthCursor = { year: number; month: number };

export function monthRequestKey(settings: PrayerSettings, cursor: MonthCursor) {
  const { latitude, longitude, timezone } = settings.location;
  return [latitude, longitude, timezone, settings.calcMethod, settings.asrSchool, settings.highLatitudeRule, cursor.year, cursor.month].join("|");
}

export function createMonthCache() {
  return new Map<string, PrayerDay[]>();
}

export type MonthLoad = {
  showMonth: boolean;
  cursor: MonthCursor | null;
  settings: PrayerSettings;
  cache: Map<string, PrayerDay[]>;
  fetchMonth: (year: number, month: number) => Promise<PrayerDay[]>;
};

// Returns the days to show, or null when the month view is closed and nothing
// should be requested.
export async function loadPrayerMonth({ showMonth, cursor, settings, cache, fetchMonth }: MonthLoad): Promise<PrayerDay[] | null> {
  if (!showMonth || !cursor) return null;
  const key = monthRequestKey(settings, cursor);
  const cached = cache.get(key);
  if (cached) return cached;
  const days = await fetchMonth(cursor.year, cursor.month);
  cache.set(key, days);
  return days;
}
