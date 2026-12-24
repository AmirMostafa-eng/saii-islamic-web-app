"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import {
  daysUntilFriday,
  daysUntilRamadan,
  formatCountdown,
  formatHijriDate,
  hijriParts,
  isFriday,
  isLastTenNights,
  isOddNight,
  isRamadan,
  monthlyPrayerShareText,
  nextFastingEvent,
} from "@/lib/hijri";
import { dateInTimeZone, formatPrayerTime, localMonth, localPrayerDay } from "@/lib/prayer-times";
import { defaultSettings, getSettings, type PrayerSettings } from "@/lib/storage";

function shiftDate(date: string, offset: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + offset));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}-${String(shifted.getUTCDate()).padStart(2, "0")}`;
}

function arabicNumber(value: number): string {
  return value.toLocaleString("ar-EG", { useGrouping: false });
}

export function RamadanPage() {
  const [settings, setSettings] = useState<PrayerSettings>(defaultSettings);
  const [now, setNow] = useState<number | null>(null);
  const [shareState, setShareState] = useState<"idle" | "shared" | "copied" | "failed">("idle");

  useEffect(() => {
    const firstFrame = window.requestAnimationFrame(() => {
      setSettings(getSettings());
      setNow(Date.now());
    });
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    const sync = () => setSettings(getSettings());
    window.addEventListener("sakina:settings-updated", sync);
    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.clearInterval(timer);
      window.removeEventListener("sakina:settings-updated", sync);
    };
  }, []);

  const timeZone = settings.location.timezone;
  const view = useMemo(() => {
    if (now === null) return null;
    const todayDate = dateInTimeZone(now, timeZone);
    const today = localPrayerDay(settings.location, settings, todayDate);
    const tomorrow = localPrayerDay(settings.location, settings, shiftDate(todayDate, 1));
    const [year, month] = todayDate.split("-").map(Number);
    return {
      todayDate,
      today,
      hijri: hijriParts(now, timeZone),
      event: nextFastingEvent(now, today, tomorrow),
      monthDays: localMonth(settings.location, settings, year, month),
    };
  }, [now, settings, timeZone]);

  const ramadan = view ? isRamadan(view.hijri) : false;
  const lastTen = view ? isLastTenNights(view.hijri) : false;
  const oddNight = view ? isOddNight(view.hijri) : false;
  const friday = now !== null && isFriday(now, timeZone);
  const untilRamadan = now === null ? null : daysUntilRamadan(now, timeZone);
  const untilFriday = now === null ? null : daysUntilFriday(now, timeZone);
  const fajr = view?.today.entries.find((entry) => entry.key === "fajr");
  const maghrib = view?.today.entries.find((entry) => entry.key === "maghrib");

  async function shareMonthlyTable() {
    if (!view) return;
    const text = monthlyPrayerShareText(view.monthDays, settings.location.name, timeZone);
    try {
      if (navigator.share) {
        await navigator.share({ title: "مواقيت الصلاة الشهرية", text });
        setShareState("shared");
      } else {
        await navigator.clipboard.writeText(text);
        setShareState("copied");
      }
    } catch (error) {
      // Closing the share sheet is not a failure worth reporting.
      if (error instanceof DOMException && error.name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(text);
        setShareState("copied");
      } catch {
        setShareState("failed");
      }
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <header className="mb-5">
        <Link href="/" className="mb-3 inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-primary-700 dark:text-primary-300">
          <Icon name="chevron" className="size-3" />
          الرئيسية
        </Link>
        <div className="relative overflow-hidden rounded-[clamp(132px,34vw,240px)_clamp(132px,34vw,240px)_20px_20px] border-2 border-[#E8B04A] bg-primary-900 px-6 pb-[clamp(24px,5vw,34px)] pt-[clamp(44px,9vw,88px)] text-center shadow-[0_6px_22px_-12px_rgba(11,60,73,0.35)] dark:bg-surface-night-high">
          <Icon name="moon" className="mx-auto mb-2 size-7 text-[#F8DE9A]" />
          <h1 className="font-brand text-[30px] leading-[1.7] text-[#F8F2E2]">{ramadan ? "رمضان مبارك" : "رمضان والتاريخ الهجري"}</h1>
          <p className="mt-1 text-[13px] font-semibold leading-6 text-[#F8DE9A]">
            {now === null ? "…" : formatHijriDate(now, timeZone)}
          </p>
          <p className="mt-1 text-[12px] leading-6 text-[#F8F2E2]/80">
            {ramadan && view
              ? `اليوم ${arabicNumber(view.hijri.day)} من رمضان ${arabicNumber(view.hijri.year)} هـ`
              : untilRamadan !== null && untilRamadan > 0
                ? `متبقي ${arabicNumber(untilRamadan)} ${untilRamadan === 1 ? "يوم" : "يومًا"} على رمضان بتقويم أم القرى`
                : "السحور والإفطار من مواقيت صلاتك المحلية"}
          </p>
        </div>
      </header>

      <div className="space-y-3.5">
        <section aria-labelledby="fasting-countdown-title" className="rounded-[18px] border border-outline bg-surface p-4 shadow-calm dark:border-outline-night dark:bg-surface-night">
          <div className="flex items-center justify-between gap-2">
            <h2 id="fasting-countdown-title" className="font-messiri text-[15px] font-bold text-ink dark:text-ink-night">
              {view ? view.event.label : "السحور والإفطار"}
            </h2>
            <span className="rounded-full bg-gold-light px-2.5 py-0.5 text-[10px] font-bold text-gold dark:bg-surface-night-high dark:text-primary-300">
              {settings.location.name}
            </span>
          </div>
          <p className="mt-3 text-center text-[34px] font-bold tabular-nums leading-none text-primary-900 dark:text-ink-night" dir="ltr" aria-live="off">
            {view && now !== null ? formatCountdown(view.event.at.getTime() - now) : "--:--:--"}
          </p>
          <p className="mt-2 text-center text-xs text-ink-muted dark:text-ink-night-muted">
            {view
              ? `${view.event.fasting ? "أنت في وقت الصيام الآن · " : ""}الموعد ${formatPrayerTime(view.event.at, timeZone)}`
              : "جارٍ الحساب على جهازك"}
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2 text-center">
            <div className="rounded-[14px] bg-surface-canvas px-3 py-3 dark:bg-surface-night-canvas">
              <p className="text-[11px] font-semibold text-ink-muted dark:text-ink-night-muted">انتهاء السحور · الفجر</p>
              <p className="mt-1 font-messiri text-[17px] font-bold text-primary-900 dark:text-ink-night" dir="ltr">
                {fajr ? formatPrayerTime(fajr.dateTime, timeZone) : "--:--"}
              </p>
            </div>
            <div className="rounded-[14px] bg-surface-canvas px-3 py-3 dark:bg-surface-night-canvas">
              <p className="text-[11px] font-semibold text-ink-muted dark:text-ink-night-muted">الإفطار · المغرب</p>
              <p className="mt-1 font-messiri text-[17px] font-bold text-primary-900 dark:text-ink-night" dir="ltr">
                {maghrib ? formatPrayerTime(maghrib.dateTime, timeZone) : "--:--"}
              </p>
            </div>
          </div>
          <p className="mt-3 text-[11px] leading-5 text-ink-muted dark:text-ink-night-muted">
            الأوقات محسوبة محليًا من موقعك وطريقة الحساب في الإعدادات، والتاريخ الهجري بتقويم أم القرى وقد يختلف يومًا بحسب ثبوت الهلال في بلدك.
          </p>
        </section>

        {lastTen ? (
          <section aria-labelledby="last-ten-title" className="rounded-[18px] border border-[#EFE0BE] bg-gold-light p-4 shadow-calm dark:border-outline-night dark:bg-surface-night">
            <h2 id="last-ten-title" className="font-messiri text-[15px] font-bold text-primary-900 dark:text-ink-night">
              العشر الأواخر{oddNight ? " · ليلة وترية" : ""}
            </h2>
            <p className="mt-1 text-[13px] leading-6 text-ink dark:text-ink-night">
              {oddNight
                ? "هذه من الليالي الوترية التي يُتحرّى فيها ليلة القدر. أكثِر من الدعاء: اللهم إنك عفو تحب العفو فاعفُ عني."
                : "أيام الاجتهاد في العبادة وقيام الليل وتحري ليلة القدر في الليالي الوترية."}
            </p>
            <Link href="/azkar" className="mt-2 inline-flex min-h-9 items-center text-xs font-bold text-primary-700 dark:text-primary-300">
              أذكار الليل
            </Link>
          </section>
        ) : null}

        <section aria-labelledby="kahf-title" className="rounded-[18px] border border-outline bg-surface p-4 shadow-calm dark:border-outline-night dark:bg-surface-night">
          <div className="flex items-center justify-between gap-2">
            <h2 id="kahf-title" className="font-messiri text-[15px] font-bold text-ink dark:text-ink-night">
              {friday ? "اليوم الجمعة · سورة الكهف" : "سورة الكهف يوم الجمعة"}
            </h2>
            {!friday && untilFriday !== null ? (
              <span className="rounded-full bg-primary-100 px-2.5 py-0.5 text-[10px] font-bold text-primary-900 dark:bg-surface-night-high dark:text-primary-300">
                بعد {arabicNumber(untilFriday)} {untilFriday === 1 ? "يوم" : "أيام"}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-[13px] leading-6 text-ink-muted dark:text-ink-night-muted">
            {friday
              ? "من قرأ سورة الكهف في يوم الجمعة أضاء له من النور ما بين الجمعتين."
              : "ذكّر نفسك بقراءتها يوم الجمعة، وافتحها الآن إن شئت."}
          </p>
          <Link
            href="/quran?surah=18"
            className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-primary-700 px-5 text-sm font-bold text-white transition hover:bg-primary-900 dark:bg-primary-500"
          >
            <Icon name="book" className="size-4" />
            اقرأ سورة الكهف
          </Link>
        </section>

        <section aria-labelledby="monthly-share-title" className="rounded-[18px] border border-outline bg-surface p-4 shadow-calm dark:border-outline-night dark:bg-surface-night">
          <div className="flex items-center justify-between gap-2">
            <h2 id="monthly-share-title" className="font-messiri text-[15px] font-bold text-ink dark:text-ink-night">
              جدول المواقيت الشهري
            </h2>
            <button
              type="button"
              onClick={shareMonthlyTable}
              disabled={!view}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-gold px-4 text-xs font-bold text-gold transition hover:bg-gold-light disabled:opacity-50 dark:hover:bg-surface-night-high"
            >
              <Icon name="calendar" className="size-4" />
              مشاركة الجدول كنص
            </button>
          </div>
          {shareState === "copied" ? <p className="mt-2 text-xs font-semibold text-primary-700 dark:text-primary-300">نُسخ الجدول، الصقه أينما تشاء.</p> : null}
          {shareState === "shared" ? <p className="mt-2 text-xs font-semibold text-primary-700 dark:text-primary-300">تمت المشاركة.</p> : null}
          {shareState === "failed" ? <p className="mt-2 text-xs font-semibold text-red-700 dark:text-red-300">تعذّرت المشاركة والنسخ على هذا الجهاز.</p> : null}
          <div className="mt-3 max-h-80 overflow-auto rounded-[14px] border border-outline dark:border-outline-night">
            <table className="w-full min-w-[520px] text-sm">
              <caption className="sr-only">مواقيت الصلاة لهذا الشهر مع التاريخ الهجري</caption>
              <thead className="sticky top-0 bg-surface-canvas text-primary-900 dark:bg-surface-night-canvas dark:text-primary-300">
                <tr>
                  <th scope="col" className="px-3 py-2.5 text-right text-[11.5px] font-semibold">اليوم</th>
                  <th scope="col" className="px-3 py-2.5 text-center text-[11.5px] font-semibold">الهجري</th>
                  <th scope="col" className="px-3 py-2.5 text-center text-[11.5px] font-semibold">الفجر</th>
                  <th scope="col" className="px-3 py-2.5 text-center text-[11.5px] font-semibold">المغرب</th>
                  <th scope="col" className="px-3 py-2.5 text-center text-[11.5px] font-semibold">العشاء</th>
                </tr>
              </thead>
              <tbody>
                {(view?.monthDays ?? []).map((day) => {
                  const isToday = day.date === view?.todayDate;
                  const hijri = hijriParts(new Date(`${day.date}T12:00:00Z`), timeZone);
                  const time = (key: string) => formatPrayerTime(day.entries.find((entry) => entry.key === key)!.dateTime, timeZone);
                  return (
                    <tr key={day.date} className={`border-t border-outline dark:border-outline-night ${isToday ? "bg-gold-light font-bold dark:bg-surface-night-high" : ""}`}>
                      <th scope="row" className="whitespace-nowrap px-3 py-2 text-right font-semibold text-primary-900 dark:text-ink-night">
                        {arabicNumber(Number(day.date.split("-")[2]))}
                        {isToday ? " · اليوم" : ""}
                      </th>
                      <td className="whitespace-nowrap px-3 py-2 text-center text-ink-muted dark:text-ink-night-muted">
                        {arabicNumber(hijri.day)}/{arabicNumber(hijri.month)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-center tabular-nums" dir="ltr">{time("fajr")}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-center tabular-nums" dir="ltr">{time("maghrib")}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-center tabular-nums" dir="ltr">{time("isha")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[11px] leading-5 text-ink-muted dark:text-ink-night-muted">
            النص المشارك يشمل الصلوات الخمس والشروق لكل يوم. لتغيير المدينة أو طريقة الحساب افتح{" "}
            <Link href="/prayer-times" className="font-bold text-primary-700 dark:text-primary-300">
              مواقيت الصلاة
            </Link>
            .
          </p>
        </section>
      </div>
    </div>
  );
}
