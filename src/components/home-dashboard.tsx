"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import { dateInTimeZone, fetchPrayerDay, formatPrayerTime, localPrayerDay, prayerDefinitions, type PrayerDay } from "@/lib/prayer-times";
import { defaultSettings, getLastRead, getSettings, type LastRead, type PrayerSettings } from "@/lib/storage";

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
  const knownSurahs: Record<number, string> = { 1: "الفاتحة", 2: "البقرة", 18: "الكهف", 36: "يس", 55: "الرحمن", 67: "الملك" };
  return `سورة ${knownSurahs[surah] ?? `رقم ${surah}`} · الآية ${ayah}`;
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

  const hijriDate = now === null
    ? ""
    : new Intl.DateTimeFormat("ar-EG-u-ca-islamic", {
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
      <div className="hidden flex-col gap-1 lg:flex lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="mb-1 text-sm font-medium text-gold">{todayLabel || settings.location.name}</p>
          <h1 className="text-3xl font-bold tracking-tight text-primary-900 dark:text-ink-night">يومك أقرب إلى السكينة</h1>
          <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">{hijriDate ? `${hijriDate} هـ` : "نسأل الله أن يتقبل طاعتكم"}</p>
        </div>
        <p className="flex items-center gap-2 rounded-full border border-outline bg-surface px-4 py-2 text-sm text-ink-muted dark:border-outline-night dark:bg-surface-night dark:text-ink-night-muted">
          <Icon name="location" className="size-4 text-gold" /> {settings.location.name} · {calculationMethodName(settings.calcMethod)}
        </p>
      </div>

      <section aria-labelledby="hero-prayer-title">
        <div className="relative isolate overflow-hidden rounded-2xl border border-primary-500/25 bg-[#0B2B34] px-10 pt-11 pb-5 text-white shadow-calm sm:px-16 sm:py-6 lg:px-32 lg:py-8">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 opacity-80" style={{ backgroundImage: "url(\"data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><g fill='none' stroke='%231C5563' stroke-width='1.6'><rect x='14' y='14' width='36' height='36'/><rect x='14' y='14' width='36' height='36' transform='rotate(45 32 32)'/><circle cx='32' cy='32' r='9'/><path d='M0 0L14 14M64 0L50 14M0 64L14 50M64 64L50 50'/></g></svg>\")", backgroundSize: "64px 64px", backgroundPosition: "center top" }} />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 sm:hidden bg-gradient-to-b from-[#F8DE9A] via-[#E8B04A] to-[#B07A22]" style={{ clipPath: "polygon(calc(50% - 166.5px) 100%,calc(50% - 166.5px) 500.0px,calc(50% - 166.5px) 100.0px,calc(50% - 166.6px) 95.7px,calc(50% - 166.4px) 91.6px,calc(50% - 165.9px) 87.5px,calc(50% - 165.1px) 83.6px,calc(50% - 164.0px) 79.7px,calc(50% - 162.6px) 76.0px,calc(50% - 160.9px) 72.3px,calc(50% - 158.9px) 68.8px,calc(50% - 156.6px) 65.3px,calc(50% - 153.9px) 62.0px,calc(50% - 152.4px) 58.3px,calc(50% - 150.7px) 54.8px,calc(50% - 148.8px) 51.5px,calc(50% - 146.6px) 48.4px,calc(50% - 144.2px) 45.5px,calc(50% - 141.6px) 42.8px,calc(50% - 138.7px) 40.3px,calc(50% - 135.7px) 38.0px,calc(50% - 132.4px) 35.9px,calc(50% - 128.9px) 34.0px,calc(50% - 125.7px) 31.5px,calc(50% - 122.5px) 29.3px,calc(50% - 119.1px) 27.4px,calc(50% - 115.7px) 25.8px,calc(50% - 112.2px) 24.4px,calc(50% - 108.6px) 23.4px,calc(50% - 104.8px) 22.6px,calc(50% - 101.0px) 22.1px,calc(50% - 97.1px) 21.9px,calc(50% - 93.1px) 22.0px,calc(50% - 89.0px) 19.9px,calc(50% - 84.9px) 18.1px,calc(50% - 80.7px) 16.6px,calc(50% - 76.5px) 15.5px,calc(50% - 72.2px) 14.7px,calc(50% - 67.9px) 14.3px,calc(50% - 63.5px) 14.2px,calc(50% - 59.1px) 14.5px,calc(50% - 54.6px) 15.1px,calc(50% - 50.1px) 16.0px,calc(50% - 45.5px) 13.0px,calc(50% - 40.9px) 10.4px,calc(50% - 36.1px) 8.2px,calc(50% - 31.2px) 6.4px,calc(50% - 26.3px) 5.0px,calc(50% - 21.2px) 4.0px,calc(50% - 16.0px) 3.4px,calc(50% - 10.8px) 3.2px,calc(50% - 5.4px) 3.4px,calc(50% - 0.0px) 4.0px,calc(50% + 5.4px) 3.4px,calc(50% + 10.8px) 3.2px,calc(50% + 16.0px) 3.4px,calc(50% + 21.2px) 4.0px,calc(50% + 26.3px) 5.0px,calc(50% + 31.2px) 6.4px,calc(50% + 36.1px) 8.2px,calc(50% + 40.9px) 10.4px,calc(50% + 45.5px) 13.0px,calc(50% + 50.1px) 16.0px,calc(50% + 54.6px) 15.1px,calc(50% + 59.1px) 14.5px,calc(50% + 63.5px) 14.2px,calc(50% + 67.9px) 14.3px,calc(50% + 72.2px) 14.7px,calc(50% + 76.5px) 15.5px,calc(50% + 80.7px) 16.6px,calc(50% + 84.9px) 18.1px,calc(50% + 89.0px) 19.9px,calc(50% + 93.1px) 22.0px,calc(50% + 97.1px) 21.9px,calc(50% + 101.0px) 22.1px,calc(50% + 104.8px) 22.6px,calc(50% + 108.6px) 23.4px,calc(50% + 112.2px) 24.4px,calc(50% + 115.7px) 25.8px,calc(50% + 119.1px) 27.4px,calc(50% + 122.5px) 29.3px,calc(50% + 125.7px) 31.5px,calc(50% + 128.9px) 34.0px,calc(50% + 132.4px) 35.9px,calc(50% + 135.7px) 38.0px,calc(50% + 138.7px) 40.3px,calc(50% + 141.6px) 42.8px,calc(50% + 144.2px) 45.5px,calc(50% + 146.6px) 48.4px,calc(50% + 148.8px) 51.5px,calc(50% + 150.7px) 54.8px,calc(50% + 152.4px) 58.3px,calc(50% + 153.9px) 62.0px,calc(50% + 156.6px) 65.3px,calc(50% + 158.9px) 68.8px,calc(50% + 160.9px) 72.3px,calc(50% + 162.6px) 76.0px,calc(50% + 164.0px) 79.7px,calc(50% + 165.1px) 83.6px,calc(50% + 165.9px) 87.5px,calc(50% + 166.4px) 91.6px,calc(50% + 166.6px) 95.7px,calc(50% + 166.5px) 100.0px,calc(50% + 166.5px) 500.0px,calc(50% + 166.5px) 100%)" }} />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 sm:hidden bg-gradient-to-bl from-primary-900 via-primary-700 to-primary-900" style={{ clipPath: "polygon(calc(50% - 159.3px) 100%,calc(50% - 159.3px) 508.0px,calc(50% - 159.3px) 108.0px,calc(50% - 159.4px) 103.7px,calc(50% - 159.2px) 99.6px,calc(50% - 158.7px) 95.5px,calc(50% - 157.9px) 91.6px,calc(50% - 156.8px) 87.7px,calc(50% - 155.4px) 84.0px,calc(50% - 153.7px) 80.3px,calc(50% - 151.7px) 76.8px,calc(50% - 149.4px) 73.3px,calc(50% - 146.7px) 70.0px,calc(50% - 145.2px) 66.3px,calc(50% - 143.5px) 62.8px,calc(50% - 141.6px) 59.5px,calc(50% - 139.4px) 56.4px,calc(50% - 137.0px) 53.5px,calc(50% - 134.4px) 50.8px,calc(50% - 131.5px) 48.3px,calc(50% - 128.5px) 46.0px,calc(50% - 125.2px) 43.9px,calc(50% - 121.7px) 42.0px,calc(50% - 118.5px) 39.5px,calc(50% - 115.3px) 37.3px,calc(50% - 111.9px) 35.4px,calc(50% - 108.5px) 33.8px,calc(50% - 105.0px) 32.4px,calc(50% - 101.4px) 31.4px,calc(50% - 97.6px) 30.6px,calc(50% - 93.8px) 30.1px,calc(50% - 89.9px) 29.9px,calc(50% - 85.9px) 30.0px,calc(50% - 81.8px) 27.9px,calc(50% - 77.7px) 26.1px,calc(50% - 73.5px) 24.6px,calc(50% - 69.3px) 23.5px,calc(50% - 65.0px) 22.7px,calc(50% - 60.7px) 22.3px,calc(50% - 56.3px) 22.2px,calc(50% - 51.9px) 22.5px,calc(50% - 47.4px) 23.1px,calc(50% - 42.9px) 24.0px,calc(50% - 38.3px) 21.0px,calc(50% - 33.7px) 18.4px,calc(50% - 28.9px) 16.2px,calc(50% - 24.0px) 14.4px,calc(50% - 19.1px) 13.0px,calc(50% - 14.0px) 12.0px,calc(50% - 8.8px) 11.4px,calc(50% - 3.6px) 11.2px,calc(50% + 8.8px) 11.4px,calc(50% + 14.0px) 12.0px,calc(50% + 19.1px) 13.0px,calc(50% + 24.0px) 14.4px,calc(50% + 28.9px) 16.2px,calc(50% + 33.7px) 18.4px,calc(50% + 38.3px) 21.0px,calc(50% + 42.9px) 24.0px,calc(50% + 47.4px) 23.1px,calc(50% + 51.9px) 22.5px,calc(50% + 56.3px) 22.2px,calc(50% + 60.7px) 22.3px,calc(50% + 65.0px) 22.7px,calc(50% + 69.3px) 23.5px,calc(50% + 73.5px) 24.6px,calc(50% + 77.7px) 26.1px,calc(50% + 81.8px) 27.9px,calc(50% + 85.9px) 30.0px,calc(50% + 89.9px) 29.9px,calc(50% + 93.8px) 30.1px,calc(50% + 97.6px) 30.6px,calc(50% + 101.4px) 31.4px,calc(50% + 105.0px) 32.4px,calc(50% + 108.5px) 33.8px,calc(50% + 111.9px) 35.4px,calc(50% + 115.3px) 37.3px,calc(50% + 118.5px) 39.5px,calc(50% + 121.7px) 42.0px,calc(50% + 125.2px) 43.9px,calc(50% + 128.5px) 46.0px,calc(50% + 131.5px) 48.3px,calc(50% + 134.4px) 50.8px,calc(50% + 137.0px) 53.5px,calc(50% + 139.4px) 56.4px,calc(50% + 141.6px) 59.5px,calc(50% + 143.5px) 62.8px,calc(50% + 145.2px) 66.3px,calc(50% + 146.7px) 70.0px,calc(50% + 149.4px) 73.3px,calc(50% + 151.7px) 76.8px,calc(50% + 153.7px) 80.3px,calc(50% + 155.4px) 84.0px,calc(50% + 156.8px) 87.7px,calc(50% + 157.9px) 91.6px,calc(50% + 158.7px) 95.5px,calc(50% + 159.2px) 99.6px,calc(50% + 159.4px) 103.7px,calc(50% + 159.3px) 108.0px,calc(50% + 159.3px) 508.0px,calc(50% + 159.3px) 100%)" }} />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 hidden sm:block bg-gradient-to-b from-[#F8DE9A] via-[#E8B04A] to-[#B07A22]" style={{ clipPath: "polygon(calc(50% - 512.9px) 100%,calc(50% - 512.9px) 535.0px,calc(50% - 512.9px) 135.0px,calc(50% - 507.0px) 128.3px,calc(50% - 500.8px) 122.0px,calc(50% - 494.3px) 116.1px,calc(50% - 487.5px) 110.6px,calc(50% - 480.5px) 105.5px,calc(50% - 473.2px) 100.8px,calc(50% - 465.6px) 96.5px,calc(50% - 457.7px) 92.6px,calc(50% - 449.6px) 89.1px,calc(50% - 441.2px) 86.0px,calc(50% - 432.0px) 80.7px,calc(50% - 422.6px) 76.0px,calc(50% - 413.1px) 71.8px,calc(50% - 403.4px) 68.1px,calc(50% - 393.5px) 65.1px,calc(50% - 383.5px) 62.5px,calc(50% - 373.4px) 60.6px,calc(50% - 363.0px) 59.2px,calc(50% - 352.6px) 58.3px,calc(50% - 341.9px) 58.0px,calc(50% - 333.4px) 54.6px,calc(50% - 324.8px) 51.6px,calc(50% - 316.2px) 49.2px,calc(50% - 307.4px) 47.3px,calc(50% - 298.7px) 45.8px,calc(50% - 289.8px) 44.9px,calc(50% - 280.9px) 44.4px,calc(50% - 271.9px) 44.4px,calc(50% - 262.8px) 45.0px,calc(50% - 253.7px) 46.0px,calc(50% - 245.0px) 43.2px,calc(50% - 236.3px) 40.8px,calc(50% - 227.6px) 39.0px,calc(50% - 218.8px) 37.7px,calc(50% - 210.0px) 36.8px,calc(50% - 201.1px) 36.5px,calc(50% - 192.3px) 36.6px,calc(50% - 183.4px) 37.2px,calc(50% - 174.4px) 38.4px,calc(50% - 165.4px) 40.0px,calc(50% - 157.0px) 36.4px,calc(50% - 148.4px) 33.2px,calc(50% - 139.8px) 30.6px,calc(50% - 131.1px) 28.5px,calc(50% - 122.3px) 26.8px,calc(50% - 113.4px) 25.7px,calc(50% - 104.5px) 25.0px,calc(50% - 95.5px) 24.8px,calc(50% - 86.4px) 25.2px,calc(50% - 77.2px) 26.0px,calc(50% - 70.0px) 21.9px,calc(50% - 62.8px) 18.1px,calc(50% - 55.3px) 14.9px,calc(50% - 47.8px) 12.0px,calc(50% - 40.1px) 9.6px,calc(50% - 32.4px) 7.6px,calc(50% - 24.5px) 6.1px,calc(50% - 16.4px) 4.9px,calc(50% - 8.3px) 4.3px,calc(50% - 0.0px) 4.0px,calc(50% + 8.3px) 4.3px,calc(50% + 16.4px) 4.9px,calc(50% + 24.5px) 6.1px,calc(50% + 32.4px) 7.6px,calc(50% + 40.1px) 9.6px,calc(50% + 47.8px) 12.0px,calc(50% + 55.3px) 14.9px,calc(50% + 62.8px) 18.1px,calc(50% + 70.0px) 21.9px,calc(50% + 77.2px) 26.0px,calc(50% + 86.4px) 25.2px,calc(50% + 95.5px) 24.8px,calc(50% + 104.5px) 25.0px,calc(50% + 113.4px) 25.7px,calc(50% + 122.3px) 26.8px,calc(50% + 131.1px) 28.5px,calc(50% + 139.8px) 30.6px,calc(50% + 148.4px) 33.2px,calc(50% + 157.0px) 36.4px,calc(50% + 165.4px) 40.0px,calc(50% + 174.4px) 38.4px,calc(50% + 183.4px) 37.2px,calc(50% + 192.3px) 36.6px,calc(50% + 201.1px) 36.5px,calc(50% + 210.0px) 36.8px,calc(50% + 218.8px) 37.7px,calc(50% + 227.6px) 39.0px,calc(50% + 236.3px) 40.8px,calc(50% + 245.0px) 43.2px,calc(50% + 253.7px) 46.0px,calc(50% + 262.8px) 45.0px,calc(50% + 271.9px) 44.4px,calc(50% + 280.9px) 44.4px,calc(50% + 289.8px) 44.9px,calc(50% + 298.7px) 45.8px,calc(50% + 307.4px) 47.3px,calc(50% + 316.2px) 49.2px,calc(50% + 324.8px) 51.6px,calc(50% + 333.4px) 54.6px,calc(50% + 341.9px) 58.0px,calc(50% + 352.6px) 58.3px,calc(50% + 363.0px) 59.2px,calc(50% + 373.4px) 60.6px,calc(50% + 383.5px) 62.5px,calc(50% + 393.5px) 65.1px,calc(50% + 403.4px) 68.1px,calc(50% + 413.1px) 71.8px,calc(50% + 422.6px) 76.0px,calc(50% + 432.0px) 80.7px,calc(50% + 441.2px) 86.0px,calc(50% + 449.6px) 89.1px,calc(50% + 457.7px) 92.6px,calc(50% + 465.6px) 96.5px,calc(50% + 473.2px) 100.8px,calc(50% + 480.5px) 105.5px,calc(50% + 487.5px) 110.6px,calc(50% + 494.3px) 116.1px,calc(50% + 500.8px) 122.0px,calc(50% + 507.0px) 128.3px,calc(50% + 512.9px) 135.0px,calc(50% + 512.9px) 535.0px,calc(50% + 512.9px) 100%)" }} />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 hidden sm:block bg-gradient-to-bl from-primary-900 via-primary-700 to-primary-900" style={{ clipPath: "polygon(calc(50% - 503.9px) 100%,calc(50% - 503.9px) 545.0px,calc(50% - 503.9px) 145.0px,calc(50% - 498.0px) 138.3px,calc(50% - 491.8px) 132.0px,calc(50% - 485.3px) 126.1px,calc(50% - 478.5px) 120.6px,calc(50% - 471.5px) 115.5px,calc(50% - 464.2px) 110.8px,calc(50% - 456.6px) 106.5px,calc(50% - 448.7px) 102.6px,calc(50% - 440.6px) 99.1px,calc(50% - 432.2px) 96.0px,calc(50% - 423.0px) 90.7px,calc(50% - 413.6px) 86.0px,calc(50% - 404.1px) 81.8px,calc(50% - 394.4px) 78.1px,calc(50% - 384.5px) 75.1px,calc(50% - 374.5px) 72.5px,calc(50% - 364.4px) 70.6px,calc(50% - 354.0px) 69.2px,calc(50% - 343.6px) 68.3px,calc(50% - 332.9px) 68.0px,calc(50% - 324.4px) 64.6px,calc(50% - 315.8px) 61.6px,calc(50% - 307.2px) 59.2px,calc(50% - 298.4px) 57.3px,calc(50% - 289.7px) 55.8px,calc(50% - 280.8px) 54.9px,calc(50% - 271.9px) 54.4px,calc(50% - 262.9px) 54.4px,calc(50% - 253.8px) 55.0px,calc(50% - 244.7px) 56.0px,calc(50% - 236.0px) 53.2px,calc(50% - 227.3px) 50.8px,calc(50% - 218.6px) 49.0px,calc(50% - 209.8px) 47.7px,calc(50% - 201.0px) 46.8px,calc(50% - 192.1px) 46.5px,calc(50% - 183.3px) 46.6px,calc(50% - 174.4px) 47.2px,calc(50% - 165.4px) 48.4px,calc(50% - 156.4px) 50.0px,calc(50% - 148.0px) 46.4px,calc(50% - 139.4px) 43.2px,calc(50% - 130.8px) 40.6px,calc(50% - 122.1px) 38.5px,calc(50% - 113.3px) 36.8px,calc(50% - 104.4px) 35.7px,calc(50% - 95.5px) 35.0px,calc(50% - 86.5px) 34.8px,calc(50% - 77.4px) 35.2px,calc(50% - 68.2px) 36.0px,calc(50% - 61.0px) 31.9px,calc(50% - 53.8px) 28.1px,calc(50% - 46.3px) 24.9px,calc(50% - 38.8px) 22.0px,calc(50% - 31.1px) 19.6px,calc(50% - 23.4px) 17.6px,calc(50% - 15.5px) 16.1px,calc(50% - 7.4px) 14.9px,calc(50% + 15.5px) 16.1px,calc(50% + 23.4px) 17.6px,calc(50% + 31.1px) 19.6px,calc(50% + 38.8px) 22.0px,calc(50% + 46.3px) 24.9px,calc(50% + 53.8px) 28.1px,calc(50% + 61.0px) 31.9px,calc(50% + 68.2px) 36.0px,calc(50% + 77.4px) 35.2px,calc(50% + 86.5px) 34.8px,calc(50% + 95.5px) 35.0px,calc(50% + 104.4px) 35.7px,calc(50% + 113.3px) 36.8px,calc(50% + 122.1px) 38.5px,calc(50% + 130.8px) 40.6px,calc(50% + 139.4px) 43.2px,calc(50% + 148.0px) 46.4px,calc(50% + 156.4px) 50.0px,calc(50% + 165.4px) 48.4px,calc(50% + 174.4px) 47.2px,calc(50% + 183.3px) 46.6px,calc(50% + 192.1px) 46.5px,calc(50% + 201.0px) 46.8px,calc(50% + 209.8px) 47.7px,calc(50% + 218.6px) 49.0px,calc(50% + 227.3px) 50.8px,calc(50% + 236.0px) 53.2px,calc(50% + 244.7px) 56.0px,calc(50% + 253.8px) 55.0px,calc(50% + 262.9px) 54.4px,calc(50% + 271.9px) 54.4px,calc(50% + 280.8px) 54.9px,calc(50% + 289.7px) 55.8px,calc(50% + 298.4px) 57.3px,calc(50% + 307.2px) 59.2px,calc(50% + 315.8px) 61.6px,calc(50% + 324.4px) 64.6px,calc(50% + 332.9px) 68.0px,calc(50% + 343.6px) 68.3px,calc(50% + 354.0px) 69.2px,calc(50% + 364.4px) 70.6px,calc(50% + 374.5px) 72.5px,calc(50% + 384.5px) 75.1px,calc(50% + 394.4px) 78.1px,calc(50% + 404.1px) 81.8px,calc(50% + 413.6px) 86.0px,calc(50% + 423.0px) 90.7px,calc(50% + 432.2px) 96.0px,calc(50% + 440.6px) 99.1px,calc(50% + 448.7px) 102.6px,calc(50% + 456.6px) 106.5px,calc(50% + 464.2px) 110.8px,calc(50% + 471.5px) 115.5px,calc(50% + 478.5px) 120.6px,calc(50% + 485.3px) 126.1px,calc(50% + 491.8px) 132.0px,calc(50% + 498.0px) 138.3px,calc(50% + 503.9px) 145.0px,calc(50% + 503.9px) 545.0px,calc(50% + 503.9px) 100%)" }} />
          <div aria-hidden="true" className="pointer-events-none absolute -z-10 hidden sm:block" style={{ top: "0px", left: "calc(50% + -46% - 7px)" }}><div className="mx-auto h-9 w-px bg-[#E8B04A]" /><div className="h-7 w-3.5 rounded-t-full rounded-b-md bg-gradient-to-b from-[#F8DE9A] to-[#C98F2E] shadow-[0_0_10px_2px_rgba(232,176,74,0.5)]" /></div>
          <div aria-hidden="true" className="pointer-events-none absolute -z-10 hidden sm:block" style={{ top: "0px", left: "calc(50% + 46% - 7px)" }}><div className="mx-auto h-9 w-px bg-[#E8B04A]" /><div className="h-7 w-3.5 rounded-t-full rounded-b-md bg-gradient-to-b from-[#F8DE9A] to-[#C98F2E] shadow-[0_0_10px_2px_rgba(232,176,74,0.5)]" /></div>
          <div aria-hidden="true" className="pointer-events-none absolute -z-10 sm:hidden" style={{ top: "0px", left: "calc(50% + -46.5% - 7px)" }}><div className="mx-auto h-9 w-px bg-[#E8B04A]" /><div className="h-7 w-3.5 rounded-t-full rounded-b-md bg-gradient-to-b from-[#F8DE9A] to-[#C98F2E] shadow-[0_0_10px_2px_rgba(232,176,74,0.5)]" /></div>
          <div aria-hidden="true" className="pointer-events-none absolute -z-10 sm:hidden" style={{ top: "0px", left: "calc(50% + 46.5% - 7px)" }}><div className="mx-auto h-9 w-px bg-[#E8B04A]" /><div className="h-7 w-3.5 rounded-t-full rounded-b-md bg-gradient-to-b from-[#F8DE9A] to-[#C98F2E] shadow-[0_0_10px_2px_rgba(232,176,74,0.5)]" /></div>
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 opacity-[0.06] [background-image:radial-gradient(#E8B04A_1px,transparent_1px)] [background-size:14px_14px]" />
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <span className="size-2.5 animate-pulse rounded-full bg-[#E8B04A]" />
              <span className="text-xs font-semibold text-[#E8B04A]">الصلاة القادمة</span>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E8B04A]/30 bg-[#E8B04A]/15 px-2.5 py-0.5 text-xs font-semibold text-[#E8B04A]">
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
              <p className="mt-0.5 text-sm text-primary-100">الأذان القادم بحسب {calculationMethodName(settings.calcMethod)}</p>
            </div>
            <p className="shrink-0 whitespace-nowrap text-2xl font-bold tabular-nums text-[#E8B04A] sm:text-4xl" dir="ltr">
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
            const status = isNext ? "القادمة" : isCurrent ? "الحالية" : isSunrise ? "ليست صلاة" : isPassed ? "انقضت" : "";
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

      <section className="grid gap-4 lg:grid-cols-12 xl:grid-cols-3" aria-label="اختصاراتك اليومية">
        <Link href={lastRead ? `/quran?verse=${encodeURIComponent(lastRead.verseKey)}&page=${lastRead.page}` : "/quran?surah=1"} className="block rounded-2xl border border-outline bg-surface p-4 shadow-calm transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night lg:col-span-12 lg:p-6 xl:col-span-1 xl:p-4">
          <div className="flex flex-row-reverse items-center justify-between gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-100 text-primary-700 dark:bg-surface-night-high dark:text-primary-300"><Icon name="book" className="size-5" /></span>
            <div>
              <h2 className="font-bold text-primary-900 dark:text-ink-night">{lastRead ? "آخر قراءة" : "اجعل للقرآن نصيباً من يومك"}</h2>
              <p className="text-xs text-ink-muted dark:text-ink-night-muted">{lastRead ? `${prayerTitle(lastRead)} · صفحة ${lastRead.page}` : "ابدأ تلاوتك من أول المصحف، واحفظ موضعك لتعود إليه."}</p>
            </div>
          </div>
        </Link>

        <div className="grid grid-cols-2 gap-3 lg:col-span-12 lg:gap-4 xl:col-span-2">
          <Link href={`/azkar?period=${azkarPeriod}`} className="order-first flex flex-row-reverse items-center justify-between gap-2 rounded-2xl border border-outline bg-surface p-3 shadow-calm transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night lg:gap-3 lg:p-4">
            <span className="grid size-8 shrink-0 place-items-center lg:size-9 rounded-full bg-gold-light text-gold dark:bg-surface-night-high dark:text-[#E8B04A]"><Icon name="sparkles" className="size-5" /></span>
            <span className="min-w-0">
              <span className="block text-sm font-bold text-primary-900 dark:text-ink-night lg:text-base">أذكار {azkarLabel}</span>
              <span className="block text-[10px] leading-snug text-ink-muted dark:text-ink-night-muted lg:text-xs">الورد اليومي المقترح</span>
            </span>
          </Link>

          <article className="flex flex-row-reverse items-center justify-between gap-2 rounded-2xl border border-outline bg-surface p-3 shadow-calm dark:border-outline-night dark:bg-surface-night lg:gap-3 lg:p-4">
            <span className="grid size-8 shrink-0 place-items-center lg:size-9 rounded-full bg-primary-100 text-primary-700 dark:bg-surface-night-high dark:text-primary-300"><Icon name="play" className="size-5" /></span>
            <span className="min-w-0">
              <span className="block text-sm font-bold text-primary-900 dark:text-ink-night lg:text-base">الصوتيات</span>
              <span className="block text-[10px] leading-snug text-ink-muted dark:text-ink-night-muted lg:text-xs">الاستماع للقرآن</span>
            </span>
          </article>
        </div>
      </section>

      <p className="pb-2 text-center text-xs text-ink-muted dark:text-ink-night-muted">اللهم اجعل هذا اليوم عامراً بذكرك وشكرك وحسن عبادتك</p>
    </div>
  );
}
