"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import { dateInTimeZone, fetchPrayerDay, formatPrayerTime, localPrayerDay, prayerDefinitions, type PrayerDay } from "@/lib/prayer-times";
import { formatBearing, formatDistance, localQibla } from "@/lib/qibla";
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

  return (
    <div className="space-y-6 lg:space-y-8">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-1 text-sm font-medium text-gold">{todayLabel || settings.location.name}</p>
          <h1 className="text-2xl font-bold tracking-tight text-primary-900 dark:text-ink-night sm:text-3xl">يومك أقرب إلى السكينة</h1>
          <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">{hijriDate ? `${hijriDate} هـ` : "نسأل الله أن يتقبل طاعتكم"}</p>
        </div>
        <p className="hidden items-center gap-2 rounded-full border border-outline bg-surface px-4 py-2 text-sm text-ink-muted dark:border-outline-night dark:bg-surface-night dark:text-ink-night-muted sm:flex">
          <Icon name="location" className="size-4 text-gold" /> {settings.location.name} · {calculationMethodName(settings.calcMethod)}
        </p>
      </div>

      <section className="grid gap-5 xl:grid-cols-[1.15fr_1fr]" aria-label="مواقيت الصلاة">
        <article className="relative isolate overflow-hidden rounded-[24px] bg-primary-900 p-6 text-white shadow-calm sm:p-8">
          <div aria-hidden="true" className="absolute -left-16 -top-24 -z-10 size-72 rounded-full border border-white/10" />
          <div aria-hidden="true" className="absolute -left-6 -top-14 -z-10 size-52 rounded-full border border-white/10" />
          <div className="flex items-center justify-between gap-3">
            <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-white">الصلاة القادمة</span>
            <span className="text-xs text-primary-100">{calculationMethodName(settings.calcMethod)}</span>
          </div>
          <div className="mt-7 flex flex-col justify-between gap-7 sm:flex-row sm:items-end">
            <div>
              <p className="text-sm text-primary-100">استعد للقاء ربك</p>
              <h2 className="mt-1 text-3xl font-bold sm:text-4xl">{schedule?.next.label ?? "مواقيت اليوم"}</h2>
              <p className="mt-3 text-lg font-semibold text-white">{schedule ? formatPrayerTime(schedule.next.dateTime, settings.location.timezone) : "جارٍ حساب المواقيت"}</p>
            </div>
            <div className="sm:text-left">
              <p className="text-sm text-primary-100">الوقت المتبقي</p>
              <p className="mt-1 font-mono text-3xl font-semibold tracking-wider text-[#E8B04A]" dir="ltr" aria-live="off">
                {schedule && now !== null ? formatCountdown(schedule.next.dateTime.getTime() - now) : "--:--:--"}
              </p>
            </div>
          </div>
          <Link href="/prayer-times" className="mt-7 inline-flex min-h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-semibold transition hover:bg-white/20 focus-visible:outline-white">
            عرض مواقيت الصلاة <Icon name="arrow" className="size-4 rotate-180" />
          </Link>
        </article>

        <article className="rounded-[24px] border border-outline bg-surface p-5 shadow-calm dark:border-outline-night dark:bg-surface-night sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-primary-900 dark:text-ink-night">مواقيت صلاة اليوم</h2>
              <p className="mt-1 text-xs text-ink-muted dark:text-ink-night-muted">التوقيت المحلي · {settings.location.name}</p>
            </div>
            <span className="rounded-full bg-primary-100 px-3 py-1 text-[11px] font-bold text-primary-900 dark:bg-surface-night-high dark:text-primary-300">{schedule?.source === "ummahapi" ? "UmmahAPI" : "حساب محلي"}</span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-2 2xl:grid-cols-3">
            {schedule?.rows.map((row) => {
              const isNext = row.key === schedule.next.key;
              const isPassed = row.isPrayer && now !== null && row.dateTime.getTime() < now && !isNext;
              return (
                <div key={row.key} className={`flex min-h-[4.4rem] items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 ${isNext ? "border-primary-500 bg-primary-100 dark:bg-surface-night-high" : "border-outline bg-surface-canvas dark:border-outline-night dark:bg-surface-night-canvas"} ${row.key === "sunrise" ? "opacity-75" : ""}`}>
                  <span>
                    <span className={`block text-sm font-semibold ${isNext ? "text-primary-900 dark:text-primary-300" : "text-ink dark:text-ink-night"}`}>{row.label}</span>
                    {row.key === "sunrise" ? <span className="text-[10px] text-ink-muted dark:text-ink-night-muted">ليست صلاة</span> : isNext ? <span className="text-[10px] font-semibold text-primary-700 dark:text-primary-300">القادمة</span> : null}
                  </span>
                  <span className={`text-sm font-semibold tabular-nums ${isPassed ? "text-ink-muted dark:text-ink-night-muted" : "text-ink dark:text-ink-night"}`} dir="ltr">{formatPrayerTime(row.dateTime, settings.location.timezone)}</span>
                </div>
              );
            }) ?? prayerDefinitions.map((row) => (
              <div key={row.key} className="flex min-h-[4.4rem] animate-pulse items-center justify-between rounded-2xl border border-outline bg-surface-canvas px-3 dark:border-outline-night dark:bg-surface-night-canvas">
                <span className="text-sm font-semibold">{row.label}{row.key === "sunrise" ? <small className="block text-[10px] font-normal">ليست صلاة</small> : null}</span>
                <span dir="ltr" className="text-sm text-ink-muted dark:text-ink-night-muted">--:--</span>
              </div>
            ))}
          </div>
        </article>
      </section>

      <section className="grid gap-5 lg:grid-cols-12" aria-label="اختصاراتك اليومية">
        <article className="flex flex-col rounded-[24px] border border-outline bg-surface p-6 shadow-calm dark:border-outline-night dark:bg-surface-night lg:col-span-12 sm:p-7">
          <div className="flex items-start justify-between gap-4">
            <div>
              <span className="mb-3 grid size-11 place-items-center rounded-2xl bg-gold-light text-gold dark:bg-surface-night-high dark:text-[#E8B04A]"><Icon name="book" className="size-5" /></span>
              <p className="text-xs font-semibold text-gold">وردك من القرآن الكريم</p>
              <h2 className="mt-1 text-xl font-bold text-primary-900 dark:text-ink-night">{lastRead ? "متابعة القراءة" : "اجعل للقرآن نصيباً من يومك"}</h2>
              <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">{lastRead ? prayerTitle(lastRead) : "ابدأ تلاوتك من أول المصحف، واحفظ موضعك لتعود إليه."}</p>
            </div>
            <span className="hidden rounded-full border border-outline px-3 py-1 text-xs text-ink-muted dark:border-outline-night dark:text-ink-night-muted sm:inline-flex">{lastRead ? `صفحة ${lastRead.page}` : "بداية مباركة"}</span>
          </div>
          <div className="mt-auto pt-7">
            <Link href={lastRead ? `/quran?verse=${encodeURIComponent(lastRead.verseKey)}&page=${lastRead.page}` : "/quran?surah=1"} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary-700 px-6 text-sm font-bold text-white transition hover:bg-primary-900">
              {lastRead ? "تابع التلاوة" : "ابدأ القراءة"}<Icon name="arrow" className="size-4 rotate-180" />
            </Link>
          </div>
        </article>

        <article className="rounded-[24px] border border-outline bg-surface p-6 shadow-calm dark:border-outline-night dark:bg-surface-night lg:col-span-6 sm:p-7">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-2xl bg-primary-100 text-primary-700 dark:bg-surface-night-high dark:text-primary-300"><Icon name="sparkles" className="size-5" /></span>
            <div>
              <p className="text-xs font-semibold text-gold">لحظات ذكر</p>
              <h2 className="text-lg font-bold text-primary-900 dark:text-ink-night">أذكار تحفظ يومك</h2>
            </div>
          </div>
          <p className="mt-4 text-sm leading-7 text-ink-muted dark:text-ink-night-muted">ابدأ يومك بذكر الله، واختمه بما يطمئن قلبك.</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Link href="/azkar?period=morning" className="flex min-h-12 items-center justify-between gap-2 rounded-2xl border border-outline bg-surface-canvas px-3 text-sm font-semibold text-primary-900 transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night-canvas dark:text-primary-300">
              أذكار الصباح <Icon name="chevron" className="size-4 rotate-180" />
            </Link>
            <Link href="/azkar?period=evening" className="flex min-h-12 items-center justify-between gap-2 rounded-2xl border border-outline bg-surface-canvas px-3 text-sm font-semibold text-primary-900 transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night-canvas dark:text-primary-300">
              أذكار المساء <Icon name="chevron" className="size-4 rotate-180" />
            </Link>
          </div>
          <Link href="/azkar" className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-primary-700 hover:text-primary-900 dark:text-primary-300">
            تصفّح الأذكار <Icon name="arrow" className="size-4 rotate-180" />
          </Link>
        </article>

        <Link href="/qibla" className="group flex flex-col justify-between rounded-[24px] border border-outline bg-surface p-6 shadow-calm transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night sm:p-7 lg:col-span-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-2xl bg-gold-light text-gold dark:bg-surface-night-high dark:text-[#E8B04A]"><Icon name="compass" className="size-5" /></span>
              <div>
                <p className="text-xs font-semibold text-gold">اتجاه مكة المكرمة</p>
                <h2 className="text-lg font-bold text-primary-900 dark:text-ink-night">القبلة</h2>
              </div>
            </div>
            <span className="grid size-10 place-items-center rounded-full bg-primary-100 text-primary-700 transition group-hover:bg-primary-700 group-hover:text-white dark:bg-surface-night-high dark:text-primary-300"><Icon name="arrow" className="size-4 rotate-180" /></span>
          </div>
          <div className="mt-6 flex items-end justify-between gap-3">
            <p className="text-sm text-ink-muted dark:text-ink-night-muted">المسافة إلى الكعبة {formatDistance(qibla.distanceKm)} كم</p>
            <p className="font-mono text-3xl font-bold text-primary-700 dark:text-primary-300" dir="ltr">{formatBearing(qibla.bearing)}°</p>
          </div>
        </Link>
      </section>

      <p className="pb-2 text-center text-xs text-ink-muted dark:text-ink-night-muted">اللهم اجعل هذا اليوم عامراً بذكرك وشكرك وحسن عبادتك</p>
    </div>
  );
}
