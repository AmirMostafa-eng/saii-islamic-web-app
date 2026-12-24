import { describe, expect, it } from "vitest";
import {
  daysUntilFriday,
  daysUntilRamadan,
  hijriParts,
  isFriday,
  isLastTenNights,
  isOddNight,
  monthlyPrayerShareText,
  nextFastingEvent,
} from "../src/lib/hijri";
import { localMonth, localPrayerDay } from "../src/lib/prayer-times";
import { defaultSettings } from "../src/lib/storage";

const cairo = "Africa/Cairo";

describe("Hijri calendar (Umm al-Qura)", () => {
  it("reads 1 Ramadan 1447 on its known Gregorian date", () => {
    // 1 Ramadan 1447 AH fell on 18 February 2026 in the Umm al-Qura calendar.
    expect(hijriParts(Date.UTC(2026, 1, 18, 12), cairo)).toEqual({ day: 1, month: 9, year: 1447 });
  });

  it("counts down to Ramadan and reports 0 inside it", () => {
    expect(daysUntilRamadan(Date.UTC(2026, 1, 17, 12), cairo)).toBe(1);
    expect(daysUntilRamadan(Date.UTC(2026, 1, 18, 12), cairo)).toBe(0);
    expect(daysUntilRamadan(Date.UTC(2026, 1, 8, 12), cairo)).toBe(10);
  });

  it("flags the last ten nights and the odd nights inside them", () => {
    expect(isLastTenNights({ day: 20, month: 9, year: 1447 })).toBe(false);
    expect(isLastTenNights({ day: 21, month: 9, year: 1447 })).toBe(true);
    expect(isOddNight({ day: 27, month: 9, year: 1447 })).toBe(true);
    expect(isOddNight({ day: 28, month: 9, year: 1447 })).toBe(false);
    expect(isOddNight({ day: 27, month: 8, year: 1447 })).toBe(false);
  });

  it("knows Friday in the location timezone", () => {
    // 25 December 2026 is a Friday.
    expect(isFriday(Date.UTC(2026, 11, 25, 12), cairo)).toBe(true);
    expect(daysUntilFriday(Date.UTC(2026, 11, 25, 12), cairo)).toBe(0);
    expect(daysUntilFriday(Date.UTC(2026, 11, 24, 12), cairo)).toBe(1);
  });
});

describe("suhoor / iftar countdown", () => {
  const today = localPrayerDay(defaultSettings.location, defaultSettings, "2026-02-18");
  const tomorrow = localPrayerDay(defaultSettings.location, defaultSettings, "2026-02-19");
  const fajr = today.entries.find((entry) => entry.key === "fajr")!.dateTime.getTime();
  const maghrib = today.entries.find((entry) => entry.key === "maghrib")!.dateTime.getTime();

  it("counts to Fajr before dawn, Maghrib while fasting, tomorrow's Fajr after iftar", () => {
    expect(nextFastingEvent(fajr - 60_000, today, tomorrow).kind).toBe("suhoor");
    const daytime = nextFastingEvent(fajr + 60_000, today, tomorrow);
    expect(daytime.kind).toBe("iftar");
    expect(daytime.fasting).toBe(true);
    expect(daytime.at.getTime()).toBe(maghrib);
    const night = nextFastingEvent(maghrib + 60_000, today, tomorrow);
    expect(night.kind).toBe("suhoor");
    expect(night.at.getTime()).toBe(tomorrow.entries.find((entry) => entry.key === "fajr")!.dateTime.getTime());
  });
});

describe("monthly prayer share text", () => {
  it("lists every day with its Hijri date and the fasting boundaries", () => {
    const days = localMonth(defaultSettings.location, defaultSettings, 2026, 2);
    const text = monthlyPrayerShareText(days, defaultSettings.location.name, cairo);
    const lines = text.split("\n");
    expect(lines[0]).toContain("فبراير");
    expect(text).toContain("١ رمضان");
    expect(text).toContain("الفجر");
    expect(text).toContain("المغرب");
    // Header (3 lines) + 28 days + blank + footer.
    expect(lines).toHaveLength(3 + 28 + 2);
  });

  it("is empty for an empty month instead of inventing a table", () => {
    expect(monthlyPrayerShareText([], "القاهرة، مصر", cairo)).toBe("");
  });
});
