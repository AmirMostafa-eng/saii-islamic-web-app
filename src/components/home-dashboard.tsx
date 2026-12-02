"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import { dateInTimeZone, fetchPrayerDay, formatPrayerTime, localPrayerDay, prayerDefinitions, type PrayerDay } from "@/lib/prayer-times";
import { formatDistance, localQibla } from "@/lib/qibla";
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
  const qibla = useMemo(() => localQibla(settings.location), [settings.location]);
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
        <div className="relative isolate overflow-hidden rounded-2xl border border-primary-500/25 bg-gradient-to-bl from-primary-900 via-primary-700 to-primary-900 p-5 text-white shadow-calm sm:p-6 lg:p-8">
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
                <span>انقضى من {progress.previous.label} {progress.percent}٪</span>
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

      <section className="grid gap-4 lg:grid-cols-12" aria-label="اختصاراتك اليومية">
        <Link href={lastRead ? `/quran?verse=${encodeURIComponent(lastRead.verseKey)}&page=${lastRead.page}` : "/quran?surah=1"} className="block rounded-2xl border border-outline bg-surface p-4 shadow-calm transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night lg:col-span-12 lg:p-6">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-lg bg-primary-100 text-primary-700 dark:bg-surface-night-high dark:text-primary-300"><Icon name="book" className="size-5" /></span>
            <div>
              <h2 className="font-bold text-primary-900 dark:text-ink-night">{lastRead ? "آخر قراءة" : "اجعل للقرآن نصيباً من يومك"}</h2>
              <p className="text-xs text-ink-muted dark:text-ink-night-muted">{lastRead ? `${prayerTitle(lastRead)} · صفحة ${lastRead.page}` : "ابدأ تلاوتك من أول المصحف، واحفظ موضعك لتعود إليه."}</p>
            </div>
          </div>
        </Link>

        <div className="grid grid-cols-3 gap-3 lg:col-span-12 lg:gap-4">
          <Link href="/qibla" className="flex flex-row-reverse items-center justify-between gap-2 rounded-2xl border border-outline bg-surface p-3 shadow-calm transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night lg:gap-3 lg:p-4">
            <span className="grid size-8 shrink-0 place-items-center lg:size-9 rounded-full bg-primary-100 text-primary-700 dark:bg-surface-night-high dark:text-primary-300"><Icon name="compass" className="size-5" /></span>
            <span className="min-w-0">
              <span className="block text-sm font-bold text-primary-900 dark:text-ink-night lg:text-base">بوصلة القبلة</span>
              <span className="block text-[10px] leading-snug text-ink-muted dark:text-ink-night-muted lg:text-xs">{formatDistance(qibla.distanceKm)} كم إلى الكعبة</span>
            </span>
          </Link>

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
