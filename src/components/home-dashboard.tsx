"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import { dateInTimeZone, fetchPrayerDay, formatPrayerTime, localPrayerDay, prayerDefinitions, type PrayerDay } from "@/lib/prayer-times";
import { adviceForNow } from "@/lib/sunnah-advice";
import { defaultSettings, getLastRead, getSettings, type LastRead, type PrayerSettings } from "@/lib/storage";
import { surahNames } from "@/lib/surah-names";

function formatCountdown(milliseconds: number) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, "0")).join(":");
}

function prayerTitle(lastRead: LastRead | null) {
  if (!lastRead) return "ابدأ من سورة الفاتحة";
  const [surah, ayah] = lastRead.verseKey.split(":").map(Number);
  return `سورة ${surahNames[surah] ?? `رقم ${surah}`} · الآية ${ayah}`;
}

function calculationMethodName(method: PrayerSettings["calcMethod"]) {
  return {
    Egyptian: "الهيئة المصرية العامة للمساحة",
    MuslimWorldLeague: "رابطة العالم الإسلامي",
    UmmAlQura: "أم القرى",
    Karachi: "جامعة العلوم الإسلامية بكراتشي",
    NorthAmerica: "الجمعية الإسلامية لأمريكا الشمالية",
  }[method];
}

export function HomeDashboard() {
  const [now, setNow] = useState<number | null>(null);
  const [lastRead, setLastRead] = useState<LastRead | null>(null);
  const [settings, setSettings] = useState<PrayerSettings>(defaultSettings);
  const [apiDay, setApiDay] = useState<PrayerDay | null>(null);
  const todayDate = now === null ? "" : dateInTimeZone(now, settings.location.timezone);
  const schedule = useMemo(() => {
    if (now === null || !todayDate) return null;
    const day = apiDay?.date === todayDate ? apiDay : localPrayerDay(settings.location, settings, todayDate);
    const next = day.entries.find((entry) => entry.isPrayer && entry.dateTime.getTime() > now);
    if (next) return { rows: day.entries, next, source: day.source };
    const [year, month, date] = todayDate.split("-").map(Number);
    const tomorrow = new Date(Date.UTC(year, month - 1, date + 1));
    const tomorrowDate = `${tomorrow.getUTCFullYear()}-${String(tomorrow.getUTCMonth() + 1).padStart(2, "0")}-${String(tomorrow.getUTCDate()).padStart(2, "0")}`;
    const tomorrowSchedule = localPrayerDay(settings.location, settings, tomorrowDate);
    return { rows: day.entries, next: tomorrowSchedule.entries[0], source: day.source };
  }, [apiDay, now, settings, todayDate]);

  const progress = useMemo(() => {
    if (!schedule || now === null || !todayDate) return null;
    const day = apiDay?.date === todayDate ? apiDay : localPrayerDay(settings.location, settings, todayDate);
    const prayers = day.entries.filter((entry) => entry.isPrayer && entry.dateTime.getTime() <= now);
    let previous = prayers[prayers.length - 1];
    if (!previous) {
      const [year, month, date] = todayDate.split("-").map(Number);
      const y = new Date(Date.UTC(year, month - 1, date - 1));
      const yesterdayDate = `${y.getUTCFullYear()}-${String(y.getUTCMonth() + 1).padStart(2, "0")}-${String(y.getUTCDate()).padStart(2, "0")}`;
      const yesterday = localPrayerDay(settings.location, settings, yesterdayDate).entries.filter((entry) => entry.isPrayer);
      previous = yesterday[yesterday.length - 1];
    }
    const start = previous.dateTime.getTime();
    const end = schedule.next.dateTime.getTime();
    const percent = Math.min(100, Math.max(0, Math.round(((now - start) / (end - start)) * 100)));
    return { previous, percent };
  }, [apiDay, now, schedule, settings, todayDate]);

  useEffect(() => {
    const firstFrame = window.requestAnimationFrame(() => {
      setSettings(getSettings());
      setLastRead(getLastRead());
      setNow(Date.now());
    });
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 1000);
    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!todayDate) return;
    let active = true;
    fetchPrayerDay(settings.location, settings, todayDate).then((day) => {
      if (active) setApiDay(day);
    });
    return () => { active = false; };
  }, [settings, todayDate]);

  useEffect(() => {
    const syncLastRead = () => setLastRead(getLastRead());
    window.addEventListener("sakina:last-read-updated", syncLastRead);
    return () => window.removeEventListener("sakina:last-read-updated", syncLastRead);
  }, []);

  const adviceList = useMemo(() => {
    if (now === null || !todayDate) return [];
    const day = apiDay?.date === todayDate ? apiDay : localPrayerDay(settings.location, settings, todayDate);
    const [year, month, date] = todayDate.split("-").map(Number);
    const y = new Date(Date.UTC(year, month - 1, date - 1));
    const yesterdayDate = `${y.getUTCFullYear()}-${String(y.getUTCMonth() + 1).padStart(2, "0")}-${String(y.getUTCDate()).padStart(2, "0")}`;
    const yesterday = localPrayerDay(settings.location, settings, yesterdayDate);
    const at = (entries: PrayerDay["entries"], key: string) => entries.find((entry) => entry.key === key)?.dateTime;
    const fajr = at(day.entries, "fajr");
    const sunrise = at(day.entries, "sunrise");
    const dhuhr = at(day.entries, "dhuhr");
    const asr = at(day.entries, "asr");
    const maghrib = at(day.entries, "maghrib");
    const isha = at(day.entries, "isha");
    const previousMaghrib = at(yesterday.entries, "maghrib");
    if (!fajr || !sunrise || !dhuhr || !asr || !maghrib || !isha || !previousMaghrib) return [];
    return adviceForNow({ now, timeZone: settings.location.timezone, fajr, sunrise, dhuhr, asr, maghrib, isha, previousMaghrib });
  }, [apiDay, now, settings, todayDate]);
  const adviceNumber = (value: string) => Number(value).toLocaleString("ar-EG", { useGrouping: false });

  const hijriDate = now === null
    ? ""
    : new Intl.DateTimeFormat("ar-EG-u-ca-islamic-umalqura", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: settings.location.timezone,
      }).format(now);
  const todayLabel = now === null
    ? ""
    : new Intl.DateTimeFormat("ar-EG", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: settings.location.timezone,
      }).format(now);
  const hour = now === null ? 12 : Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: settings.location.timezone }).format(now)) % 24;
  const azkarPeriod = hour < 12 ? "morning" : "evening";
  const azkarLabel = hour < 12 ? "الصباح" : "المساء";
  const currentKey = progress?.previous.key;

  return (
    <div className="space-y-5 lg:space-y-8">
      <div className="flex justify-center lg:flex-row lg:items-end lg:justify-between">
        <div className="hidden lg:block">
          <p className="mb-1 text-sm font-medium text-gold">{todayLabel || settings.location.name}</p>
          <h1 className="text-3xl font-bold tracking-tight text-primary-900 dark:text-ink-night">يومك أقرب إلى السكينة</h1>
          <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">{hijriDate ? `${hijriDate} ` : "نسأل الله أن يتقبل طاعتكم"}</p>
        </div>
        <p className="flex items-center gap-2 rounded-full border border-outline bg-surface px-4 py-2 text-sm text-ink-muted dark:border-outline-night dark:bg-surface-night dark:text-ink-night-muted">
          <Icon name="location" className="size-4 text-gold" /> {settings.location.name} · {calculationMethodName(settings.calcMethod)}
        </p>
      </div>

      <section aria-labelledby="hero-prayer-title">
        <div className="relative isolate overflow-hidden rounded-2xl border border-primary-500/25 bg-[#0B2B34] px-5 pt-11 pb-5 text-white shadow-calm sm:px-16 sm:py-6 lg:px-32 lg:py-8">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 opacity-80" style={{ backgroundImage: "url(\"data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><g fill='none' stroke='%231C5563' stroke-width='1.6'><rect x='14' y='14' width='36' height='36'/><rect x='14' y='14' width='36' height='36' transform='rotate(45 32 32)'/><circle cx='32' cy='32' r='9'/><path d='M0 0L14 14M64 0L50 14M0 64L14 50M64 64L50 50'/></g></svg>\")", backgroundSize: "64px 64px", backgroundPosition: "center top" }} />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 sm:hidden bg-gradient-to-b from-[#F8DE9A] via-[#E8B04A] to-[#B07A22]" style={{ clipPath: "polygon(calc(50% - 166.5px) 100%,calc(50% - 166.5px) 500.0px,calc(50% - 166.5px) 100.0px,calc(50% - 166.6px) 95.7px,calc(50% - 166.4px) 91.6px,calc(50% - 165.9px) 87.5px,calc(50% - 165.1px) 83.6px,calc(50% - 164.0px) 79.7px,calc(50% - 162.6px) 76.0px,calc(50% - 160.9px) 72.3px,calc(50% - 158.9px) 68.8px,calc(50% - 156.6px) 65.3px,calc(50% - 153.9px) 62.0px,calc(50% - 152.4px) 58.3px,calc(50% - 150.7px) 54.8px,calc(50% - 148.8px) 51.5px,calc(50% - 146.6px) 48.4px,calc(50% - 144.2px) 45.5px,calc(50% - 141.6px) 42.8px,calc(50% - 138.7px) 40.3px,calc(50% - 135.7px) 38.0px,calc(50% - 132.4px) 35.9px,calc(50% - 128.9px) 34.0px,calc(50% - 125.7px) 31.5px,calc(50% - 122.5px) 29.3px,calc(50% - 119.1px) 27.4px,calc(50% - 115.7px) 25.8px,calc(50% - 112.2px) 24.4px,calc(50% - 108.6px) 23.4px,calc(50% - 104.8px) 22.6px,calc(50% - 101.0px) 22.1px,calc(50% - 97.1px) 21.9px,calc(50% - 93.1px) 22.0px,calc(50% - 89.0px) 19.9px,calc(50% - 84.9px) 18.1px,calc(50% - 80.7px) 16.6px,calc(50% - 76.5px) 15.5px,calc(50% - 72.2px) 14.7px,calc(50% - 67.9px) 14.3px,calc(50% - 63.5px) 14.2px,calc(50% - 59.1px) 14.5px,calc(50% - 54.6px) 15.1px,calc(50% - 50.1px) 16.0px,calc(50% - 45.5px) 13.0px,calc(50% - 40.9px) 10.4px,calc(50% - 36.1px) 8.2px,calc(50% - 31.2px) 6.4px,calc(50% - 26.3px) 5.0px,calc(50% - 21.2px) 4.0px,calc(50% - 16.0px) 3.4px,calc(50% - 10.8px) 3.2px,calc(50% - 5.4px) 3.4px,calc(50% - 0.0px) 4.0px,calc(50% + 5.4px) 3.4px,calc(50% + 10.8px) 3.2px,calc(50% + 16.0px) 3.4px,calc(50% + 21.2px) 4.0px,calc(50% + 26.3px) 5.0px,calc(50% + 31.2px) 6.4px,calc(50% + 36.1px) 8.2px,calc(50% + 40.9px) 10.4px,calc(50% + 45.5px) 13.0px,calc(50% + 50.1px) 16.0px,calc(50% + 54.6px) 15.1px,calc(50% + 59.1px) 14.5px,calc(50% + 63.5px) 14.2px,calc(50% + 67.9px) 14.3px,calc(50% + 72.2px) 14.7px,calc(50% + 76.5px) 15.5px,calc(50% + 80.7px) 16.6px,calc(50% + 84.9px) 18.1px,calc(50% + 89.0px) 19.9px,calc(50% + 93.1px) 22.0px,calc(50% + 97.1px) 21.9px,calc(50% + 101.0px) 22.1px,calc(50% + 104.8px) 22.6px,calc(50% + 108.6px) 23.4px,calc(50% + 112.2px) 24.4px,calc(50% + 115.7px) 25.8px,calc(50% + 119.1px) 27.4px,calc(50% + 122.5px) 29.3px,calc(50% + 125.7px) 31.5px,calc(50% + 128.9px) 34.0px,calc(50% + 132.4px) 35.9px,calc(50% + 135.7px) 38.0px,calc(50% + 138.7px) 40.3px,calc(50% + 141.6px) 42.8px,calc(50% + 144.2px) 45.5px,calc(50% + 146.6px) 48.4px,calc(50% + 148.8px) 51.5px,calc(50% + 150.7px) 54.8px,calc(50% + 152.4px) 58.3px,calc(50% + 153.9px) 62.0px,calc(50% + 156.6px) 65.3px,calc(50% + 158.9px) 68.8px,calc(50% + 160.9px) 72.3px,calc(50% + 162.6px) 76.0px,calc(50% + 164.0px) 79.7px,calc(50% + 165.1px) 83.6px,calc(50% + 165.9px) 87.5px,calc(50% + 166.4px) 91.6px,calc(50% + 166.6px) 95.7px,calc(50% + 166.5px) 100.0px,calc(50% + 166.5px) 500.0px,calc(50% + 166.5px) 100%)" }} />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 sm:hidden bg-gradient-to-bl from-primary-900 via-primary-700 to-primary-900" style={{ clipPath: "polygon(calc(50% - 163.8px) 100%,calc(50% - 163.8px) 503.0px,calc(50% - 163.8px) 103.0px,calc(50% - 163.9px) 98.7px,calc(50% - 163.7px) 94.6px,calc(50% - 163.2px) 90.5px,calc(50% - 162.4px) 86.6px,calc(50% - 161.3px) 82.7px,calc(50% - 159.9px) 79.0px,calc(50% - 158.2px) 75.3px,calc(50% - 156.2px) 71.8px,calc(50% - 153.9px) 68.3px,calc(50% - 151.2px) 65.0px,calc(50% - 149.7px) 61.3px,calc(50% - 148.0px) 57.8px,calc(50% - 146.1px) 54.5px,calc(50% - 143.9px) 51.4px,calc(50% - 141.5px) 48.5px,calc(50% - 138.9px) 45.8px,calc(50% - 136.0px) 43.3px,calc(50% - 133.0px) 41.0px,calc(50% - 129.7px) 38.9px,calc(50% - 126.2px) 37.0px,calc(50% - 123.0px) 34.5px,calc(50% - 119.8px) 32.3px,calc(50% - 116.4px) 30.4px,calc(50% - 113.0px) 28.8px,calc(50% - 109.5px) 27.4px,calc(50% - 105.9px) 26.4px,calc(50% - 102.1px) 25.6px,calc(50% - 98.3px) 25.1px,calc(50% - 94.4px) 24.9px,calc(50% - 90.4px) 25.0px,calc(50% - 86.3px) 22.9px,calc(50% - 82.2px) 21.1px,calc(50% - 78.0px) 19.6px,calc(50% - 73.8px) 18.5px,calc(50% - 69.5px) 17.7px,calc(50% - 65.2px) 17.3px,calc(50% - 60.8px) 17.2px,calc(50% - 56.4px) 17.5px,calc(50% - 51.9px) 18.1px,calc(50% - 47.4px) 19.0px,calc(50% - 42.8px) 16.0px,calc(50% - 38.2px) 13.4px,calc(50% - 33.4px) 11.2px,calc(50% - 28.5px) 9.4px,calc(50% - 23.6px) 8.0px,calc(50% - 18.5px) 7.0px,calc(50% - 13.3px) 6.4px,calc(50% - 8.1px) 6.2px,calc(50% - 2.7px) 6.4px,calc(50% + 8.1px) 6.2px,calc(50% + 13.3px) 6.4px,calc(50% + 18.5px) 7.0px,calc(50% + 23.6px) 8.0px,calc(50% + 28.5px) 9.4px,calc(50% + 33.4px) 11.2px,calc(50% + 38.2px) 13.4px,calc(50% + 42.8px) 16.0px,calc(50% + 47.4px) 19.0px,calc(50% + 51.9px) 18.1px,calc(50% + 56.4px) 17.5px,calc(50% + 60.8px) 17.2px,calc(50% + 65.2px) 17.3px,calc(50% + 69.5px) 17.7px,calc(50% + 73.8px) 18.5px,calc(50% + 78.0px) 19.6px,calc(50% + 82.2px) 21.1px,calc(50% + 86.3px) 22.9px,calc(50% + 90.4px) 25.0px,calc(50% + 94.4px) 24.9px,calc(50% + 98.3px) 25.1px,calc(50% + 102.1px) 25.6px,calc(50% + 105.9px) 26.4px,calc(50% + 109.5px) 27.4px,calc(50% + 113.0px) 28.8px,calc(50% + 116.4px) 30.4px,calc(50% + 119.8px) 32.3px,calc(50% + 123.0px) 34.5px,calc(50% + 126.2px) 37.0px,calc(50% + 129.7px) 38.9px,calc(50% + 133.0px) 41.0px,calc(50% + 136.0px) 43.3px,calc(50% + 138.9px) 45.8px,calc(50% + 141.5px) 48.5px,calc(50% + 143.9px) 51.4px,calc(50% + 146.1px) 54.5px,calc(50% + 148.0px) 57.8px,calc(50% + 149.7px) 61.3px,calc(50% + 151.2px) 65.0px,calc(50% + 153.9px) 68.3px,calc(50% + 156.2px) 71.8px,calc(50% + 158.2px) 75.3px,calc(50% + 159.9px) 79.0px,calc(50% + 161.3px) 82.7px,calc(50% + 162.4px) 86.6px,calc(50% + 163.2px) 90.5px,calc(50% + 163.7px) 94.6px,calc(50% + 163.9px) 98.7px,calc(50% + 163.8px) 103.0px,calc(50% + 163.8px) 503.0px,calc(50% + 163.8px) 100%)" }} />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 hidden sm:block bg-gradient-to-b from-[#F8DE9A] via-[#E8B04A] to-[#B07A22]" style={{ clipPath: "polygon(calc(50% - 512.9px) 100%,calc(50% - 512.9px) 535.0px,calc(50% - 512.9px) 135.0px,calc(50% - 507.0px) 128.3px,calc(50% - 500.8px) 122.0px,calc(50% - 494.3px) 116.1px,calc(50% - 487.5px) 110.6px,calc(50% - 480.5px) 105.5px,calc(50% - 473.2px) 100.8px,calc(50% - 465.6px) 96.5px,calc(50% - 457.7px) 92.6px,calc(50% - 449.6px) 89.1px,calc(50% - 441.2px) 86.0px,calc(50% - 432.0px) 80.7px,calc(50% - 422.6px) 76.0px,calc(50% - 413.1px) 71.8px,calc(50% - 403.4px) 68.1px,calc(50% - 393.5px) 65.1px,calc(50% - 383.5px) 62.5px,calc(50% - 373.4px) 60.6px,calc(50% - 363.0px) 59.2px,calc(50% - 352.6px) 58.3px,calc(50% - 341.9px) 58.0px,calc(50% - 333.4px) 54.6px,calc(50% - 324.8px) 51.6px,calc(50% - 316.2px) 49.2px,calc(50% - 307.4px) 47.3px,calc(50% - 298.7px) 45.8px,calc(50% - 289.8px) 44.9px,calc(50% - 280.9px) 44.4px,calc(50% - 271.9px) 44.4px,calc(50% - 262.8px) 45.0px,calc(50% - 253.7px) 46.0px,calc(50% - 245.0px) 43.2px,calc(50% - 236.3px) 40.8px,calc(50% - 227.6px) 39.0px,calc(50% - 218.8px) 37.7px,calc(50% - 210.0px) 36.8px,calc(50% - 201.1px) 36.5px,calc(50% - 192.3px) 36.6px,calc(50% - 183.4px) 37.2px,calc(50% - 174.4px) 38.4px,calc(50% - 165.4px) 40.0px,calc(50% - 157.0px) 36.4px,calc(50% - 148.4px) 33.2px,calc(50% - 139.8px) 30.6px,calc(50% - 131.1px) 28.5px,calc(50% - 122.3px) 26.8px,calc(50% - 113.4px) 25.7px,calc(50% - 104.5px) 25.0px,calc(50% - 95.5px) 24.8px,calc(50% - 86.4px) 25.2px,calc(50% - 77.2px) 26.0px,calc(50% - 70.0px) 21.9px,calc(50% - 62.8px) 18.1px,calc(50% - 55.3px) 14.9px,calc(50% - 47.8px) 12.0px,calc(50% - 40.1px) 9.6px,calc(50% - 32.4px) 7.6px,calc(50% - 24.5px) 6.1px,calc(50% - 16.4px) 4.9px,calc(50% - 8.3px) 4.3px,calc(50% - 0.0px) 4.0px,calc(50% + 8.3px) 4.3px,calc(50% + 16.4px) 4.9px,calc(50% + 24.5px) 6.1px,calc(50% + 32.4px) 7.6px,calc(50% + 40.1px) 9.6px,calc(50% + 47.8px) 12.0px,calc(50% + 55.3px) 14.9px,calc(50% + 62.8px) 18.1px,calc(50% + 70.0px) 21.9px,calc(50% + 77.2px) 26.0px,calc(50% + 86.4px) 25.2px,calc(50% + 95.5px) 24.8px,calc(50% + 104.5px) 25.0px,calc(50% + 113.4px) 25.7px,calc(50% + 122.3px) 26.8px,calc(50% + 131.1px) 28.5px,calc(50% + 139.8px) 30.6px,calc(50% + 148.4px) 33.2px,calc(50% + 157.0px) 36.4px,calc(50% + 165.4px) 40.0px,calc(50% + 174.4px) 38.4px,calc(50% + 183.4px) 37.2px,calc(50% + 192.3px) 36.6px,calc(50% + 201.1px) 36.5px,calc(50% + 210.0px) 36.8px,calc(50% + 218.8px) 37.7px,calc(50% + 227.6px) 39.0px,calc(50% + 236.3px) 40.8px,calc(50% + 245.0px) 43.2px,calc(50% + 253.7px) 46.0px,calc(50% + 262.8px) 45.0px,calc(50% + 271.9px) 44.4px,calc(50% + 280.9px) 44.4px,calc(50% + 289.8px) 44.9px,calc(50% + 298.7px) 45.8px,calc(50% + 307.4px) 47.3px,calc(50% + 316.2px) 49.2px,calc(50% + 324.8px) 51.6px,calc(50% + 333.4px) 54.6px,calc(50% + 341.9px) 58.0px,calc(50% + 352.6px) 58.3px,calc(50% + 363.0px) 59.2px,calc(50% + 373.4px) 60.6px,calc(50% + 383.5px) 62.5px,calc(50% + 393.5px) 65.1px,calc(50% + 403.4px) 68.1px,calc(50% + 413.1px) 71.8px,calc(50% + 422.6px) 76.0px,calc(50% + 432.0px) 80.7px,calc(50% + 441.2px) 86.0px,calc(50% + 449.6px) 89.1px,calc(50% + 457.7px) 92.6px,calc(50% + 465.6px) 96.5px,calc(50% + 473.2px) 100.8px,calc(50% + 480.5px) 105.5px,calc(50% + 487.5px) 110.6px,calc(50% + 494.3px) 116.1px,calc(50% + 500.8px) 122.0px,calc(50% + 507.0px) 128.3px,calc(50% + 512.9px) 135.0px,calc(50% + 512.9px) 535.0px,calc(50% + 512.9px) 100%)" }} />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 hidden sm:block bg-gradient-to-bl from-primary-900 via-primary-700 to-primary-900" style={{ clipPath: "polygon(calc(50% - 503.9px) 100%,calc(50% - 503.9px) 545.0px,calc(50% - 503.9px) 145.0px,calc(50% - 498.0px) 138.3px,calc(50% - 491.8px) 132.0px,calc(50% - 485.3px) 126.1px,calc(50% - 478.5px) 120.6px,calc(50% - 471.5px) 115.5px,calc(50% - 464.2px) 110.8px,calc(50% - 456.6px) 106.5px,calc(50% - 448.7px) 102.6px,calc(50% - 440.6px) 99.1px,calc(50% - 432.2px) 96.0px,calc(50% - 423.0px) 90.7px,calc(50% - 413.6px) 86.0px,calc(50% - 404.1px) 81.8px,calc(50% - 394.4px) 78.1px,calc(50% - 384.5px) 75.1px,calc(50% - 374.5px) 72.5px,calc(50% - 364.4px) 70.6px,calc(50% - 354.0px) 69.2px,calc(50% - 343.6px) 68.3px,calc(50% - 332.9px) 68.0px,calc(50% - 324.4px) 64.6px,calc(50% - 315.8px) 61.6px,calc(50% - 307.2px) 59.2px,calc(50% - 298.4px) 57.3px,calc(50% - 289.7px) 55.8px,calc(50% - 280.8px) 54.9px,calc(50% - 271.9px) 54.4px,calc(50% - 262.9px) 54.4px,calc(50% - 253.8px) 55.0px,calc(50% - 244.7px) 56.0px,calc(50% - 236.0px) 53.2px,calc(50% - 227.3px) 50.8px,calc(50% - 218.6px) 49.0px,calc(50% - 209.8px) 47.7px,calc(50% - 201.0px) 46.8px,calc(50% - 192.1px) 46.5px,calc(50% - 183.3px) 46.6px,calc(50% - 174.4px) 47.2px,calc(50% - 165.4px) 48.4px,calc(50% - 156.4px) 50.0px,calc(50% - 148.0px) 46.4px,calc(50% - 139.4px) 43.2px,calc(50% - 130.8px) 40.6px,calc(50% - 122.1px) 38.5px,calc(50% - 113.3px) 36.8px,calc(50% - 104.4px) 35.7px,calc(50% - 95.5px) 35.0px,calc(50% - 86.5px) 34.8px,calc(50% - 77.4px) 35.2px,calc(50% - 68.2px) 36.0px,calc(50% - 61.0px) 31.9px,calc(50% - 53.8px) 28.1px,calc(50% - 46.3px) 24.9px,calc(50% - 38.8px) 22.0px,calc(50% - 31.1px) 19.6px,calc(50% - 23.4px) 17.6px,calc(50% - 15.5px) 16.1px,calc(50% - 7.4px) 14.9px,calc(50% + 15.5px) 16.1px,calc(50% + 23.4px) 17.6px,calc(50% + 31.1px) 19.6px,calc(50% + 38.8px) 22.0px,calc(50% + 46.3px) 24.9px,calc(50% + 53.8px) 28.1px,calc(50% + 61.0px) 31.9px,calc(50% + 68.2px) 36.0px,calc(50% + 77.4px) 35.2px,calc(50% + 86.5px) 34.8px,calc(50% + 95.5px) 35.0px,calc(50% + 104.4px) 35.7px,calc(50% + 113.3px) 36.8px,calc(50% + 122.1px) 38.5px,calc(50% + 130.8px) 40.6px,calc(50% + 139.4px) 43.2px,calc(50% + 148.0px) 46.4px,calc(50% + 156.4px) 50.0px,calc(50% + 165.4px) 48.4px,calc(50% + 174.4px) 47.2px,calc(50% + 183.3px) 46.6px,calc(50% + 192.1px) 46.5px,calc(50% + 201.0px) 46.8px,calc(50% + 209.8px) 47.7px,calc(50% + 218.6px) 49.0px,calc(50% + 227.3px) 50.8px,calc(50% + 236.0px) 53.2px,calc(50% + 244.7px) 56.0px,calc(50% + 253.8px) 55.0px,calc(50% + 262.9px) 54.4px,calc(50% + 271.9px) 54.4px,calc(50% + 280.8px) 54.9px,calc(50% + 289.7px) 55.8px,calc(50% + 298.4px) 57.3px,calc(50% + 307.2px) 59.2px,calc(50% + 315.8px) 61.6px,calc(50% + 324.4px) 64.6px,calc(50% + 332.9px) 68.0px,calc(50% + 343.6px) 68.3px,calc(50% + 354.0px) 69.2px,calc(50% + 364.4px) 70.6px,calc(50% + 374.5px) 72.5px,calc(50% + 384.5px) 75.1px,calc(50% + 394.4px) 78.1px,calc(50% + 404.1px) 81.8px,calc(50% + 413.6px) 86.0px,calc(50% + 423.0px) 90.7px,calc(50% + 432.2px) 96.0px,calc(50% + 440.6px) 99.1px,calc(50% + 448.7px) 102.6px,calc(50% + 456.6px) 106.5px,calc(50% + 464.2px) 110.8px,calc(50% + 471.5px) 115.5px,calc(50% + 478.5px) 120.6px,calc(50% + 485.3px) 126.1px,calc(50% + 491.8px) 132.0px,calc(50% + 498.0px) 138.3px,calc(50% + 503.9px) 145.0px,calc(50% + 503.9px) 545.0px,calc(50% + 503.9px) 100%)" }} />
          <div aria-hidden="true" className="pointer-events-none absolute -z-10 hidden sm:block" style={{ top: "0px", left: "calc(50% + -46% - 7px)" }}><div className="mx-auto h-9 w-px bg-[#E8B04A]" /><div className="h-7 w-3.5 rounded-t-full rounded-b-md bg-gradient-to-b from-[#F8DE9A] to-[#C98F2E] shadow-[0_0_10px_2px_rgba(232,176,74,0.5)]" /></div>
          <div aria-hidden="true" className="pointer-events-none absolute -z-10 hidden sm:block" style={{ top: "0px", left: "calc(50% + 46% - 7px)" }}><div className="mx-auto h-9 w-px bg-[#E8B04A]" /><div className="h-7 w-3.5 rounded-t-full rounded-b-md bg-gradient-to-b from-[#F8DE9A] to-[#C98F2E] shadow-[0_0_10px_2px_rgba(232,176,74,0.5)]" /></div>
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 opacity-[0.06] [background-image:radial-gradient(#E8B04A_1px,transparent_1px)] [background-size:14px_14px]" />
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <span className="size-2.5 animate-pulse rounded-full bg-white" />
              <span className="text-xs font-semibold text-white">الصلاة القادمة</span>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/40 bg-white/10 px-2.5 py-0.5 text-xs font-semibold text-white">
              <Icon name="clock" className="size-3.5" />
              <span>متبقي</span>
              <span className="tabular-nums" dir="ltr" aria-live="off">
                {schedule && now !== null ? formatCountdown(schedule.next.dateTime.getTime() - now) : "--:--:--"}
              </span>
            </span>
          </div>
          <div className="mt-4 flex items-end justify-between gap-3">
            <div>
              <h2 id="hero-prayer-title" className="text-3xl font-bold sm:text-4xl">{schedule?.next.label ?? "مواقيت اليوم"}</h2>
            </div>
            <p className="shrink-0 whitespace-nowrap text-2xl font-bold tabular-nums text-white sm:text-4xl" dir="ltr">
              {schedule ? formatPrayerTime(schedule.next.dateTime, settings.location.timezone) : "--:--"}
            </p>
          </div>
          {progress ? (
            <div className="mt-5 space-y-1.5">
              <div className="flex justify-between text-xs text-primary-300">
                <span>{progress.previous.label} <span dir="ltr" className="tabular-nums">{formatPrayerTime(progress.previous.dateTime, settings.location.timezone)}</span></span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-black/30" role="progressbar" aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full rounded-full bg-[#E8B04A] transition-all duration-700" style={{ width: `${progress.percent}%` }} />
              </div>
            </div>
          ) : null}
        </div>
      </section>

      <section className="space-y-2" aria-labelledby="prayer-strip-title">
        <div className="flex items-center justify-between px-1">
          <h3 id="prayer-strip-title" className="font-bold text-primary-900 dark:text-ink-night">صلوات اليوم</h3>
          <Link href="/prayer-times" className="flex items-center gap-0.5 text-xs font-semibold text-primary-700 dark:text-primary-300">
            كل المواقيت <Icon name="chevron" className="size-4 rotate-180" />
          </Link>
        </div>
        <div className="grid grid-cols-3 gap-2 lg:grid-cols-6 lg:gap-3">
          {schedule?.rows.map((row) => {
            const isNext = row.key === schedule.next.key;
            const isCurrent = !isNext && row.key === currentKey;
            const isSunrise = row.key === "sunrise";
            const isPassed = row.isPrayer && now !== null && row.dateTime.getTime() < now && !isNext && !isCurrent;
            const tile = isNext
              ? "border-2 border-gold bg-gold-light shadow-calm dark:bg-surface-night-high"
              : isCurrent
                ? "border border-primary-500 bg-primary-100 shadow-calm dark:bg-surface-night-high"
                : isSunrise
                  ? "border border-dashed border-outline bg-surface-canvas dark:border-outline-night dark:bg-surface-night-canvas"
                  : "border border-outline bg-surface dark:border-outline-night dark:bg-surface-night";
            const status = isNext ? "القادمة" : isCurrent ? "الحالية" : isSunrise ? "" : isPassed ? "انقضت" : "";
            return (
              <div key={row.key} className={`rounded-xl p-3 text-center ${tile} ${isPassed ? "opacity-60" : ""}`}>
                <span className={`block text-xs ${isNext || isCurrent ? "font-bold text-primary-900 dark:text-primary-300" : "text-ink-muted dark:text-ink-night-muted"}`}>{row.label}</span>
                <span className={`block text-sm font-bold tabular-nums ${isSunrise ? "text-ink-muted dark:text-ink-night-muted" : "text-ink dark:text-ink-night"}`} dir="ltr">{formatPrayerTime(row.dateTime, settings.location.timezone)}</span>
                <span className={`mt-0.5 block min-h-[0.9rem] text-[10px] ${isNext ? "font-bold text-gold dark:text-[#E8B04A]" : isCurrent ? "font-bold text-primary-700 dark:text-primary-300" : "text-ink-muted dark:text-ink-night-muted"}`}>{status}</span>
              </div>
            );
          }) ?? prayerDefinitions.map((row) => (
            <div key={row.key} className="animate-pulse rounded-xl border border-outline bg-surface p-3 text-center dark:border-outline-night dark:bg-surface-night">
              <span className="block text-xs text-ink-muted dark:text-ink-night-muted">{row.label}</span>
              <span dir="ltr" className="block text-sm text-ink-muted dark:text-ink-night-muted">--:--</span>
              <span className="block min-h-[0.9rem]" />
            </div>
          ))}
        </div>
        <p className="px-1 text-[10px] text-ink-muted dark:text-ink-night-muted">{schedule?.source === "ummahapi" ? "المصدر: UmmahAPI" : "حساب محلي"} · {settings.location.name}</p>
      </section>

      <section className="grid grid-cols-6 gap-3 xl:grid-cols-3 xl:auto-rows-fr xl:gap-4" aria-label="اختصاراتك اليومية">
        <Link href={lastRead ? `/quran?verse=${encodeURIComponent(lastRead.verseKey)}&page=${lastRead.page}` : "/quran?surah=1"} className="col-span-6 xl:col-span-1 block rounded-2xl border border-outline bg-surface p-4 shadow-calm transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night">
          <div className="flex flex-row-reverse items-center justify-between gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-100 text-primary-700 dark:bg-surface-night-high dark:text-primary-300"><Icon name="book" className="size-5" /></span>
            <div>
              <h2 className="font-bold text-primary-900 dark:text-ink-night">{lastRead ? "آخر قراءة" : "اجعل للقرآن نصيباً من يومك"}</h2>
              <p className="text-xs text-ink-muted dark:text-ink-night-muted">{lastRead ? `${prayerTitle(lastRead)} · صفحة ${lastRead.page}` : "ابدأ تلاوتك من أول المصحف، واحفظ موضعك لتعود إليه."}</p>
            </div>
          </div>
        </Link>

        <Link href="/listen" className="col-span-3 xl:col-span-1 flex flex-row-reverse items-center justify-between gap-1.5 rounded-2xl border border-outline bg-surface p-2 shadow-calm transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night sm:gap-2 sm:p-3 xl:gap-3 xl:p-4">
          <span className="grid size-6 shrink-0 place-items-center sm:size-8 xl:size-9 rounded-full bg-primary-100 text-primary-700 dark:bg-surface-night-high dark:text-primary-300"><Icon name="play" className="size-3.5 sm:size-5" /></span>
          <span className="min-w-0">
            <span className="block text-[11px] font-bold leading-tight text-primary-900 dark:text-ink-night sm:text-sm xl:text-base">الصوتيات</span>
            <span className="mt-0.5 block text-[9px] leading-snug text-ink-muted dark:text-ink-night-muted sm:text-[10px] xl:text-xs">الاستماع للقرآن</span>
          </span>
        </Link>

        <Link href={`/azkar?period=${azkarPeriod}`} className="col-span-3 xl:col-span-1 flex flex-row-reverse items-center justify-between gap-1.5 rounded-2xl border border-outline bg-surface p-2 shadow-calm transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night sm:gap-2 sm:p-3 xl:gap-3 xl:p-4">
          <span className="grid size-6 shrink-0 place-items-center sm:size-8 xl:size-9 rounded-full bg-gold-light text-gold dark:bg-surface-night-high dark:text-[#E8B04A]"><Icon name="sparkles" className="size-3.5 sm:size-5" /></span>
          <span className="min-w-0">
            <span className="block text-[11px] font-bold leading-tight text-primary-900 dark:text-ink-night sm:text-sm xl:text-base">أذكار {azkarLabel}</span>
            <span className="mt-0.5 block text-[9px] leading-snug text-ink-muted dark:text-ink-night-muted sm:text-[10px] xl:text-xs">الورد اليومي المقترح</span>
          </span>
        </Link>

        <Link href="/names" className="col-span-2 xl:col-span-1 flex flex-row-reverse items-center justify-between gap-1.5 rounded-2xl border border-outline bg-surface p-2 shadow-calm transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night sm:gap-2 sm:p-3 xl:gap-3 xl:p-4">
          <span className="grid size-6 shrink-0 place-items-center sm:size-8 xl:size-9 rounded-full bg-gold-light text-gold dark:bg-surface-night-high dark:text-[#E8B04A]"><Icon name="star" className="size-3.5 sm:size-5" /></span>
          <span className="min-w-0">
            <span className="block text-[11px] font-bold leading-tight text-primary-900 dark:text-ink-night sm:text-sm xl:text-base">أسماء الله الحسنى ٩٩</span>
          </span>
        </Link>

        <Link href="/zakat" className="col-span-2 xl:col-span-1 flex flex-row-reverse items-center justify-between gap-1.5 rounded-2xl border border-outline bg-surface p-2 shadow-calm transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night sm:gap-2 sm:p-3 xl:gap-3 xl:p-4">
          <span className="grid size-6 shrink-0 place-items-center sm:size-8 xl:size-9 rounded-full bg-primary-100 text-primary-700 dark:bg-surface-night-high dark:text-primary-300"><Icon name="sparkles" className="size-3.5 sm:size-5" /></span>
          <span className="min-w-0">
            <span className="block text-[11px] font-bold leading-tight text-primary-900 dark:text-ink-night sm:text-sm xl:text-base">حساب الزكاة</span>
            <span className="mt-0.5 block text-[9px] leading-snug text-ink-muted dark:text-ink-night-muted sm:text-[10px] xl:text-xs">المال والنصاب</span>
          </span>
        </Link>

        <Link href="/seerah" className="col-span-2 xl:col-span-1 flex flex-row-reverse items-center justify-between gap-1.5 rounded-2xl border border-outline bg-surface p-2 shadow-calm transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night sm:gap-2 sm:p-3 xl:gap-3 xl:p-4">
          <span className="grid size-6 shrink-0 place-items-center sm:size-8 xl:size-9 rounded-full bg-gold-light text-gold dark:bg-surface-night-high dark:text-[#E8B04A]"><Icon name="book" className="size-3.5 sm:size-5" /></span>
          <span className="min-w-0">
            <span className="block text-[11px] font-bold leading-tight text-primary-900 dark:text-ink-night sm:text-sm xl:text-base">السيرة النبوية</span>
            <span className="mt-0.5 block text-[9px] leading-snug text-ink-muted dark:text-ink-night-muted sm:text-[10px] xl:text-xs">محطات من حياته ﷺ</span>
          </span>
        </Link>
      </section>

      <p className="pb-2 text-center text-xs text-ink-muted dark:text-ink-night-muted">اللهم اجعل هذا اليوم عامراً بذكرك وشكرك وحسن عبادتك</p>

      {adviceList.length > 0 ? (
        <section className="space-y-2" aria-labelledby="advice-title">
          <h3 id="advice-title" className="px-1 font-bold text-primary-900 dark:text-ink-night">سنة اليوم</h3>
          {adviceList.map((item) => (
            <article key={item.id} className="rounded-2xl border border-outline bg-surface p-4 shadow-calm dark:border-outline-night dark:bg-surface-night">
              <div className="flex flex-row-reverse items-center justify-between gap-2.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-gold-light text-gold dark:bg-surface-night-high dark:text-[#E8B04A]"><Icon name="sparkles" className="size-3.5 sm:size-5" /></span>
                <div className="min-w-0 flex-1 mb-1">
                  <h2 className="font-bold text-primary-900 dark:text-ink-night pb-1">{item.title}</h2>
                  <p className="text-xs text-ink-muted dark:text-ink-night-muted">{item.when}</p>
                </div>
              </div>
              {[item.narrator && item.url ? { text: item.text, narrator: item.narrator, source: item.source ?? "", number: item.number ?? "", url: item.url, grade: item.grade } : null, ...(item.more ?? [])].map((h, index) =>
                h ? (
                  <div key={index} className={index > 0 ? "mt-3 border-t border-outline pt-3 dark:border-outline-night" : ""}>
                    <p lang="ar" className={`${index > 0 ? "" : "mt-3 "}font-quran text-lg leading-[2.1] text-primary-900 dark:text-ink-night sm:text-[1.25rem]`}>{h.text}</p>
                    <p className="mt-2 text-xs leading-6 text-ink-muted dark:text-ink-night-muted">
                      عن {h.narrator} رضي الله عنه · {h.source} · حديث {adviceNumber(h.number)} ·{" "}
                      <a href={h.url} target="_blank" rel="noreferrer" className="font-semibold text-primary-700 underline dark:text-primary-300">المصدر</a>
                      {h.grade ? <> · الدرجة: {h.grade}</> : null}
                    </p>
                  </div>
                ) : null,
              )}
              {!item.narrator && item.text ? <p lang="ar" className="mt-3 font-quran text-lg leading-[2.1] text-primary-900 dark:text-ink-night sm:text-xl">{item.text}</p> : null}
              {item.sacred ? (
                <div className="mt-3 rounded-xl bg-gold-light/60 p-3 dark:bg-surface-night-high">
                  <p className="text-sm font-bold text-primary-900 dark:text-ink-night">قال تعالى في الأشهر الحرم ({item.sacred.month} منها):</p>
                  <p lang="ar" className="mt-1 font-quran text-lg leading-[2.1] text-primary-900 dark:text-ink-night">{item.sacred.verse}</p>
                  <p className="text-xs leading-6 text-ink-muted dark:text-ink-night-muted">
                    {item.sacred.ref} ·{" "}
                    <a href={item.sacred.url} target="_blank" rel="noreferrer" className="font-semibold text-primary-700 underline dark:text-primary-300">المصدر</a>
                  </p>
                </div>
              ) : null}
            </article>
          ))}
        </section>
      ) : null}
    </div>
  );
}
