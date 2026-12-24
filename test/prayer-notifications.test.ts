import { describe, expect, it } from "vitest";
import { upcomingPrayers } from "../src/lib/prayer-notifications";
import { localPrayerDay } from "../src/lib/prayer-times";
import { defaultSettings } from "../src/lib/storage";

const settings = { ...defaultSettings, prayerNotifications: true };
const day = localPrayerDay(settings.location, settings, "2026-12-24");
const at = (key: string) => day.entries.find((entry) => entry.key === key)!.dateTime.getTime();

describe("upcomingPrayers", () => {
  it("returns today's remaining prayers in order, never sunrise", () => {
    const upcoming = upcomingPrayers(settings, at("sunrise"));
    expect(upcoming.map((entry) => entry.key)).toEqual(["dhuhr", "asr", "maghrib", "isha"]);
  });

  it("excludes a prayer whose time has just passed", () => {
    const upcoming = upcomingPrayers(settings, at("maghrib") + 1000);
    expect(upcoming.map((entry) => entry.key)).toEqual(["isha"]);
  });

  it("is empty after isha", () => {
    expect(upcomingPrayers(settings, at("isha") + 1000)).toEqual([]);
  });

  it("includes fajr before dawn", () => {
    const upcoming = upcomingPrayers(settings, at("fajr") - 60_000);
    expect(upcoming[0]?.key).toBe("fajr");
    expect(upcoming).toHaveLength(5);
  });
});
