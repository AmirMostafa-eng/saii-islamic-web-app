import { describe, expect, it } from "vitest";
import {
  PRAYERS,
  adjustFastingQadaOwed,
  adjustQada,
  emptyTracking,
  exportTracking,
  fastingCounts,
  fastingStreak,
  importTracking,
  isValidDateKey,
  lastNDates,
  prayerStreak,
  prayersDoneOn,
  sanitizeTracking,
  setFasting,
  setQada,
  shiftDate,
  togglePrayer,
  totalQada,
  type TrackingData,
} from "../src/lib/tracking";

const fullDay = (data: TrackingData, date: string) =>
  PRAYERS.reduce((next, prayer) => togglePrayer(next, date, prayer.key), data);

describe("tracking dates", () => {
  it("validates real calendar dates only", () => {
    expect(isValidDateKey("2026-02-28")).toBe(true);
    expect(isValidDateKey("2026-02-30")).toBe(false);
    expect(isValidDateKey("2026-13-01")).toBe(false);
    expect(isValidDateKey("28-02-2026")).toBe(false);
    expect(isValidDateKey(20260228)).toBe(false);
  });

  it("shifts across month and year boundaries", () => {
    expect(shiftDate("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(lastNDates("2026-01-02", 3)).toEqual(["2025-12-31", "2026-01-01", "2026-01-02"]);
  });
});

describe("prayer tracking", () => {
  it("toggles a prayer on and off without leaving empty days", () => {
    const on = togglePrayer(emptyTracking(), "2026-12-24", "fajr");
    expect(prayersDoneOn(on, "2026-12-24")).toBe(1);
    const off = togglePrayer(on, "2026-12-24", "fajr");
    expect(off.prayers).toEqual({});
  });

  it("ignores invalid dates", () => {
    const data = emptyTracking();
    expect(togglePrayer(data, "not-a-date", "fajr")).toBe(data);
    expect(setFasting(data, "2026-02-30", "qada")).toBe(data);
  });

  it("counts a streak through yesterday when today is unfinished", () => {
    let data = emptyTracking();
    data = fullDay(data, "2026-12-22");
    data = fullDay(data, "2026-12-23");
    data = togglePrayer(data, "2026-12-24", "fajr");
    expect(prayerStreak(data, "2026-12-24")).toBe(2);
    for (const prayer of PRAYERS.slice(1)) data = togglePrayer(data, "2026-12-24", prayer.key);
    expect(prayerStreak(data, "2026-12-24")).toBe(3);
    expect(prayerStreak(data, "2026-12-26")).toBe(0);
  });
});

describe("qada counters", () => {
  it("adjusts and sets per prayer, clamped at zero", () => {
    let data = adjustQada(emptyTracking(), "asr", 3);
    data = adjustQada(data, "asr", -1);
    expect(data.qada.asr).toBe(2);
    data = adjustQada(data, "asr", -10);
    expect(data.qada.asr).toBe(0);
    data = setQada(data, "fajr", 365.9);
    expect(data.qada.fajr).toBe(365);
    expect(totalQada(data)).toBe(365);
  });
});

describe("fasting log", () => {
  it("logging a qada fast pays the owed counter down and removing restores it", () => {
    let data = adjustFastingQadaOwed(emptyTracking(), 2);
    data = setFasting(data, "2026-12-24", "qada");
    expect(data.fastingQadaOwed).toBe(1);
    data = setFasting(data, "2026-12-24", "voluntary");
    expect(data.fastingQadaOwed).toBe(2);
    data = setFasting(data, "2026-12-24", "qada");
    data = setFasting(data, "2026-12-24", null);
    expect(data.fasting).toEqual({});
    expect(data.fastingQadaOwed).toBe(2);
  });

  it("never lets the owed counter go below zero", () => {
    const data = setFasting(emptyTracking(), "2026-12-24", "qada");
    expect(data.fastingQadaOwed).toBe(0);
  });

  it("counts kinds and the fasting streak", () => {
    let data = emptyTracking();
    data = setFasting(data, "2026-12-22", "ramadan");
    data = setFasting(data, "2026-12-23", "qada");
    data = setFasting(data, "2026-12-24", "voluntary");
    expect(fastingCounts(data)).toEqual({ ramadan: 1, qada: 1, voluntary: 1, total: 3 });
    expect(fastingStreak(data, "2026-12-24")).toBe(3);
    expect(fastingStreak(data, "2026-12-25")).toBe(3);
    expect(fastingStreak(data, "2026-12-27")).toBe(0);
  });
});

describe("sanitize, export and import", () => {
  it("drops unknown prayers, bad dates and bad kinds, clamps counters", () => {
    const data = sanitizeTracking({
      version: 1,
      prayers: {
        "2026-12-24": { fajr: true, sunrise: true, isha: false },
        "2026-02-30": { fajr: true },
      },
      qada: { fajr: -5, dhuhr: 12.7, asr: "many" },
      fasting: { "2026-12-24": "qada", "2026-12-23": "sometimes", "bad": "ramadan" },
      fastingQadaOwed: 4,
    });
    expect(data.prayers).toEqual({ "2026-12-24": { fajr: true } });
    expect(data.qada).toEqual({ fajr: 0, dhuhr: 12, asr: 0, maghrib: 0, isha: 0 });
    expect(data.fasting).toEqual({ "2026-12-24": "qada" });
    expect(data.fastingQadaOwed).toBe(4);
    expect(sanitizeTracking(null)).toEqual(emptyTracking());
    expect(sanitizeTracking("junk")).toEqual(emptyTracking());
  });

  it("round-trips through the export shape", () => {
    let data = fullDay(emptyTracking(), "2026-12-24");
    data = setFasting(adjustQada(data, "isha", 7), "2026-12-24", "voluntary");
    const exported = exportTracking(data, "2026-12-24T00:00:00.000Z");
    expect(exported).toMatchObject({ app: "saii", kind: "tracking", version: 1 });
    expect(importTracking(JSON.parse(JSON.stringify(exported)))).toEqual(data);
    expect(importTracking(data)).toEqual(data);
    expect(importTracking({ hello: "world" })).toBeNull();
    expect(importTracking(null)).toBeNull();
  });
});
