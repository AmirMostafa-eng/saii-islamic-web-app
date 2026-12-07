import { describe, expect, it } from "vitest";
import { createMonthCache, loadPrayerMonth, monthRequestKey } from "../src/lib/prayer-month-cache";
import type { PrayerDay } from "../src/lib/prayer-times";
import type { PrayerSettings } from "../src/lib/storage";

function settings(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    location: { name: "القاهرة", latitude: 30.0444, longitude: 31.2357, timezone: "Africa/Cairo" },
    calcMethod: "Egyptian",
    asrSchool: "Standard",
    highLatitudeRule: "MiddleOfTheNight",
    ...overrides,
  } as unknown as PrayerSettings;
}

const days = (year: number, month: number) =>
  Array.from({ length: 31 }, (_, index) => ({
    date: `${year}-${String(month).padStart(2, "0")}-${String(index + 1).padStart(2, "0")}`,
    timezone: "Africa/Cairo",
    entries: [],
    source: "ummahapi",
  })) as unknown as PrayerDay[];

function counter() {
  let calls = 0;
  const seen: string[] = [];
  const fetchMonth = async (year: number, month: number) => {
    calls += 1;
    seen.push(`${year}-${month}`);
    return days(year, month);
  };
  return { fetchMonth, calls: () => calls, seen };
}

describe("month table loading", () => {
  it("makes no request at all while the month view is closed", async () => {
    const cache = createMonthCache();
    const fetcher = counter();
    const result = await loadPrayerMonth({ showMonth: false, cursor: { year: 2026, month: 12 }, settings: settings(), cache, fetchMonth: fetcher.fetchMonth });
    expect(result).toBeNull();
    expect(fetcher.calls()).toBe(0);
    expect(cache.size).toBe(0);
  });

  it("makes no request before the month cursor exists", async () => {
    const cache = createMonthCache();
    const fetcher = counter();
    const result = await loadPrayerMonth({ showMonth: true, cursor: null, settings: settings(), cache, fetchMonth: fetcher.fetchMonth });
    expect(result).toBeNull();
    expect(fetcher.calls()).toBe(0);
  });

  it("makes exactly one request when the month is opened, and none when it is reopened", async () => {
    const cache = createMonthCache();
    const fetcher = counter();
    const cursor = { year: 2026, month: 12 };
    const first = await loadPrayerMonth({ showMonth: true, cursor, settings: settings(), cache, fetchMonth: fetcher.fetchMonth });
    expect(fetcher.calls()).toBe(1);
    expect(first).toHaveLength(31);

    // Close and open again.
    await loadPrayerMonth({ showMonth: false, cursor, settings: settings(), cache, fetchMonth: fetcher.fetchMonth });
    const second = await loadPrayerMonth({ showMonth: true, cursor, settings: settings(), cache, fetchMonth: fetcher.fetchMonth });
    expect(fetcher.calls()).toBe(1);
    expect(second).toBe(first);
  });

  it("does not refetch when the settings object changes identity but not values", async () => {
    const cache = createMonthCache();
    const fetcher = counter();
    const cursor = { year: 2026, month: 12 };
    await loadPrayerMonth({ showMonth: true, cursor, settings: settings(), cache, fetchMonth: fetcher.fetchMonth });
    await loadPrayerMonth({ showMonth: true, cursor, settings: settings(), cache, fetchMonth: fetcher.fetchMonth });
    await loadPrayerMonth({ showMonth: true, cursor, settings: settings({ fontSize: 120 } as never), cache, fetchMonth: fetcher.fetchMonth });
    expect(fetcher.calls()).toBe(1);
  });

  it("fetches each new month once and keeps both", async () => {
    const cache = createMonthCache();
    const fetcher = counter();
    await loadPrayerMonth({ showMonth: true, cursor: { year: 2026, month: 12 }, settings: settings(), cache, fetchMonth: fetcher.fetchMonth });
    await loadPrayerMonth({ showMonth: true, cursor: { year: 2027, month: 1 }, settings: settings(), cache, fetchMonth: fetcher.fetchMonth });
    await loadPrayerMonth({ showMonth: true, cursor: { year: 2026, month: 12 }, settings: settings(), cache, fetchMonth: fetcher.fetchMonth });
    expect(fetcher.seen).toEqual(["2026-12", "2027-1"]);
    expect(cache.size).toBe(2);
  });

  it("keys on the values that change the times, so a real settings change fetches the right data", async () => {
    const cache = createMonthCache();
    const fetcher = counter();
    const cursor = { year: 2026, month: 12 };
    await loadPrayerMonth({ showMonth: true, cursor, settings: settings(), cache, fetchMonth: fetcher.fetchMonth });
    await loadPrayerMonth({ showMonth: true, cursor, settings: settings({ calcMethod: "UmmAlQura" }), cache, fetchMonth: fetcher.fetchMonth });
    expect(fetcher.calls()).toBe(2);
    expect(monthRequestKey(settings(), cursor)).toBe(monthRequestKey(settings(), cursor));
    expect(monthRequestKey(settings(), cursor)).not.toBe(monthRequestKey(settings({ calcMethod: "UmmAlQura" }), cursor));
  });
});
