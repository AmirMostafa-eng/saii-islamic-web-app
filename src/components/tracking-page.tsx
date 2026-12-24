"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { dateInTimeZone } from "@/lib/prayer-times";
import { getSettings } from "@/lib/storage";
import {
  FASTING_KINDS,
  PRAYERS,
  adjustFastingQadaOwed,
  adjustQada,
  exportTracking,
  fastingCounts,
  fastingStreak,
  getTracking,
  importTracking,
  isValidDateKey,
  lastNDates,
  prayerStreak,
  prayersDoneOn,
  saveTracking,
  setFasting,
  setQada,
  togglePrayer,
  totalQada,
  type FastingKind,
  type PrayerKey,
  type TrackingData,
} from "@/lib/tracking";

const formatNumber = (value: number) => value.toLocaleString("ar-EG", { useGrouping: false });

const formatDate = (dateKey: string) =>
  new Intl.DateTimeFormat("ar-EG", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${dateKey}T00:00:00Z`),
  );

const formatShortDate = (dateKey: string) =>
  new Intl.DateTimeFormat("ar-EG", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${dateKey}T00:00:00Z`),
  );

const cardClass =
  "rounded-[18px] border border-outline bg-surface p-4 shadow-calm dark:border-outline-night dark:bg-surface-night";
const headingClass = "font-messiri text-[15px] font-bold text-ink dark:text-ink-night";
const mutedClass = "text-xs text-ink-muted dark:text-ink-night-muted";
const stepButtonClass =
  "grid size-10 shrink-0 place-items-center rounded-full border border-outline text-lg font-bold text-primary-700 transition hover:border-primary-300 disabled:opacity-40 dark:border-outline-night dark:text-primary-300";

