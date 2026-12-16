"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { azkarPeriods, type AzkarPeriod } from "@/data/azkar-periods";
import { getAzkarProgress, saveAzkarProgress, type AzkarProgress } from "@/lib/storage";

type Dhikr = { Text: string; Count: number; Reference: string };
type Chapter = { Audio?: string; Adhkar: Dhikr[] };
type HisnData = Record<string, Chapter>;

function localDate() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function normalizeArabic(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .toLocaleLowerCase("ar");
}

function safeCounts(chapter: Chapter, saved: AzkarProgress[string] | undefined) {
  if (saved?.date === localDate() && Array.isArray(saved.remaining) && saved.remaining.length === chapter.Adhkar.length) {
    return saved.remaining.map((value, index) => Number.isFinite(value) ? Math.max(0, Math.min(chapter.Adhkar[index].Count, value)) : chapter.Adhkar[index].Count);
  }
  return chapter.Adhkar.map((dhikr) => Math.max(1, Number(dhikr.Count) || 1));
}

export function AzkarPage() {
  const [data, setData] = useState<HisnData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [progress, setProgress] = useState<AzkarProgress>({});
  const [playing, setPlaying] = useState(false);
  const [audioAvailable, setAudioAvailable] = useState(true);
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setProgress(getAzkarProgress()));
    let active = true;
    fetch("/data/hisn.json", { cache: "force-cache" })
      .then((response) => {
        if (!response.ok) throw new Error("تعذّر تحميل ملف الأذكار");
        return response.json() as Promise<HisnData>;
      })
      .then((payload) => {
        if (!payload || typeof payload !== "object" || Object.values(payload).some((chapter) => !Array.isArray(chapter.Adhkar))) {
          throw new Error("ملف الأذكار غير صالح");
        }
        if (active) setData(payload);
      })
      .catch(() => {
        if (active) setError("تعذّر تحميل الأذكار. تحقق من اتصالك ثم أعد المحاولة.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    if (!data) return;
    const frame = window.requestAnimationFrame(() => {
      const period = new URLSearchParams(window.location.search).get("period") as AzkarPeriod | null;
      if (period && period in azkarPeriods) {
        const chapter = azkarPeriods[period].chapter;
        if (data[chapter]) setSelected(chapter);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [data]);

  const chapters = useMemo(() => {
    if (!data) return [];
    const search = normalizeArabic(query.trim());
    return Object.keys(data).filter((title) => normalizeArabic(title).includes(search));
  }, [data, query]);

  const chapter = selected && data ? data[selected] : null;
  const remaining = chapter ? safeCounts(chapter, progress[selected ?? ""]) : [];
  const totalCount = chapter?.Adhkar.reduce((sum, dhikr) => sum + Math.max(1, dhikr.Count), 0) ?? 0;
  const completedCount = chapter ? chapter.Adhkar.reduce((sum, dhikr, index) => sum + Math.max(0, dhikr.Count - (remaining[index] ?? dhikr.Count)), 0) : 0;
  const progressPercent = totalCount ? Math.round((completedCount / totalCount) * 100) : 0;

  const saveCounts = useCallback((chapterTitle: string, counts: number[]) => {
    setProgress((current) => {
      const next = { ...current, [chapterTitle]: { date: localDate(), remaining: counts } };
      saveAzkarProgress(next);
      return next;
    });
  }, []);

  function countDhikr(index: number) {
    if (!chapter || !selected || remaining[index] <= 0) return;
    const next = [...remaining];
    next[index] = Math.max(0, next[index] - 1);
    saveCounts(selected, next);
  }

  function resetDhikr(index: number) {
    if (!chapter || !selected) return;
    const next = [...remaining];
    next[index] = Math.max(1, chapter.Adhkar[index].Count);
    saveCounts(selected, next);
  }

  function resetChapter() {
    if (!chapter || !selected) return;
    saveCounts(selected, chapter.Adhkar.map((dhikr) => Math.max(1, dhikr.Count)));
  }

  async function toggleAudio() {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
      return;
    }
    try {
      await audio.play();
      setPlaying(true);
    } catch {
      setAudioAvailable(false);
      setPlaying(false);
    }
  }

  function selectChapter(title: string) {
    setSelected(title);
    setAudioAvailable(true);
    setPlaying(false);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  }

  return (
    <div className="space-y-6 lg:space-y-8">
      <div className="flex flex-col items-start gap-3 pb-5 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
        <div>
          <p className="mb-1 text-[11px] font-semibold text-gold dark:text-[#E8B04A]">ذكرٌ يطمئن به القلب</p>
          <h1 className="font-messiri text-[26px] font-semibold leading-[1.34] text-primary-900 dark:text-ink-night">الأذكار والمسبحة</h1>
          <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">أذكار حصن المسلم، مع المصدر والعدد لكل ذكر.</p>
        </div>
        <Link href="/" className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-outline bg-surface px-4 text-sm font-semibold text-primary-900 transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night dark:text-primary-300">العودة للرئيسية <Icon name="arrow" className="size-4 rotate-180" /></Link>
      </div>

      {!selected && (
        <>
          <section aria-labelledby="period-shortcuts-title" className="rounded-[22px] border border-outline bg-surface p-5 shadow-calm dark:border-outline-night dark:bg-surface-night sm:p-6">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-gold-light text-gold dark:bg-surface-night-high dark:text-primary-300"><Icon name="sparkles" className="size-5" /></span>
              <h2 id="period-shortcuts-title" className="font-messiri text-[17px] font-semibold text-primary-900 dark:text-ink-night">ابدأ بوردٍ مختصر</h2>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
              {(Object.entries(azkarPeriods) as Array<[AzkarPeriod, (typeof azkarPeriods)[AzkarPeriod]]>).map(([key, item]) => (
                <button key={key} type="button" disabled={!data?.[item.chapter]} onClick={() => selectChapter(item.chapter)} className="flex min-h-14 items-center justify-between gap-2 rounded-[16px] border border-outline bg-surface-canvas px-4 text-sm font-bold text-primary-900 transition hover:border-gold/60 hover:bg-gold-light/50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-outline-night dark:bg-surface-night-canvas dark:text-primary-300 dark:hover:border-gold/50 dark:hover:bg-surface-night-high">
                  {item.label}<Icon name="chevron" className="size-4 rotate-180" />
                </button>
              ))}
            </div>
          </section>

          <section aria-labelledby="chapter-index-title" className="rounded-[22px] border border-outline bg-surface p-5 shadow-calm dark:border-outline-night dark:bg-surface-night sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-gold-light text-gold dark:bg-surface-night-high dark:text-primary-300"><Icon name="book" className="size-5" /></span>
                <div>
                <h2 id="chapter-index-title" className="font-messiri text-[17px] font-semibold text-primary-900 dark:text-ink-night">فهرس الأذكار</h2>
                <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">{data ? `${Object.keys(data).length.toLocaleString("ar-EG")} باباً من حصن المسلم` : "جارٍ تحميل الأبواب"}</p>
                </div>
              </div>
              <label className="w-full sm:max-w-sm">
                <span className="sr-only">ابحث في الأذكار</span>
                <span className="relative block"><Icon name="search" className="absolute right-4 top-1/2 size-5 -translate-y-1/2 text-ink-muted dark:text-ink-night-muted" /><input value={query} onChange={(event) => setQuery(event.target.value)} type="search" placeholder="ابحث في عناوين الأبواب" className="min-h-12 w-full rounded-[14px] border border-outline bg-surface-canvas pe-11 ps-4 text-sm text-ink outline-none transition hover:border-gold/60 focus:border-gold focus:ring-2 focus:ring-gold/25 dark:border-outline-night dark:bg-surface-night-canvas dark:text-ink-night dark:hover:border-gold/50" /></span>
              </label>
            </div>
            {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error} <button type="button" onClick={() => window.location.reload()} className="font-bold underline">إعادة المحاولة</button></p>}
            {loading && <div className="mt-5 space-y-2" aria-label="جارٍ تحميل الأذكار">{[1, 2, 3, 4].map((value) => <div key={value} className="h-14 animate-pulse rounded-2xl bg-surface-canvas dark:bg-surface-night-canvas" />)}</div>}
            {!loading && data && <ul className="mt-4 grid gap-2 md:grid-cols-2">
              {chapters.map((title, index) => {
                const summary = data[title];
                const chapterProgress = safeCounts(summary, progress[title]);
                const total = summary.Adhkar.reduce((sum, item) => sum + Math.max(1, item.Count), 0);
                const done = summary.Adhkar.reduce((sum, item, itemIndex) => sum + Math.max(0, item.Count - chapterProgress[itemIndex]), 0);
                return <li key={title}><button type="button" onClick={() => selectChapter(title)} className="flex min-h-14 w-full items-center gap-3 rounded-[16px] border border-outline bg-surface px-4 py-3 text-right transition hover:border-gold/60 hover:bg-gold-light/50 dark:border-outline-night dark:bg-surface-night dark:hover:border-gold/50 dark:hover:bg-surface-night-high"><span className="font-messiri grid size-8 shrink-0 place-items-center rounded-full bg-primary-100 text-[11px] font-semibold tabular-nums text-primary-700 dark:bg-surface-night-high dark:text-primary-300">{(index + 1).toLocaleString("ar-EG")}</span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-ink dark:text-ink-night">{title}</span><span className="mt-0.5 block text-xs text-ink-muted dark:text-ink-night-muted">{summary.Adhkar.length.toLocaleString("ar-EG")} أذكار · {total ? `${Math.round((done / total) * 100).toLocaleString("ar-EG")}% أُنجز` : ""}</span></span><Icon name="chevron" className="size-4 shrink-0 rotate-180 text-primary-700 dark:text-primary-300" /></button></li>;
              })}
              {chapters.length === 0 && <li className="col-span-full rounded-2xl bg-surface-canvas p-5 text-center text-sm text-ink-muted dark:bg-surface-night-canvas dark:text-ink-night-muted">لا توجد أبواب مطابقة للبحث.</li>}
            </ul>}
          </section>
        </>
      )}

      {selected && chapter && (
        <section className="mx-auto max-w-4xl space-y-5" aria-labelledby="chapter-title">
          <div className="rounded-[22px] bg-primary-900 p-5 text-white shadow-calm sm:p-6">
            <button type="button" onClick={() => { setSelected(null); setPlaying(false); audioRef.current?.pause(); }} className="mb-5 inline-flex min-h-10 items-center gap-2 rounded-full bg-white/10 px-4 text-xs font-semibold hover:bg-white/20"><Icon name="arrow" className="size-4" />كل الأبواب</button>
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-semibold text-primary-100">ورد اليوم · {chapter.Adhkar.length.toLocaleString("ar-EG")} أذكار</p>
                <h2 id="chapter-title" className="mt-1 text-xl font-bold sm:text-2xl">{selected}</h2>
              </div>
              <div className="flex items-center gap-3">
                <div className="min-w-32">
                  <div className="flex justify-between text-xs"><span>إنجاز الورد</span><span>{progressPercent.toLocaleString("ar-EG")}٪</span></div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-[#E8B04A] transition-[width]" style={{ width: `${progressPercent}%` }} /></div>
                </div>
                <button type="button" onClick={resetChapter} aria-label="إعادة عدادات الباب" className="grid size-11 place-items-center rounded-full bg-white/10 hover:bg-white/20"><span aria-hidden="true">↻</span></button>
              </div>
            </div>
            {chapter.Audio && audioAvailable && <div className="mt-5 flex items-center justify-between gap-3 border-t border-white/15 pt-4">
              <p className="text-xs text-primary-100">استمع إلى صوت هذا الباب</p>
              <button type="button" onClick={() => void toggleAudio()} className="inline-flex min-h-10 items-center gap-2 rounded-full bg-white/10 px-4 text-xs font-bold hover:bg-white/20"><Icon name={playing ? "sun" : "play"} className="size-4" />{playing ? "إيقاف مؤقت" : "تشغيل الصوت"}</button>
              <audio ref={audioRef} src={chapter.Audio} preload="none" onEnded={() => setPlaying(false)} onError={() => { setAudioAvailable(false); setPlaying(false); }} onPause={() => setPlaying(false)} onPlay={() => setPlaying(true)} />
            </div>}
          </div>

          {chapter.Adhkar.map((dhikr, index) => {
            const count = remaining[index] ?? dhikr.Count;
            const completed = count === 0;
            return (
              <article key={`${selected}-${index}`} className={`rounded-[22px] border bg-surface p-5 shadow-calm transition-colors dark:bg-surface-night sm:p-6 ${completed ? "border-gold dark:border-[#E8B04A]/60" : "border-outline dark:border-outline-night"}`}>
                <div className="mb-4 flex items-center justify-between gap-3">
                  <span className="rounded-full bg-gold-light px-3 py-1 text-xs font-bold text-gold dark:bg-surface-night-high dark:text-[#E8B04A]">الذكر {(index + 1).toLocaleString("ar-EG")}</span>
                  <span className="text-xs text-ink-muted dark:text-ink-night-muted">{completed ? "أتممت هذا الذكر" : `التكرار المطلوب: ${Math.max(1, dhikr.Count).toLocaleString("ar-EG")}`}</span>
                </div>
                <p lang="ar" className="font-quran text-xl leading-[2.15] text-primary-900 dark:text-ink-night sm:text-2xl">{dhikr.Text}</p>
                <div className="mt-5 flex flex-col gap-4 border-t border-outline pt-4 dark:border-outline-night sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs leading-6 text-ink-muted dark:text-ink-night-muted"><span className="font-bold text-ink dark:text-ink-night">المصدر: </span>{dhikr.Reference}</p>
                  <div className="flex items-center gap-2 self-start sm:self-auto">
                    <button type="button" onClick={() => resetDhikr(index)} aria-label={`إعادة عداد الذكر ${index + 1}`} className="grid size-11 place-items-center rounded-full border border-outline bg-surface text-ink-muted transition hover:border-gold/60 hover:bg-gold-light/50 dark:border-outline-night dark:bg-surface-night dark:text-ink-night-muted dark:hover:bg-surface-night-high">↻</button>
                    <button type="button" onClick={() => countDhikr(index)} disabled={completed} aria-label={completed ? `اكتمل الذكر ${index + 1}` : `تسجيل تكرار للذكر ${index + 1}`} className={`flex min-h-12 min-w-28 items-center justify-center gap-2 rounded-full px-5 text-sm font-bold transition active:scale-95 ${completed ? "bg-primary-100 text-primary-900 dark:bg-surface-night-high dark:text-primary-300" : "bg-primary-700 text-white hover:bg-primary-900"}`}>
                      <span>{completed ? "تمّ" : "سبّح"}</span><span className="tabular-nums">{count.toLocaleString("ar-EG")}</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}

          {progressPercent === 100 && <div className="rounded-[22px] border border-gold/40 bg-gold-light p-5 text-center dark:border-[#E8B04A]/40 dark:bg-surface-night-high"><p className="font-bold text-primary-900 dark:text-primary-300">تقبّل الله ذكرك وطاعتك</p><p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">أتممت ورد {selected} لهذا اليوم.</p></div>}
        </section>
      )}

      <p className="text-center text-xs text-ink-muted dark:text-ink-night-muted">النصوص والمراجع من كتاب حصن المسلم لسعيد بن علي بن وهف القحطاني. محفوظة محلياً بحسب رخصة المصدر.</p>
    </div>
  );
}
