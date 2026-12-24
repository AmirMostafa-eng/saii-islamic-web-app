"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import { daysUntilRamadan, hijriParts, isLastTenNights, isRamadan, nextFastingEvent } from "@/lib/hijri";
import { formatBearing, localQibla } from "@/lib/qibla";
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
  return `سورة ${surahNames[surah] ?? `رقم ${surah}`} · صفحة ${lastRead.page} · الآية ${ayah}`;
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

const compassPoints = ["شمال", "شمال شرق", "شرق", "جنوب شرق", "جنوب", "جنوب غرب", "غرب", "شمال غرب"];

function compassLabel(bearing: number) {
  return compassPoints[Math.round((((bearing % 360) + 360) % 360) / 45) % 8];
}

function splitPeriod(value: string) {
  const parts = value.trim().split(" ");
  if (parts.length < 2) return { time: value, period: "" };
  return { time: parts.slice(0, -1).join(" "), period: parts[parts.length - 1] };
}

export function HomeDashboard() {
  const [now, setNow] = useState<number | null>(null);
  const [lastRead, setLastRead] = useState<LastRead | null>(null);
  const [settings, setSettings] = useState<PrayerSettings>(defaultSettings);
  const [apiDay, setApiDay] = useState<PrayerDay | null>(null);
  const [ayah, setAyah] = useState<{ key: string; text: string } | null>(null);
  const todayDate = now === null ? "" : dateInTimeZone(now, settings.location.timezone);
  const schedule = useMemo(() => {
    if (now === null || !todayDate) return null;
    const day = apiDay?.date === todayDate ? apiDay : localPrayerDay(settings.location, settings, todayDate);
    const next = day.entries.find((entry) => entry.isPrayer && entry.dateTime.getTime() > now);
    if (next) return { rows: day.entries, next, nextDate: todayDate, source: day.source };
    const [year, month, date] = todayDate.split("-").map(Number);
    const tomorrow = new Date(Date.UTC(year, month - 1, date + 1));
    const tomorrowDate = `${tomorrow.getUTCFullYear()}-${String(tomorrow.getUTCMonth() + 1).padStart(2, "0")}-${String(tomorrow.getUTCDate()).padStart(2, "0")}`;
    const tomorrowSchedule = localPrayerDay(settings.location, settings, tomorrowDate);
    // after Isha the next prayer is tomorrow's Fajr: the countdown still runs to it, but
    // no row of today's day is marked as the next one until the clock passes midnight
    return { rows: day.entries, next: tomorrowSchedule.entries[0], nextDate: tomorrowDate, source: day.source };
  }, [apiDay, now, settings, todayDate]);

  const progress = useMemo(() => {
    if (!schedule || now === null || !todayDate) return null;
    const day = apiDay?.date === todayDate ? apiDay : localPrayerDay(settings.location, settings, todayDate);
    const prayers = day.entries.filter((entry) => entry.isPrayer && entry.dateTime.getTime() <= now);
    let previous = prayers[prayers.length - 1];
    let previousDate = todayDate;
    if (!previous) {
      const [year, month, date] = todayDate.split("-").map(Number);
      const y = new Date(Date.UTC(year, month - 1, date - 1));
      const yesterdayDate = `${y.getUTCFullYear()}-${String(y.getUTCMonth() + 1).padStart(2, "0")}-${String(y.getUTCDate()).padStart(2, "0")}`;
      const yesterday = localPrayerDay(settings.location, settings, yesterdayDate).entries.filter((entry) => entry.isPrayer);
      previous = yesterday[yesterday.length - 1];
      previousDate = yesterdayDate;
    }
    const start = previous.dateTime.getTime();
    const end = schedule.next.dateTime.getTime();
    const percent = Math.min(100, Math.max(0, Math.round(((now - start) / (end - start)) * 100)));
    return { previous, previousDate, percent };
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

  // the ayah shown on the last-read card comes from the page the reader already
  // fetches for that verse; if it does not arrive the card still works without it
  useEffect(() => {
    if (!lastRead) return;
    let active = true;
    const verseKey = lastRead.verseKey;
    fetch(`/api/quran/page/${lastRead.page}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (!active || !payload) return;
        const verses: Array<{ verse_key?: string; words?: Array<{ verse_key?: string; text_uthmani?: string; char_type_name?: string }> }> = payload.verses ?? [];
        const verse = verses.find((entry) => entry.verse_key === verseKey);
        const words = (verse?.words ?? payload.data?.words ?? []) as Array<{ verse_key?: string; text_uthmani?: string; char_type_name?: string }>;
        const text = words
          .filter((word) => word.char_type_name !== "end" && word.text_uthmani && (!word.verse_key || word.verse_key === verseKey))
          .map((word) => word.text_uthmani)
          .join(" ")
          .trim();
        setAyah(text ? { key: verseKey, text } : null);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [lastRead]);

  const ayahText = lastRead && ayah?.key === lastRead.verseKey ? ayah.text : null;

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

  // the date under the next prayer is that prayer's own day, so a Fajr that belongs to
  // tomorrow is never shown under today's date
  const heroMoment = schedule ? schedule.next.dateTime.getTime() : now;
  const heroDate = heroMoment === null
    ? ""
    : new Intl.DateTimeFormat("ar-EG", {
        weekday: "long",
        day: "numeric",
        month: "long",
        timeZone: settings.location.timezone,
      }).format(heroMoment);
  const heroHijriDate = heroMoment === null
    ? ""
    : new Intl.DateTimeFormat("ar-EG-u-ca-islamic-umalqura", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: settings.location.timezone,
      }).format(heroMoment);
  const hour = now === null ? 12 : Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: settings.location.timezone }).format(now)) % 24;
  const azkarPeriod = hour < 12 ? "morning" : "evening";
  const azkarLabel = hour < 12 ? "الصباح" : "المساء";
  const currentKey = progress?.previous.key;
  // a prayer is only marked inside the day it belongs to: after Isha nothing of today is
  // "next", and past midnight yesterday's Isha is no longer "current"
  const currentIsToday = progress?.previousDate === todayDate;
  const nextIsToday = schedule?.nextDate === todayDate;
  const nextTime = schedule ? splitPeriod(formatPrayerTime(schedule.next.dateTime, settings.location.timezone)) : null;
  const previousTime = progress ? splitPeriod(formatPrayerTime(progress.previous.dateTime, settings.location.timezone)) : null;
  const qibla = localQibla(settings.location);
  const methodName = calculationMethodName(settings.calcMethod);

  const shortcuts = [
    { href: "/listen", title: "الصوتيات", sub: "الاستماع للقرآن", icon: "play" as const, gold: false },
    { href: `/azkar?period=${azkarPeriod}`, title: `أذكار ${azkarLabel}`, sub: "الورد اليومي", icon: "sparkles" as const, gold: true },
    { href: "/names", title: "أسماء الله الحسنى", sub: "٩٩ اسمًا", icon: "star8" as const, gold: true },
    { href: "/zakat", title: "حساب الزكاة", sub: "المال والنصاب", icon: "coins" as const, gold: false },
    { href: "/seerah", title: "السيرة النبوية", sub: "محطات من حياته ﷺ", icon: "book" as const, gold: false },
    { href: "/qibla", title: "القبلة", sub: `${formatBearing(qibla.bearing)}° ${compassLabel(qibla.bearing)}`, icon: "compass" as const, gold: true },
  ];

  // Ramadan card: in Ramadan it counts to suhoor/iftar, the rest of the year
  // it counts the days left until Ramadan; both from the same local times.
  const ramadanCard = (() => {
    if (now === null || !todayDate) return null;
    const hijri = hijriParts(now, settings.location.timezone);
    if (isRamadan(hijri)) {
      const today = localPrayerDay(settings.location, settings, todayDate);
      const [year, month, date] = todayDate.split("-").map(Number);
      const tomorrowDate = new Date(Date.UTC(year, month - 1, date + 1)).toISOString().slice(0, 10);
      const event = nextFastingEvent(now, today, localPrayerDay(settings.location, settings, tomorrowDate));
      return {
        title: `رمضان · اليوم ${hijri.day.toLocaleString("ar-EG")}${isLastTenNights(hijri) ? " · العشر الأواخر" : ""}`,
        sub: `${event.label} بعد ${formatCountdown(event.at.getTime() - now)}`,
      };
    }
    const remaining = daysUntilRamadan(now, settings.location.timezone);
    return {
      title: "رمضان والتاريخ الهجري",
      sub: remaining > 0 ? `متبقي ${remaining.toLocaleString("ar-EG")} ${remaining === 1 ? "يوم" : "يومًا"} على رمضان` : "السحور والإفطار والجدول الشهري",
    };
  })();

  return (
    <div className="-mx-4 -my-6 px-[18px] pb-28 pt-2 sm:-mx-6 lg:mx-0 lg:my-0 lg:px-0 lg:pb-0 lg:pt-0">
      <div className="lg:mx-auto lg:max-w-[1120px]">
      {/* phone: the location pill sits under the header, as in the approved design */}
      <div className="flex justify-center pb-2 lg:hidden">
        <span className="inline-flex items-center gap-2 rounded-full border border-outline bg-surface-paper px-3 py-1.5 text-[11px] font-medium text-ink-muted dark:border-outline-night dark:bg-surface-night-paper dark:text-ink-night-muted">
          <Icon name="location" className="size-3.5 text-gold" />
          {settings.location.name} · {methodName}
        </span>
      </div>

      {/* laptop keeps the app's own page heading */}
      <div className="hidden items-end justify-between gap-6 pb-5 lg:flex">
        <div>
          <h1 className="font-messiri text-[26px] font-semibold leading-[1.34] text-primary-900 dark:text-ink-night">يومك أقرب إلى السكينة</h1>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-outline bg-surface-paper px-4 py-2 text-sm font-medium text-ink-muted dark:border-outline-night dark:bg-surface-night-paper dark:text-ink-night-muted">
          <Icon name="location" className="size-4 text-gold" />
          {settings.location.name} · {methodName}
        </span>
      </div>

      <div className="space-y-2 lg:space-y-4">
        <section aria-labelledby="hero-prayer-title" className="home-hero">
          <div className="home-hero-photo" aria-hidden="true" />
          <div className="home-hero-scrim" aria-hidden="true" />
          <div className="home-hero-arch" aria-hidden="true" />
          <div className="relative flex h-[196px] flex-col px-[26px] pb-3 pt-[34px] lg:h-auto lg:min-h-[248px] lg:px-14 lg:pb-3 lg:pt-14">
            <div className="flex items-center justify-between px-4 lg:px-2">
              <span className="flex items-center gap-1.5 text-[10px] font-medium text-[#F3EBD6] lg:text-[clamp(13.5px,1.3vw,16px)]">
                <span className="size-1.5 rounded-full bg-white shadow-[0_0_0_3px_rgba(255,255,255,0.18)] lg:size-2" />
                الصلاة القادمة
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-white/30 bg-white/10 px-2 py-[3px] text-[9.5px] font-medium text-white lg:gap-1.5 lg:px-3 lg:py-0.5 lg:text-[clamp(13px,1.25vw,15.5px)]">
                <Icon name="clock" className="size-[11px]" />
                متبقي
                <b className="font-bold tracking-[0.4px]" dir="ltr" aria-live="off">
                  {schedule && now !== null ? formatCountdown(schedule.next.dateTime.getTime() - now) : "--:--:--"}
                </b>
              </span>
            </div>
            <div className="mt-1 text-center">
              <h2 id="hero-prayer-title" className="text-[29px] font-bold leading-[1.2] tracking-[-0.4px] text-white lg:text-[clamp(40px,3.55vw,44px)]">
                {schedule?.next.label ?? "مواقيت اليوم"}
              </h2>
              <p className="text-[19px] font-bold leading-tight text-[#F8DE9A] lg:text-[clamp(26px,2.25vw,28px)]">
                <span dir="ltr">{nextTime?.time ?? "--:--"}</span> <span className="text-[12px] lg:text-[clamp(15px,1.3vw,16px)]">{nextTime?.period}</span>
              </p>
              <p className="mt-[3px] text-[9.5px] tracking-[0.1px] text-[#BCD3D8] lg:mt-1 lg:text-[clamp(13.5px,1.2vw,15px)]">
                {heroDate}
                {heroHijriDate ? ` · ${heroHijriDate}` : ""}
              </p>
            </div>
            <div className="mt-auto px-1.5">
              <div className="flex items-center justify-between text-[9px] text-[#C9DDE1] lg:text-[clamp(13px,1.25vw,15px)]">
                <span>
                  {progress?.previous.label} <b className="font-medium" dir="ltr">{previousTime?.time}</b>
                </span>
                <span>
                  {schedule?.next.label} <b className="font-medium" dir="ltr">{nextTime?.time}</b>
                </span>
              </div>
              <div className="mt-[5px] h-1 overflow-hidden rounded-full bg-black/30 lg:mt-[5px] lg:h-[5px]" role="progressbar" aria-valuenow={progress?.percent ?? 0} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full rounded-full transition-all duration-700" style={{ width: `${progress?.percent ?? 0}%`, background: "var(--home-gold-bar)" }} />
              </div>
            </div>
          </div>
        </section>

        <section className="home-rail" aria-label="مواقيت اليوم">
          {(schedule?.rows ?? prayerDefinitions.map((row) => ({ ...row, dateTime: new Date(), isPrayer: row.key !== "sunrise" }))).map((row) => {
            const isNext = nextIsToday && row.key === schedule?.next.key;
            const isCurrent = !isNext && currentIsToday && row.key === currentKey;
            const isSunrise = row.key === "sunrise";
            const time = schedule ? formatPrayerTime(row.dateTime, settings.location.timezone) : "--:--";
            return (
              <div key={row.key} className="relative z-[1] flex flex-col items-center">
                <span
                  className={`h-[18px] text-[10px] leading-[18px] lg:h-[22px] lg:text-[12px] lg:leading-[22px] ${
                    isNext
                      ? "font-bold text-gold dark:text-primary-300"
                      : isCurrent
                        ? "font-bold text-primary-700 dark:text-primary-300"
                        : "font-medium text-ink-muted dark:text-ink-night-muted"
                  }`}
                >
                  {row.label}
                </span>
                <span
                  className={`rounded-full ${
                    isNext
                      ? "my-px size-3 border border-[#C98F2E] bg-[#E8B04A] shadow-[0_0_0_4px_rgba(232,176,74,0.22)] lg:size-[15px]"
                      : isCurrent
                        ? "my-[3px] size-2 border border-primary-500 bg-primary-500 shadow-[0_0_0_4px_rgba(31,116,136,0.14)] lg:size-2.5"
                        : isSunrise
                          ? "my-[3px] size-2 border border-dashed border-outline-strong bg-surface-canvas dark:border-outline-night-strong dark:bg-surface-night-canvas lg:size-2.5"
                          : "my-[3px] size-2 border-[1.3px] border-outline-strong bg-surface-canvas dark:border-outline-night-strong dark:bg-surface-night-canvas lg:size-2.5"
                  }`}
                />
                <span
                  className={`text-[10.5px] lg:text-[12.5px] ${isNext ? "font-bold text-primary-900 dark:text-ink-night" : "font-medium text-ink-muted dark:text-ink-night-muted"}`}
                  dir="ltr"
                >
                  {time}
                </span>
              </div>
            );
          })}
        </section>

        <p className="px-1 text-[10px] font-medium text-ink-muted dark:text-ink-night-muted lg:text-[12px]">حساب محلي · {settings.location.name}</p>

        {/* the whole card is the link: no progress bar and no arrow button */}
        <Link
          href={lastRead ? `/quran?verse=${encodeURIComponent(lastRead.verseKey)}&page=${lastRead.page}` : "/quran?surah=1"}
          aria-label={lastRead ? `تابع القراءة من ${prayerTitle(lastRead)}` : "ابدأ القراءة من سورة الفاتحة"}
          className="block rounded-[22px] border border-outline bg-surface px-3 py-3 shadow-calm transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night dark:hover:border-primary-500 lg:px-6 lg:py-4"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full border border-[#EFE0BE] bg-gold-light px-2 py-0.5 text-[9px] font-bold tracking-[0.1px] text-gold dark:border-outline-night dark:bg-surface-night-high dark:text-primary-300 lg:px-3 lg:py-1 lg:text-[11px]">
              {lastRead ? "آخر قراءة" : "ابدأ التلاوة"}
            </span>
            <span className="text-[9px] font-medium text-ink-muted dark:text-ink-night-muted lg:text-[12px]">
              {lastRead ? prayerTitle(lastRead) : "لم تحدد موضعاً بعد"}
            </span>
          </div>
          {ayahText ? (
            <p lang="ar" className="font-quran my-[6px] text-[14px] leading-[1.8] text-primary-900 dark:text-ink-night lg:my-2.5 lg:text-[20px] lg:leading-[1.9]">
              {ayahText}
            </p>
          ) : (
            <p className="mt-2 text-[11px] leading-relaxed text-ink-muted dark:text-ink-night-muted lg:mt-3 lg:text-[13px]">
              {lastRead ? "افتح المصحف لتكمل من حيث توقفت." : "ابدأ تلاوتك من أول المصحف، واحفظ موضعك لتعود إليه."}
            </p>
          )}
        </Link>

        <Link
          href="/ramadan"
          aria-label="رمضان والتاريخ الهجري: السحور والإفطار والعد التنازلي"
          className="flex items-center gap-2 rounded-[22px] border border-[#EFE0BE] bg-gold-light px-3 py-3 shadow-calm transition hover:border-gold dark:border-outline-night dark:bg-surface-night lg:px-6 lg:py-4"
        >
          <span className="grid size-[23px] shrink-0 place-items-center rounded-full bg-surface text-gold dark:bg-surface-night-high dark:text-primary-300 lg:size-9">
            <Icon name="moon" className="size-[13px] lg:size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] font-bold leading-[1.3] text-primary-900 dark:text-ink-night lg:text-[14px]">{ramadanCard?.title ?? "رمضان والتاريخ الهجري"}</span>
            <span className="mt-px block text-[9px] leading-[1.3] text-ink-muted dark:text-ink-night-muted lg:text-[12px]">{ramadanCard?.sub ?? "السحور والإفطار والجدول الشهري"}</span>
          </span>
          <Icon name="chevron" className="size-3 shrink-0 text-gold lg:size-4" />
        </Link>

        <section className="grid auto-rows-fr grid-cols-3 gap-[7px] lg:gap-4" aria-label="اختصاراتك اليومية">
          {shortcuts.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="flex min-h-[51px] items-center gap-1 rounded-[15px] border border-outline bg-surface px-[7px] py-[9px] shadow-calm transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night dark:hover:border-primary-500 lg:min-h-[78px] lg:gap-3 lg:rounded-[18px] lg:px-4 lg:py-4"
            >
              <span
                className={`grid size-[23px] shrink-0 place-items-center rounded-full lg:size-9 ${
                  item.gold
                    ? "bg-gold-light text-gold dark:bg-surface-night-high dark:text-primary-300"
                    : "bg-primary-100 text-primary-700 dark:bg-surface-night-high dark:text-primary-300"
                }`}
              >
                <Icon name={item.icon} className="size-[13px] lg:size-5" />
              </span>
              <span className="min-w-0 flex-1 lg:flex-none">
                <span className="block text-[9px] font-bold leading-[1.25] text-primary-900 dark:text-ink-night lg:text-[13px]">{item.title}</span>
                <span className="mt-px block text-[7.5px] leading-[1.15] text-ink-muted dark:text-ink-night-muted lg:mt-1 lg:text-[11px]">{item.sub}</span>
              </span>
            </Link>
          ))}
        </section>

        {adviceList.length > 0 ? (
          <section aria-labelledby="advice-title" className="rounded-[22px] border border-outline bg-surface px-3 pb-2 pt-[9px] shadow-calm dark:border-outline-night dark:bg-surface-night lg:px-6 lg:py-5">
            <div className="flex items-center justify-between gap-2">
              <h2
                id="advice-title"
                className="rounded-full border border-[#EFE0BE] bg-gold-light px-2 py-0.5 text-[9px] font-bold tracking-[0.1px] text-gold dark:border-outline-night dark:bg-surface-night-high dark:text-primary-300 lg:px-3 lg:py-1 lg:text-[11px]"
              >
                فرصتك الآن
              </h2>
              {adviceList[0].when.trim().length <= 24 ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#D3E4E8] bg-primary-100 px-[7px] py-0.5 text-[9px] font-semibold text-primary-700 dark:border-outline-night dark:bg-surface-night-high dark:text-primary-300 lg:px-3 lg:py-1 lg:text-[11px]">
                  <Icon name="moon" className="size-2.5 lg:size-3.5" />
                  {adviceList[0].when}
                </span>
              ) : null}
            </div>
            {adviceList.map((item, index) => (
              <div key={item.id} className={index > 0 ? "mt-2 border-t border-[#EFE7D3] pt-2 dark:border-outline-night lg:mt-4 lg:pt-4" : ""}>
                <p lang="ar" className="font-quran mt-[5px] text-[13px] leading-[1.95] text-primary-900 dark:text-ink-night lg:mt-3 lg:text-[18px] lg:leading-[2]">
                  {item.text}
                </p>
                {(item.more ?? []).map((extra) => (
                  <p key={extra.text} lang="ar" className="font-quran mt-2 text-[13px] leading-[1.95] text-primary-900 dark:text-ink-night lg:text-[18px] lg:leading-[2]">
                    {extra.text}
                  </p>
                ))}
                <div className="flex items-center justify-between gap-2 text-[8.5px] text-ink-muted dark:text-ink-night-muted lg:mt-1 lg:text-[12px]">
                  <span>
                    {item.narrator ? `عن ${item.narrator} رضي الله عنه` : ""}
                    {item.grade ? ` · ${item.grade}` : ""}
                  </span>
                  <span className="font-semibold text-primary-700 dark:text-primary-300">
                    {item.source}
                    {item.number ? ` ${adviceNumber(item.number)}` : ""}
                  </span>
                </div>
              </div>
            ))}
          </section>
        ) : null}
      </div>
      </div>
    </div>
  );
}
