"use client";

import { fardByPrayer, sunnahByPrayer, sunnahHadiths } from "@/lib/sunnah-prayers";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import {
  dateInTimeZone,
  fetchPrayerDay,
  fetchPrayerMonth,
  formatArabicDate,
  formatPrayerTime,
  localPrayerDay,
  prayerDefinitions,
  type PrayerDay,
} from "@/lib/prayer-times";
import {
  defaultSettings,
  getSettings,
  updateSettings,
  type PrayerLocation,
  type PrayerSettings,
} from "@/lib/storage";
import { createMonthCache, loadPrayerMonth, monthRequestKey } from "@/lib/prayer-month-cache";

type CityResult = PrayerLocation & { id: number; area: string; country: string };
const methods: Array<{ value: PrayerSettings["calcMethod"]; label: string }> = [
  { value: "Egyptian", label: "الهيئة المصرية العامة للمساحة" },
  { value: "MuslimWorldLeague", label: "رابطة العالم الإسلامي" },
  { value: "UmmAlQura", label: "أم القرى" },
  { value: "Karachi", label: "جامعة العلوم الإسلامية بكراتشي" },
  { value: "NorthAmerica", label: "الجمعية الإسلامية لأمريكا الشمالية" },
];
const monthNames = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

function monthDate(timestamp: number, timezone: string, offset = 0) {
  const local = dateInTimeZone(timestamp, timezone).split("-").map(Number);
  const date = new Date(Date.UTC(local[0], local[1] - 1 + offset, 1));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
}

function getNextPrayer(day: PrayerDay, now: number, settings: PrayerSettings) {
  const next = day.entries.find((entry) => entry.isPrayer && entry.dateTime.getTime() > now);
  if (next) return next;
  const [year, month, date] = day.date.split("-").map(Number);
  const tomorrow = new Date(Date.UTC(year, month - 1, date + 1));
  const tomorrowDate = `${tomorrow.getUTCFullYear()}-${String(tomorrow.getUTCMonth() + 1).padStart(2, "0")}-${String(tomorrow.getUTCDate()).padStart(2, "0")}`;
  return localPrayerDay(dayLocation(day, settings), settings, tomorrowDate).entries[0];
}

function dayLocation(day: PrayerDay, settings: PrayerSettings): PrayerLocation {
  return { ...settings.location, timezone: day.timezone };
}

function countdown(milliseconds: number) {
  const total = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, "0")).join(":");
}

function inputClass() {
  return "min-h-12 w-full rounded-[14px] border border-outline bg-surface-canvas px-4 text-sm text-ink outline-none transition hover:border-gold/60 focus:border-gold focus:ring-2 focus:ring-gold/25 dark:border-outline-night dark:bg-surface-night-canvas dark:text-ink-night dark:hover:border-gold/50";
}