export function TrackingPage() {
  const [data, setData] = useState<TrackingData | null>(null);
  const [today, setToday] = useState("");
  const [fastDate, setFastDate] = useState("");
  const [fastKind, setFastKind] = useState<FastingKind>("voluntary");
  const [qadaDrafts, setQadaDrafts] = useState<Partial<Record<PrayerKey, string>>>({});
  const [notice, setNotice] = useState("");
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const date = dateInTimeZone(Date.now(), getSettings().location.timezone);
      setToday(date);
      setFastDate(date);
      setData(getTracking());
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const update = (next: TrackingData) => {
    setData(next);
    saveTracking(next);
  };

  const history = useMemo(() => (data && today ? lastNDates(today, 30).reverse() : []), [data, today]);
  const fastingEntries = useMemo(
    () => (data ? Object.entries(data.fasting).sort(([a], [b]) => b.localeCompare(a)) : []),
    [data],
  );

  if (!data || !today) {
    return (
      <div className="mx-auto max-w-2xl">
        <p className={mutedClass}>جارٍ تحميل متابعتك…</p>
      </div>
    );
  }

  const doneToday = prayersDoneOn(data, today);
  const counts = fastingCounts(data);
  const kindLabel = (kind: FastingKind) => FASTING_KINDS.find((item) => item.key === kind)?.label ?? kind;

  const downloadExport = () => {
    const blob = new Blob([JSON.stringify(exportTracking(data), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `saii-tracking-${today}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setNotice("تم تصدير نسخة JSON من بيانات المتابعة.");
  };

  const handleImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const imported = importTracking(JSON.parse(await file.text()));
      if (!imported) {
        setNotice("الملف ده مش نسخة متابعة صالحة، ما اتغيّرش أي حاجة.");
        return;
      }
      update(imported);
      setNotice("تم استيراد بيانات المتابعة واستبدال الحالية.");
    } catch {
      setNotice("تعذّرت قراءة الملف، ما اتغيّرش أي حاجة.");
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <header className="mb-5">
        <Link href="/" className="mb-3 inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-primary-700 dark:text-primary-300">
          <Icon name="chevron" className="size-3" />
          الرئيسية
        </Link>
        <div className="relative overflow-hidden rounded-[clamp(132px,34vw,240px)_clamp(132px,34vw,240px)_20px_20px] border-2 border-[#E8B04A] bg-primary-900 px-6 pb-[clamp(24px,5vw,34px)] pt-[clamp(44px,9vw,88px)] text-center shadow-[0_6px_22px_-12px_rgba(11,60,73,0.35)] dark:bg-surface-night-high">
          <h1 className="font-brand text-[30px] leading-[1.7] text-[#F8F2E2]">متابعة الصلاة والصيام</h1>
          <p className="mt-1 text-[12px] leading-6 text-[#F8F2E2]/80">
            علّم على صلواتك، وتابع القضاء والصيام. كل حاجة بتتحفظ على جهازك بس.
          </p>
        </div>
      </header>

      <div className="space-y-3.5">
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="ملخص المتابعة">
          {[
            { label: "صلوات اليوم", value: `${formatNumber(doneToday)} / ${formatNumber(PRAYERS.length)}` },
            { label: "أيام متتالية كاملة", value: formatNumber(prayerStreak(data, today)) },
            { label: "قضاء صلاة متبقٍّ", value: formatNumber(totalQada(data)) },
            { label: "أيام صيام مسجلة", value: formatNumber(counts.total) },
          ].map((stat) => (
            <div key={stat.label} className={`${cardClass} text-center`}>
              <p className="font-messiri text-xl font-bold text-primary-900 dark:text-primary-300">{stat.value}</p>
              <p className={`mt-1 ${mutedClass}`}>{stat.label}</p>
            </div>
          ))}
        </section>

        <section className={cardClass} aria-labelledby="today-prayers-title">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 id="today-prayers-title" className={headingClass}>صلوات اليوم</h2>
            <span className={mutedClass}>{formatDate(today)}</span>
          </div>
          <div className="grid grid-cols-5 gap-2">
            {PRAYERS.map((prayer) => {
              const done = Boolean(data.prayers[today]?.[prayer.key]);
              return (
                <button
                  key={prayer.key}
                  type="button"
                  aria-pressed={done}
                  aria-label={`${prayer.label}: ${done ? "تمت، اضغط للإلغاء" : "اضغط لتعليمها كمنجزة"}`}
                  onClick={() => update(togglePrayer(data, today, prayer.key))}
                  className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl border text-sm font-bold transition ${
                    done
                      ? "border-primary-700 bg-primary-700 text-white dark:border-primary-300 dark:bg-surface-night-high dark:text-primary-300"
                      : "border-outline text-ink-muted hover:border-primary-300 dark:border-outline-night dark:text-ink-night-muted"
                  }`}
                >
                  <span aria-hidden="true" className="text-base leading-none">{done ? "✓" : "○"}</span>
                  {prayer.label}
                </button>
              );
            })}
          </div>
          {doneToday === PRAYERS.length ? (
            <p className="mt-3 text-center text-xs font-semibold text-primary-700 dark:text-primary-300">
              الحمد لله، صلوات اليوم الخمس تمت.
            </p>
          ) : null}
        </section>

        <section className={cardClass} aria-labelledby="qada-title">
          <h2 id="qada-title" className={headingClass}>قضاء الصلوات الفائتة</h2>
          <p className={`mb-3 mt-1 ${mutedClass}`}>
            العدد اللي لسه عليك من كل صلاة. «+» لو فاتتك واحدة، و«−» لما تقضي واحدة، أو اكتب العدد كله مرة واحدة.
          </p>
          <ul className="divide-y divide-outline dark:divide-outline-night">
            {PRAYERS.map((prayer) => (
              <li key={prayer.key} className="flex flex-wrap items-center gap-2 py-2.5">
                <span className="min-w-16 text-sm font-bold text-ink dark:text-ink-night">{prayer.label}</span>
                <button
                  type="button"
                  className={stepButtonClass}
                  disabled={data.qada[prayer.key] === 0}
                  aria-label={`قضيت ${prayer.label} واحدة، إنقاص القضاء`}
                  onClick={() => update(adjustQada(data, prayer.key, -1))}
                >
                  −
                </button>
                <span className="min-w-14 text-center font-messiri text-lg font-bold text-primary-900 dark:text-primary-300" aria-label={`المتبقي من قضاء ${prayer.label}`}>
                  {formatNumber(data.qada[prayer.key])}
                </span>
                <button
                  type="button"
                  className={stepButtonClass}
                  aria-label={`فاتتني ${prayer.label}، زيادة القضاء`}
                  onClick={() => update(adjustQada(data, prayer.key, 1))}
                >
                  +
                </button>
                <span className="ms-auto flex items-center gap-1.5">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    dir="ltr"
                    placeholder="العدد الكلي"
                    aria-label={`تعيين عدد قضاء ${prayer.label} الكلي`}
                    value={qadaDrafts[prayer.key] ?? ""}
                    onChange={(event) => setQadaDrafts((drafts) => ({ ...drafts, [prayer.key]: event.target.value }))}
                    className="h-10 w-24 rounded-xl border border-outline bg-transparent px-2 text-center text-sm text-ink dark:border-outline-night dark:text-ink-night"
                  />
                  <button
                    type="button"
                    className="h-10 rounded-xl bg-primary-100 px-3 text-xs font-bold text-primary-900 transition hover:bg-primary-300/50 dark:bg-surface-night-high dark:text-primary-300"
                    onClick={() => {
                      const raw = qadaDrafts[prayer.key];
                      if (raw === undefined || raw.trim() === "") return;
                      update(setQada(data, prayer.key, Number(raw)));
                      setQadaDrafts((drafts) => ({ ...drafts, [prayer.key]: "" }));
                    }}
                  >
                    تعيين
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className={cardClass} aria-labelledby="fasting-title">
          <div className="flex items-center justify-between gap-2">
            <h2 id="fasting-title" className={headingClass}>سجل الصيام</h2>
            <span className={mutedClass}>
              رمضان {formatNumber(counts.ramadan)} · قضاء {formatNumber(counts.qada)} · تطوع {formatNumber(counts.voluntary)}
              {fastingStreak(data, today) > 1 ? ` · ${formatNumber(fastingStreak(data, today))} أيام متتالية` : ""}
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              type="date"
              dir="ltr"
              max={today}
              value={fastDate}
              aria-label="تاريخ يوم الصيام"
              onChange={(event) => setFastDate(event.target.value)}
              className="h-11 rounded-xl border border-outline bg-transparent px-3 text-sm text-ink dark:border-outline-night dark:text-ink-night"
            />
            <div className="flex gap-1.5" role="group" aria-label="نوع الصيام">
              {FASTING_KINDS.map((kind) => (
                <button
                  key={kind.key}
                  type="button"
                  aria-pressed={fastKind === kind.key}
                  onClick={() => setFastKind(kind.key)}
                  className={`h-11 rounded-xl border px-3.5 text-sm font-bold transition ${
                    fastKind === kind.key
                      ? "border-primary-700 bg-primary-700 text-white dark:border-primary-300 dark:bg-surface-night-high dark:text-primary-300"
                      : "border-outline text-ink-muted hover:border-primary-300 dark:border-outline-night dark:text-ink-night-muted"
                  }`}
                >
                  {kind.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={!isValidDateKey(fastDate)}
              onClick={() => update(setFasting(data, fastDate, fastKind))}
              className="h-11 rounded-xl bg-primary-700 px-4 text-sm font-bold text-white transition disabled:opacity-40 dark:bg-surface-night-high dark:text-primary-300"
            >
              تسجيل اليوم
            </button>
          </div>
          {isValidDateKey(fastDate) && data.fasting[fastDate] ? (
            <p className={`mt-2 ${mutedClass}`}>
              {formatShortDate(fastDate)} مسجل أصلًا كصيام {kindLabel(data.fasting[fastDate])} — التسجيل بنوع تاني بيبدّله.
            </p>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-outline pt-3 dark:border-outline-night">
            <span className="text-sm font-bold text-ink dark:text-ink-night">أيام قضاء صيام لسه عليك</span>
            <button
              type="button"
              className={stepButtonClass}
              disabled={data.fastingQadaOwed === 0}
              aria-label="إنقاص أيام قضاء الصيام المتبقية"
              onClick={() => update(adjustFastingQadaOwed(data, -1))}
            >
              −
            </button>
            <span className="min-w-12 text-center font-messiri text-lg font-bold text-primary-900 dark:text-primary-300">
              {formatNumber(data.fastingQadaOwed)}
            </span>
            <button
              type="button"
              className={stepButtonClass}
              aria-label="زيادة أيام قضاء الصيام المتبقية"
              onClick={() => update(adjustFastingQadaOwed(data, 1))}
            >
              +
            </button>
            <span className={mutedClass}>تسجيل يوم قضاء بينقّص العدد ده تلقائيًا.</span>
          </div>

          {fastingEntries.length > 0 ? (
            <ul className="mt-3 divide-y divide-outline dark:divide-outline-night">
              {fastingEntries.slice(0, 30).map(([date, kind]) => (
                <li key={date} className="flex items-center gap-2 py-2">
                  <span className="text-sm font-semibold text-ink dark:text-ink-night">{formatDate(date)}</span>
                  <span className="rounded-full bg-primary-100 px-2.5 py-0.5 text-[11px] font-bold text-primary-900 dark:bg-surface-night-high dark:text-primary-300">
                    {kindLabel(kind)}
                  </span>
                  <button
                    type="button"
                    aria-label={`حذف صيام ${formatShortDate(date)}`}
                    onClick={() => update(setFasting(data, date, null))}
                    className="ms-auto min-h-9 rounded-lg px-2 text-xs font-semibold text-ink-muted transition hover:text-red-700 dark:text-ink-night-muted"
                  >
                    حذف
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className={`mt-3 ${mutedClass}`}>لسه ما سجلتش أيام صيام.</p>
          )}
          {fastingEntries.length > 30 ? (
            <p className={`mt-2 ${mutedClass}`}>معروض أحدث {formatNumber(30)} يوم من {formatNumber(fastingEntries.length)}.</p>
          ) : null}
        </section>

        <section className={cardClass} aria-labelledby="history-title">
          <h2 id="history-title" className={headingClass}>آخر {formatNumber(30)} يوم</h2>
          <ul className="mt-2 divide-y divide-outline dark:divide-outline-night">
            {history.map((date) => {
              const done = prayersDoneOn(data, date);
              const fast = data.fasting[date];
              return (
                <li key={date} className="flex items-center gap-2 py-2">
                  <span className="min-w-28 text-xs font-semibold text-ink dark:text-ink-night">
                    {date === today ? "اليوم" : formatShortDate(date)}
                  </span>
                  <span className="flex gap-1" aria-label={`${formatNumber(done)} من ${formatNumber(PRAYERS.length)} صلوات`}>
                    {PRAYERS.map((prayer) => (
                      <span
                        key={prayer.key}
                        title={prayer.label}
                        className={`size-2.5 rounded-full ${
                          data.prayers[date]?.[prayer.key]
                            ? "bg-primary-700 dark:bg-primary-300"
                            : "border border-outline-strong bg-transparent dark:border-outline-night-strong"
                        }`}
                      />
                    ))}
                  </span>
                  <span className={mutedClass}>{formatNumber(done)}/{formatNumber(PRAYERS.length)}</span>
                  {fast ? (
                    <span className="ms-auto rounded-full bg-gold-light px-2.5 py-0.5 text-[11px] font-bold text-gold dark:bg-surface-night-high dark:text-primary-300">
                      صيام {kindLabel(fast)}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>

        <section className={cardClass} aria-labelledby="backup-title">
          <h2 id="backup-title" className={headingClass}>نسخة احتياطية</h2>
          <p className={`mb-3 mt-1 ${mutedClass}`}>
            البيانات محفوظة على جهازك بس (localStorage). صدّرها JSON عشان تنقلها أو تحتفظ بيها، والاستيراد بيستبدل البيانات الحالية.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={downloadExport}
              className="h-11 rounded-xl bg-primary-700 px-4 text-sm font-bold text-white dark:bg-surface-night-high dark:text-primary-300"
            >
              تصدير JSON
            </button>
            <button
              type="button"
              onClick={() => importRef.current?.click()}
              className="h-11 rounded-xl border border-outline px-4 text-sm font-bold text-primary-700 transition hover:border-primary-300 dark:border-outline-night dark:text-primary-300"
            >
              استيراد JSON
            </button>
            <input
              ref={importRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              aria-label="اختيار ملف نسخة المتابعة"
              onChange={(event) => {
                void handleImport(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </div>
          {notice ? (
            <p role="status" className="mt-3 text-xs font-semibold text-primary-700 dark:text-primary-300">{notice}</p>
          ) : null}
        </section>
      </div>
    </div>
  );
}