export function PrayerTimesPage() {
  const [settings, setSettings] = useState<PrayerSettings>(defaultSettings);
  const [now, setNow] = useState<number | null>(null);
  const [today, setToday] = useState<PrayerDay | null>(null);
  const [viewedDate, setViewedDate] = useState("");
  const [viewedDay, setViewedDay] = useState<PrayerDay | null>(null);
  const [monthDays, setMonthDays] = useState<PrayerDay[]>([]);
  const [monthCursor, setMonthCursor] = useState<{ year: number; month: number } | null>(null);
  const [showMonth, setShowMonth] = useState(false);
  const monthCache = useRef(createMonthCache());
  const [cityQuery, setCityQuery] = useState("");
  const [cityResults, setCityResults] = useState<CityResult[]>([]);
  const [cityStatus, setCityStatus] = useState("");
  const [searching, setSearching] = useState(false);
  const [locationStatus, setLocationStatus] = useState("");

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setSettings(getSettings());
      const timestamp = Date.now();
      setNow(timestamp);
      setMonthCursor(monthDate(timestamp, getSettings().location.timezone));
    });
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearInterval(timer);
    };
  }, []);

  const todayDate = now === null ? "" : dateInTimeZone(now, settings.location.timezone);

  useEffect(() => {
    if (todayDate) setViewedDate((current) => current || todayDate);
  }, [todayDate]);

  // A day reached with the arrows is fetched on its own; today keeps the live one.
  useEffect(() => {
    if (!viewedDate || !todayDate || viewedDate === todayDate) {
      setViewedDay(null);
      return;
    }
    let active = true;
    fetchPrayerDay(settings.location, settings, viewedDate).then((day) => {
      if (active) setViewedDay(day);
    });
    return () => { active = false; };
  }, [viewedDate, todayDate, settings]);

  useEffect(() => {
    if (!todayDate) return;
    let active = true;
    fetchPrayerDay(settings.location, settings, todayDate).then((day) => {
      if (active) setToday(day);
    });
    return () => { active = false; };
  }, [todayDate, settings]);

  useEffect(() => {
    if (!showMonth || !monthCursor) return;
    let active = true;
    if (!monthCache.current.has(monthRequestKey(settings, monthCursor))) setMonthDays([]);
    void loadPrayerMonth({
      showMonth,
      cursor: monthCursor,
      settings,
      cache: monthCache.current,
      fetchMonth: (year, month) => fetchPrayerMonth(settings.location, settings, year, month),
    }).then((days) => { if (active && days) setMonthDays(days); });
    return () => { active = false; };
  }, [settings, monthCursor, showMonth]);

  useEffect(() => {
    const query = cityQuery.trim();
    if (query.length < 2) {
      const frame = window.requestAnimationFrame(() => {
        setCityResults([]);
        setCityStatus("");
        setSearching(false);
      });
      return () => window.cancelAnimationFrame(frame);
    }
    let active = true;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setCityStatus("");
      try {
        const response = await fetch(`/api/cities?q=${encodeURIComponent(query)}`, { signal: AbortSignal.timeout(7_000) });
        const payload = (await response.json()) as { results?: CityResult[] };
        if (!response.ok) throw new Error("City search failed");
        if (active) {
          setCityResults(payload.results ?? []);
          setCityStatus(payload.results?.length ? "" : "لم نعثر على مدينة بهذا الاسم.");
        }
      } catch {
        if (active) {
          setCityResults([]);
          setCityStatus("تعذّر البحث الآن. تحقق من الاتصال ثم أعد المحاولة.");
        }
      } finally {
        if (active) setSearching(false);
      }
    }, 350);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [cityQuery]);

  const next = useMemo(() => {
    if (!today || now === null) return null;
    return getNextPrayer(today, now, settings);
  }, [today, now, settings]);
  const currentKey = useMemo(() => {
    if (!today || now === null) return null;
    const passed = today.entries.filter((entry) => entry.isPrayer && entry.dateTime.getTime() <= now);
    return passed.length ? passed[passed.length - 1].key : null;
  }, [today, now]);
  const shownDate = viewedDate || todayDate;
  const isViewingToday = !viewedDate || viewedDate === todayDate;
  const shownDay = isViewingToday ? today : viewedDay;
  // The next prayer can belong to tomorrow, after Isha starts. It is marked only on the
  // grid of the day it belongs to, so two days are never shown as one: after Isha today's
  // grid marks Isha as الحالية and nothing as القادمة, and tomorrow's grid (reached with the
  // arrow) marks Fajr as القادمة with no الحالية on it.
  const nextOnShownDay = Boolean(next && shownDay && shownDay.entries.some((entry) => entry.key === next.key && entry.dateTime.getTime() === next.dateTime.getTime()));
  // الحالية is the prayer that has begun, and only today has one.
  const currentOnShownDay = isViewingToday ? currentKey : null;
  const isFriday = todayDate
    ? new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: settings.location.timezone }).format(new Date(`${todayDate}T12:00:00Z`)) === "Friday"
    : false;

  function stepDay(offset: number) {
    const base = shownDate;
    if (!base) return;
    const [year, month, day] = base.split("-").map(Number);
    const stepped = new Date(Date.UTC(year, month - 1, day + offset));
    setViewedDate(`${stepped.getUTCFullYear()}-${String(stepped.getUTCMonth() + 1).padStart(2, "0")}-${String(stepped.getUTCDate()).padStart(2, "0")}`);
  }

  function saveSettings(nextSettings: PrayerSettings) {
    setSettings(nextSettings);
    updateSettings(nextSettings);
  }

  async function selectCity(result: CityResult) {
    const location: PrayerLocation = {
      name: [result.name, result.area, result.country].filter(Boolean).join("، "),
      latitude: result.latitude,
      longitude: result.longitude,
      timezone: result.timezone,
    };
    saveSettings({ ...settings, location });
    setCityQuery("");
    setCityResults([]);
    setLocationStatus(`تم اختيار ${location.name}`);
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setLocationStatus("الموقع الجغرافي غير متاح في هذا المتصفح. ابحث عن مدينتك يدوياً.");
      return;
    }
    setLocationStatus("جارٍ تحديد موقعك…");
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        let name = "موقعي الحالي";
        try {
          const response = await fetch(`/api/location-name?lat=${coords.latitude}&lng=${coords.longitude}`, { signal: AbortSignal.timeout(6_000) });
          const payload = (await response.json()) as { name?: string | null };
          if (response.ok && payload.name) name = payload.name;
        } catch {
          // Keep the generic name when the city lookup fails.
        }
        const location = {
          name,
          latitude: coords.latitude,
          longitude: coords.longitude,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
        };
        saveSettings({ ...settings, location });
        setLocationStatus(name === "موقعي الحالي" ? "تم حفظ موقعك على هذا الجهاز." : `تم اختيار ${name}`);
      },
      () => setLocationStatus("لم نتمكن من الوصول إلى موقعك. ابحث عن مدينتك يدوياً."),
      { enableHighAccuracy: false, timeout: 8_000, maximumAge: 60_000 },
    );
  }

  function changeMonth(delta: number) {
    if (!monthCursor) return;
    const nextMonth = new Date(Date.UTC(monthCursor.year, monthCursor.month - 1 + delta, 1));
    setMonthCursor({ year: nextMonth.getUTCFullYear(), month: nextMonth.getUTCMonth() + 1 });
  }

  return (
    <>
      {/* the home page's heading block, classes copied verbatim, so both pages line up */}
      <div className="flex items-end justify-between gap-6 pb-5">
        <div>
          <h1 className="font-messiri text-[26px] font-semibold leading-[1.34] text-primary-900 dark:text-ink-night">مواقيت الصلاة</h1>
        </div>
      </div>

      <div className="space-y-6 lg:space-y-8">

      <section className="grid gap-5 xl:grid-cols-[1fr_20rem]">
        <article className="home-hero text-white">
          <div className="home-hero-photo" aria-hidden="true" />
          <div className="home-hero-scrim" aria-hidden="true" />
          <div className="home-hero-arch" aria-hidden="true" />
          <div className="relative flex flex-col px-[26px] pb-5 pt-[34px] sm:px-10 sm:pb-6 sm:pt-12 lg:px-14 lg:pb-7 lg:pt-14">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="rounded-full border border-[#E8B04A]/60 bg-[#E8B04A]/10 px-3 py-1 text-xs font-semibold text-[#F0C877]">{settings.location.name}</span>
            <span className="text-xs text-primary-100">طريقة الحساب: {methods.find((item) => item.value === settings.calcMethod)?.label}</span>
          </div>
          <div className="mt-6 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between lg:mt-8">
            <div>
              <p className="text-sm text-[#BCD3D8]">الصلاة القادمة</p>
              <h2 className="mt-1 font-messiri text-[29px] font-semibold leading-[1.25] sm:text-[40px]">{next?.label ?? "جارٍ حساب المواقيت"}</h2>
              <p className="mt-2 text-[19px] font-semibold text-[#F8DE9A]">{next ? formatPrayerTime(next.dateTime, settings.location.timezone) : "--:--"}</p>
            </div>
            <div>
              <p className="text-sm text-[#BCD3D8]">الوقت المتبقي</p>
              <p className="mt-1 font-mono text-3xl font-semibold tracking-wider text-[#F8DE9A]" dir="rtl">{next && now !== null ? countdown(next.dateTime.getTime() - now) : "--:--:--"}</p>
            </div>
          </div>
          <p className="mt-5 text-[12.5px] leading-7 text-[#BCD3D8] lg:text-sm">أوقات الصلاة تقديرية وقد تختلف بضع دقائق بحسب التقويم المحلي. راجع إمام مسجدك عند الحاجة.</p>
          </div>
        </article>

        <section className="rounded-[22px] border border-outline bg-surface p-5 shadow-calm dark:border-outline-night dark:bg-surface-night" aria-labelledby="location-settings-title">
          <h2 id="location-settings-title" className="font-messiri text-[15px] font-semibold text-primary-900 dark:text-ink-night">الموقع</h2>
          <label htmlFor="city-search" className="mt-4 block text-[11.5px] font-medium tracking-[0.1px] text-ink-muted dark:text-ink-night-muted">ابحث عن مدينة</label>
          <div className="relative mt-2">
            <input id="city-search" type="search" value={cityQuery} onChange={(event) => setCityQuery(event.target.value)} placeholder="مثال: الإسكندرية، مصر" className={inputClass()} autoComplete="off" aria-describedby="city-search-help city-search-status" />
            <p id="city-search-help" className="mt-1 text-xs text-ink-muted dark:text-ink-night-muted">تُحفظ المدينة على هذا الجهاز.</p>
            <div id="city-search-status" role="status" aria-live="polite" className="mt-2 text-xs text-ink-muted dark:text-ink-night-muted">{searching ? "جارٍ البحث…" : cityStatus}</div>
            {cityResults.length > 0 && (
              <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-auto rounded-[16px] border border-outline bg-surface p-1 shadow-calm dark:border-outline-night dark:bg-surface-night">
                {cityResults.map((city) => (
                  <li key={city.id}>
                    <button type="button" onClick={() => void selectCity(city)} className="flex min-h-12 w-full flex-col justify-center rounded-[12px] px-3 py-2 text-right transition hover:bg-gold-light/60 focus-visible:bg-gold-light/60 dark:hover:bg-surface-night-high dark:focus-visible:bg-surface-night-high">
                      <span className="text-sm font-semibold">{city.name}</span>
                      <span className="text-xs text-ink-muted dark:text-ink-night-muted">{[city.area, city.country].filter(Boolean).join("، ")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p role="status" className="mt-3 min-h-5 text-xs text-primary-700 dark:text-primary-300">{locationStatus}</p>
          <p className="mt-1 break-all text-[11px] tabular-nums text-ink-muted dark:text-ink-night-muted" dir="ltr">{settings.location.latitude.toFixed(4)}, {settings.location.longitude.toFixed(4)} · {settings.location.timezone}</p>
          <button type="button" onClick={useCurrentLocation} className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-outline bg-surface px-4 text-sm font-semibold text-primary-900 transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night dark:text-primary-300">
            <Icon name="location" className="size-4" /> استخدم موقعي
          </button>
        </section>
      </section>

      <section className="rounded-[22px] border border-outline bg-surface p-5 shadow-calm dark:border-outline-night dark:bg-surface-night sm:p-6" aria-labelledby="daily-prayers-title">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div dir="ltr" className="flex items-center gap-2">
              <button type="button" onClick={() => stepDay(1)} aria-label="اليوم السابق" className="grid size-10 place-items-center rounded-full border border-outline text-primary-700 transition hover:border-gold hover:bg-gold-light/50 dark:border-outline-night dark:text-primary-300 dark:hover:bg-surface-night-high"><Icon name="chevron" className="size-4 rotate-180" /></button>
              <button type="button" onClick={() => setViewedDate(todayDate)} className="rounded-full border border-gold/60 bg-gold-light px-2.5 py-1 text-[11px] font-semibold text-gold transition hover:bg-gold-light dark:border-outline-night dark:bg-surface-night-high dark:text-[#E8B04A]">اليوم</button>
              <button type="button" onClick={() => stepDay(-1)} aria-label="اليوم التالي" className="grid size-10 place-items-center rounded-full border border-outline text-primary-700 transition hover:border-gold hover:bg-gold-light/50 dark:border-outline-night dark:text-primary-300 dark:hover:bg-surface-night-high"><Icon name="chevron" className="size-4" /></button>
            </div>
            <h2 id="daily-prayers-title" className="font-messiri text-[17px] font-semibold text-primary-900 dark:text-ink-night">{shownDate ? formatArabicDate(shownDate, settings.location.timezone, { weekday: "long", day: "numeric", month: "long" }) : "مواقيت اليوم"}</h2>
          </div>
          <div>
            <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">المصدر: {shownDay ? "الحساب المحلي على الجهاز" : "جارٍ تحميل المواقيت"} · {methods.find((item) => item.value === settings.calcMethod)?.label}</p>
          </div>
          {isFriday && <p className="rounded-full bg-gold-light px-3 py-1 text-xs font-semibold text-gold dark:bg-surface-night-high dark:text-[#E8B04A]">اليوم الجمعة · صلاة الجمعة عند وقت الظهر</p>}
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2 sm:gap-3 lg:gap-4 xl:grid-cols-3">
          {prayerDefinitions.map((prayer) => {
            const entry = shownDay?.entries.find((item) => item.key === prayer.key);
            const isNext = nextOnShownDay && next?.key === prayer.key;
            const isCurrent = !isNext && prayer.key === currentOnShownDay;
            const isSunrise = prayer.key === "sunrise";
            const isPassed = isViewingToday && prayer.isPrayer && now !== null && entry !== undefined && entry.dateTime.getTime() < now && !isNext && !isCurrent;
            const shownLabel = prayer.key === "dhuhr" && isFriday ? "الجمعة / الظهر" : prayer.label;
            const tile = isNext
              ? "border-2 border-gold bg-gold-light shadow-calm dark:bg-surface-night-high"
              : isCurrent
                ? "border border-primary-500 bg-primary-100 shadow-calm dark:bg-surface-night-high"
                : isSunrise
                  ? "border border-dashed border-outline bg-surface-canvas dark:border-outline-night dark:bg-surface-night-canvas"
                  : "border border-outline bg-surface dark:border-outline-night dark:bg-surface-night";
            const status = isNext ? "القادمة" : isCurrent ? "الحالية" : isSunrise ? "" : isPassed ? "انقضت" : "";
            return (
              <div key={prayer.key} className={`rounded-[16px] px-2.5 py-3 text-center ${tile} ${isPassed ? "opacity-60" : ""}`}>
                <span className={`block font-messiri text-[14px] font-semibold leading-tight ${isNext || isCurrent ? "text-primary-900 dark:text-primary-300" : "text-ink-muted dark:text-ink-night-muted"}`}>{shownLabel}</span>
                <span className={`mt-0.5 block font-messiri text-[17px] font-semibold tabular-nums leading-tight ${isSunrise ? "text-ink-muted dark:text-ink-night-muted" : "text-ink dark:text-ink-night"}`} dir="ltr">{entry ? formatPrayerTime(entry.dateTime, settings.location.timezone) : "--:--"}</span>
                <span className="mt-0.5 block text-[10px] text-ink-muted dark:text-ink-night-muted">{fardByPrayer[prayer.key] ?? ""}</span>
                <span className={`mt-0.5 block min-h-[0.9rem] text-[10px] ${isNext ? "font-bold text-gold dark:text-[#E8B04A]" : isCurrent ? "font-bold text-primary-700 dark:text-primary-300" : "text-ink-muted dark:text-ink-night-muted"}`}>{status}</span>
                <span className="mt-1 block min-h-[1rem] text-[11px] leading-snug text-primary-700 dark:text-primary-300">{sunnahByPrayer[prayer.key] ?? ""}</span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-[22px] border border-outline bg-surface p-5 shadow-calm dark:border-outline-night dark:bg-surface-night sm:p-6" aria-labelledby="sunnah-title">
        <h2 id="sunnah-title" className="font-messiri text-[17px] font-semibold text-primary-900 dark:text-ink-night">السنن المصاحبة للصلوات</h2>
        <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">من الصحيحين: البخاري ومسلم</p>
        <div className="mt-4 lg:columns-2 lg:gap-6">
          {sunnahHadiths.map((item) => (
            <article key={item.id} className="mb-3 break-inside-avoid rounded-[16px] border border-outline bg-surface-canvas p-4 dark:border-outline-night dark:bg-surface-night-canvas">
              <h3 className="font-messiri text-[15px] font-semibold text-primary-900 dark:text-ink-night">{item.title}</h3>
              <p lang="ar" className="mt-2 font-quran text-lg leading-[2.1] text-primary-900 dark:text-ink-night">{item.text}</p>
              <p className="mt-2 text-[11px] leading-6 text-ink-muted dark:text-ink-night-muted">
                عن {item.narrator} رضي الله عنه · {item.source} · حديث {Number(item.number).toLocaleString("ar-EG", { useGrouping: false })} ·{" "}
                <a href={item.url} target="_blank" rel="noreferrer" className="font-semibold text-primary-700 underline dark:text-primary-300">المصدر</a>{item.grade ? <> · الدرجة: {item.grade}</> : null}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="rounded-[22px] border border-outline bg-surface p-5 shadow-calm dark:border-outline-night dark:bg-surface-night sm:p-6" aria-labelledby="calc-settings-title">
        <div className="mb-5 flex items-start gap-3">
          <span className="grid size-10 place-items-center rounded-[14px] bg-gold-light text-gold dark:bg-surface-night-high dark:text-primary-300"><Icon name="clock" className="size-5" /></span>
          <div>
            <h2 id="calc-settings-title" className="font-messiri text-[15px] font-semibold text-primary-900 dark:text-ink-night">إعدادات الحساب</h2>
            <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">تظهر طريقة الحساب المختارة بجوار المواقيت.</p>
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <label className="block text-[11.5px] font-medium tracking-[0.1px] text-ink-muted dark:text-ink-night-muted">طريقة الحساب
            <select value={settings.calcMethod} onChange={(event) => saveSettings({ ...settings, calcMethod: event.target.value as PrayerSettings["calcMethod"] })} className={`${inputClass()} mt-2`}>
              {methods.map((method) => <option key={method.value} value={method.value}>{method.label}</option>)}
            </select>
          </label>
          <label className="block text-[11.5px] font-medium tracking-[0.1px] text-ink-muted dark:text-ink-night-muted">طريقة حساب العصر
            <select value={settings.asrSchool} onChange={(event) => saveSettings({ ...settings, asrSchool: event.target.value as PrayerSettings["asrSchool"] })} className={`${inputClass()} mt-2`}>
              <option value="Shafi">الشافعي</option>
              <option value="Hanafi">الحنفي</option>
            </select>
          </label>
          <label className="block text-[11.5px] font-medium tracking-[0.1px] text-ink-muted dark:text-ink-night-muted">قاعدة خطوط العرض العالية
            <select value={settings.highLatitudeRule} onChange={(event) => saveSettings({ ...settings, highLatitudeRule: event.target.value as PrayerSettings["highLatitudeRule"] })} className={`${inputClass()} mt-2`}>
              <option value="MiddleOfTheNight">منتصف الليل</option>
              <option value="SeventhOfTheNight">سبع الليل</option>
              <option value="TwilightAngle">زاوية الشفق</option>
            </select>
          </label>
        </div>
      </section>

      <section className="rounded-[22px] border border-outline bg-surface p-5 shadow-calm dark:border-outline-night dark:bg-surface-night sm:p-6" aria-labelledby="month-toggle-title">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="grid size-10 place-items-center rounded-[14px] bg-gold-light text-gold dark:bg-surface-night-high dark:text-primary-300"><Icon name="calendar" className="size-5" /></span>
            <div>
              <h2 id="month-toggle-title" className="font-messiri text-[15px] font-semibold text-primary-900 dark:text-ink-night">الجدول الشهري</h2>
              <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">اعرض مواقيت الشهر كاملاً في جدول.</p>
            </div>
          </div>
          <button type="button" role="switch" aria-checked={showMonth} aria-labelledby="month-toggle-title" onClick={() => setShowMonth((value) => !value)} className={`relative h-7 w-12 shrink-0 rounded-full border transition ${showMonth ? "border-gold bg-gold" : "border-outline bg-surface-canvas dark:border-outline-night dark:bg-surface-night-canvas"}`}>
            <span aria-hidden="true" className={`absolute top-1/2 size-5 -translate-y-1/2 rounded-full bg-white shadow transition-all ${showMonth ? "right-[26px]" : "right-0.5"}`} />
          </button>
        </div>
      </section>

      {showMonth && (
        <section className="rounded-[22px] border border-outline bg-surface p-5 shadow-calm dark:border-outline-night dark:bg-surface-night sm:p-6" aria-labelledby="monthly-table-title">
          <div className="mb-4 flex items-center justify-between gap-3">
            <button type="button" onClick={() => changeMonth(-1)} aria-label="الشهر السابق" className="grid size-10 place-items-center rounded-full border border-outline text-primary-700 transition hover:border-gold hover:bg-gold-light/50 dark:border-outline-night dark:text-primary-300 dark:hover:bg-surface-night-high"><Icon name="chevron" className="size-4 rotate-180" /></button>
            <h2 id="monthly-table-title" className="font-messiri text-[15px] font-semibold text-primary-900 dark:text-ink-night">{monthCursor ? `${monthNames[monthCursor.month - 1]} ${monthCursor.year.toLocaleString("ar-EG")}` : "الجدول الشهري"}</h2>
            <button type="button" onClick={() => changeMonth(1)} aria-label="الشهر التالي" className="grid size-10 place-items-center rounded-full border border-outline text-primary-700 transition hover:border-gold hover:bg-gold-light/50 dark:border-outline-night dark:text-primary-300 dark:hover:bg-surface-night-high"><Icon name="chevron" className="size-4" /></button>
          </div>
          <div className="overflow-x-auto rounded-[16px] border border-outline dark:border-outline-night">
            <table className="min-w-[720px] w-full text-sm">
              <caption className="sr-only">جدول مواقيت الصلاة للشهر المحدد</caption>
              <thead className="bg-surface-canvas text-primary-900 dark:bg-surface-night-canvas dark:text-primary-300">
                <tr className="border-b border-outline dark:border-outline-night">
                  <th scope="col" className="px-3 py-3 text-right text-[11.5px] font-semibold tracking-[0.1px]">اليوم</th>
                  {["الفجر", "الشروق", "الظهر", "العصر", "المغرب", "العشاء"].map((label) => (
                    <th key={label} scope="col" className="px-3 py-3 text-center text-[11.5px] font-semibold tracking-[0.1px]">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {monthDays.map((day) => (
                  <tr key={day.date} className="border-t border-outline transition hover:bg-gold-light/40 dark:border-outline-night dark:hover:bg-surface-night-high">
                    <th scope="row" className="whitespace-nowrap px-3 py-2.5 text-right font-semibold text-primary-900 dark:text-ink-night">{formatArabicDate(day.date, settings.location.timezone, { weekday: "short", day: "numeric" })}</th>
                    {day.entries.map((entry) => <td key={entry.key} className="whitespace-nowrap px-3 py-2.5 text-center font-messiri text-[15px] font-semibold tabular-nums" dir="ltr">{formatPrayerTime(entry.dateTime, settings.location.timezone)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-ink-muted dark:text-ink-night-muted">المصدر: {monthDays.length ? "الحساب المحلي على الجهاز" : "جارٍ تحميل الجدول"}.</p>
        </section>
      )}

      <p className="text-center text-xs text-ink-muted dark:text-ink-night-muted">تختلف المواقيت قليلاً بحسب الموقع وطريقة الحساب</p>
      </div>
    </>
  );
}
