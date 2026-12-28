"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { BackToSurahIndex } from "@/components/back-to-surah-index";
import { Icon } from "@/components/icons";
import { SurahBanner } from "@/components/quran-experience";
import { PAGE_CACHE_CAP, readCachedPage, storeCachedPage } from "@/lib/quran-page-cache";
import { splitAyah, WARSH_TOTAL_PAGES as TOTAL_PAGES, warshAudioUrl, warshFamily, warshFontUrl, warshPageFile as pageFile, warshPageOfVerse, type WarshAyah, type WarshPage } from "@/lib/warsh";
import { defaultSettings, getBookmarks, getLastRead, getSettings, saveLastRead, updateSettings, type Bookmark, type LastRead, type PrayerSettings } from "@/lib/storage";

type WarshSurah = { number: number; name_arabic: string; name_english: string; verses_count: number; revelation_place: string; pages: [number, number] };
type WarshReciter = { id: number; name: string; name_arabic: string; style: string };

const CACHE_NAMESPACE = "warsh:";
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

// The range fonts carry every glyph of the pages they cover and are a couple of
// megabytes each, so a page waits for its own fonts before it paints rather
// than showing empty boxes, and the browser keeps them for later pages.
export function ensureWarshFont(range: number) {
  if (typeof document === "undefined" || !range) return Promise.resolve();
  const id = `saii-warsh-font-${range}`;
  if (!document.getElementById(id)) {
    const style = document.createElement("style");
    style.id = id;
    style.textContent = `@font-face{font-family:${warshFamily(range)};src:url('${warshFontUrl(range)}') format('truetype');font-display:block}`;
    document.head.appendChild(style);
  }
  const preloadId = `saii-warsh-preload-${range}`;
  if (!document.getElementById(preloadId)) {
    const preload = document.createElement("link");
    preload.id = preloadId;
    preload.rel = "preload";
    preload.as = "font";
    preload.type = "font/ttf";
    preload.crossOrigin = "anonymous";
    preload.href = warshFontUrl(range);
    document.head.appendChild(preload);
  }
  return document.fonts.load(`1em ${warshFamily(range)}`).then(() => undefined).catch(() => undefined);
}

function ensureWarshTextFont() {
  if (typeof document === "undefined") return;
  const id = "saii-warsh-text-font";
  if (document.getElementById(id)) return;
  const style = document.createElement("style");
  style.id = id;
  style.textContent = "@font-face{font-family:WarshText;src:url('/api/fonts/warsh-text') format('woff2');font-display:swap}";
  document.head.appendChild(style);
}

const digits = (value: number) => value.toLocaleString("ar-EG");

function PageSkeleton() {
  return (
    <div role="status" aria-label="جارٍ تحميل الصفحة" dir="rtl" className="mx-auto max-w-3xl space-y-2">
      <span className="sr-only">جارٍ تحميل الصفحة…</span>
      {Array.from({ length: 12 }).map((_, index) => (
        <div key={index} className="flex min-h-10 items-center justify-center">
          <span className="h-4 animate-pulse rounded-full bg-primary-100 dark:bg-surface-night-high" style={{ width: `${70 + ((index * 31) % 26)}%` }} />
        </div>
      ))}
    </div>
  );
}

export function WarshExperience() {
  const router = useRouter();
  const query = useSearchParams();
  const requestedPage = Number(query.get("page")) || 0;
  const requestedVerse = query.get("verse") || "";
  const [surahs, setSurahs] = useState<WarshSurah[]>([]);
  const [reciters, setReciters] = useState<WarshReciter[]>([]);
  const [pageStarts, setPageStarts] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  const [payload, setPayload] = useState<WarshPage | null>(null);
  const [pageLoading, setPageLoading] = useState(false);
  const [pageError, setPageError] = useState("");
  const [fontPage, setFontPage] = useState(0);
  const [selected, setSelected] = useState("");
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const [settings, setSettings] = useState<PrayerSettings>(defaultSettings);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [lastRead, setLastRead] = useState<LastRead | null>(null);
  const [mounted, setMounted] = useState(false);
  const [modal, setModal] = useState<"reciter" | null>(null);
  const [playing, setPlaying] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [activeVerse, setActiveVerse] = useState("");
  const audioRef = useRef<HTMLAudioElement>(null);
  const cardRef = useRef<HTMLElement | null>(null);
  const menuRef = useRef<HTMLSpanElement | null>(null);
  const markerRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const touchStartX = useRef<number | null>(null);
  const appNavigation = useRef("");

  useEffect(() => {
    fetch("/data/warsh/surahs.json").then((r) => r.json()).then(setSurahs).catch(() => undefined);
    fetch("/data/warsh/reciters.json").then((r) => r.json()).then(setReciters).catch(() => undefined);
    fetch("/data/warsh/page-starts.json").then((r) => r.json()).then(setPageStarts).catch(() => undefined);
    const frame = requestAnimationFrame(() => { setSettings(getSettings()); setBookmarks(getBookmarks()); setLastRead(getLastRead()); setMounted(true); });
    ensureWarshTextFont();
    const sync = () => { setSettings(getSettings()); setBookmarks(getBookmarks()); setLastRead(getLastRead()); };
    window.addEventListener("sakina:settings-updated", sync);
    window.addEventListener("sakina:last-read-updated", sync);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("sakina:settings-updated", sync); window.removeEventListener("sakina:last-read-updated", sync); };
  }, []);

  // The next page is warmed once the current one is on screen, but not on a
  // metered or slow connection: each page brings its own range font.
  const prefetch = useCallback((target: number) => {
    if (target < 1 || target > TOTAL_PAGES) return;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (connection?.saveData) return;
    if (connection?.effectiveType && ["slow-2g", "2g", "3g"].includes(connection.effectiveType)) return;
    fetch(pageFile(target)).then((r) => (r.ok ? r.json() : null)).then((data: WarshPage | null) => {
      if (!data) return;
      storeCachedPage(window.localStorage, target, data, PAGE_CACHE_CAP, CACHE_NAMESPACE);
      [...new Set(data.a.map((item) => item.f))].forEach((range) => void ensureWarshFont(range));
    }).catch(() => undefined);
  }, []);

  const openPage = useCallback(async (target: number, verseKey = "") => {
    const safePage = Math.max(1, Math.min(TOTAL_PAGES, Math.floor(target)));
    setPage(safePage); setSelected(""); setPageError(""); setPageLoading(true); setPayload(null); setFontPage(0);
    if (verseKey) setActiveVerse(verseKey);
    appNavigation.current = `${safePage}|${verseKey}`;
    router.replace(`/quran?riwayah=warsh&page=${safePage}${verseKey ? `&verse=${encodeURIComponent(verseKey)}` : ""}`, { scroll: false });
    let data: WarshPage | null = null;
    try {
      const response = await fetch(pageFile(safePage), { signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error("network");
      data = await response.json() as WarshPage;
      storeCachedPage(window.localStorage, safePage, data, PAGE_CACHE_CAP, CACHE_NAMESPACE);
    } catch {
      try { data = readCachedPage<WarshPage>(window.localStorage, safePage, CACHE_NAMESPACE); } catch { data = null; }
      if (!data) setPageError("تعذر تحميل صفحة المصحف. تحقق من اتصال الإنترنت ثم أعد المحاولة.");
    }
    if (data) {
      const ranges = [...new Set(data.a.map((item) => item.f))];
      await Promise.all(ranges.map((range) => ensureWarshFont(range)));
      setPayload(data);
      setFontPage(safePage);
    }
    setPageLoading(false);
    prefetch(safePage + 1);
  }, [router, prefetch]);

  useEffect(() => {
    if (!requestedPage) return;
    if (appNavigation.current === `${requestedPage}|${requestedVerse}`) { appNavigation.current = ""; return; }
    const frame = requestAnimationFrame(() => void openPage(requestedPage, requestedVerse));
    return () => cancelAnimationFrame(frame);
  }, [requestedPage, requestedVerse, openPage]);

  // Opening ورش with nothing chosen picks up the saved Warsh position, so the
  // reader comes back where it was left.
  useEffect(() => {
    if (requestedPage || !mounted) return;
    const stored = getLastRead();
    if (stored?.riwayah === "warsh" && stored.page >= 1) {
      const frame = requestAnimationFrame(() => void openPage(stored.page, stored.verseKey));
      return () => cancelAnimationFrame(frame);
    }
    return undefined;
  }, [requestedPage, mounted, openPage]);

  const segments = useMemo(() => {
    type Segment = { kind: "banner"; surah: WarshSurah } | { kind: "basmalah"; text: string } | { kind: "ayat"; ayat: WarshAyah[] };
    const out: Segment[] = [];
    let run: WarshAyah[] = [];
    const flush = () => { if (run.length) { out.push({ kind: "ayat", ayat: run }); run = []; } };
    for (const entry of payload?.a ?? []) {
      const [surahNumber, ayahNumber] = entry.k.split(":").map(Number);
      if (ayahNumber === 1) {
        flush();
        const surah = surahs[surahNumber - 1];
        if (surah) out.push({ kind: "banner", surah });
        if (entry.b) out.push({ kind: "basmalah", text: entry.b });
      }
      run.push(entry);
    }
    flush();
    return out;
  }, [payload, surahs]);

  const currentSurah = useMemo(() => {
    const first = payload?.a[0]?.k.split(":")[0];
    return first ? surahs[Number(first) - 1] : undefined;
  }, [payload, surahs]);

  const pageOfVerse = useCallback((verseKey: string) => warshPageOfVerse(pageStarts, verseKey), [pageStarts]);

  useEffect(() => {
    if (!page || !payload || pageLoading) return;
    const lastKey = requestedVerse || payload.a.at(-1)?.k;
    if (!lastKey) return;
    saveLastRead({ verseKey: lastKey, page, riwayah: "warsh", updatedAt: new Date().toISOString() });
  }, [page, payload, pageLoading, requestedVerse]);

  const placeMenu = useCallback(() => {
    if (!selected) return;
    const marker = markerRefs.current[selected];
    const menu = menuRef.current;
    if (!marker || !menu) return;
    const markerRect = marker.getBoundingClientRect();
    const cardRect = cardRef.current?.getBoundingClientRect();
    const cardLeft = cardRect ? cardRect.left : 0;
    const cardTop = cardRect ? cardRect.top : 0;
    const boundLeft = Math.max(cardLeft, 0);
    const boundTop = Math.max(cardTop, 0);
    const boundRight = Math.min(cardRect ? cardRect.right : window.innerWidth, window.innerWidth);
    const bottomBars = Array.from(document.querySelectorAll("nav, footer")).filter((element) => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.position === "fixed" && rect.height > 0 && rect.bottom >= window.innerHeight - 1;
    });
    const bottomChrome = bottomBars.reduce((tallest, element) => Math.max(tallest, element.getBoundingClientRect().height), 0);
    const boundBottom = Math.min(cardRect ? cardRect.bottom : window.innerHeight, window.innerHeight - bottomChrome);
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    const gap = 10;
    const margin = 6;
    const roomBelow = boundBottom - markerRect.bottom;
    const roomAbove = markerRect.top - boundTop;
    const openBelow = roomBelow >= height + gap || roomBelow >= roomAbove;
    const rawTop = openBelow ? markerRect.bottom + gap : markerRect.top - height - gap;
    const rawLeft = markerRect.left + markerRect.width / 2 - width / 2;
    setMenuPos({
      top: Math.min(Math.max(rawTop, boundTop + margin), Math.max(boundTop + margin, boundBottom - height - margin)),
      left: Math.min(Math.max(rawLeft, boundLeft + margin), Math.max(boundLeft + margin, boundRight - width - margin)),
    });
  }, [selected]);

  useIsomorphicLayoutEffect(() => {
    if (!selected) { setMenuPos(null); return; }
    placeMenu();
  }, [selected, placeMenu, payload]);

  useEffect(() => {
    if (!selected || !menuPos) return;
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
  }, [selected, menuPos]);

  useEffect(() => {
    if (!selected) return;
    const close = () => setSelected("");
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (menuRef.current?.contains(target)) return;
      if (markerRefs.current[selected]?.contains(target)) return;
      close();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [selected]);

  function restoreMarkerFocus(verseKey: string) {
    markerRefs.current[verseKey]?.focus();
  }

  function closeVerseMenu(verseKey: string) {
    setSelected("");
    restoreMarkerFocus(verseKey);
  }

  function handleMenuKeyDown(event: ReactKeyboardEvent<HTMLSpanElement>, verseKey: string) {
    if (event.key === "Escape") { event.preventDefault(); closeVerseMenu(verseKey); return; }
    if (event.key === "Tab") { closeVerseMenu(verseKey); return; }
    const forward = event.key === "ArrowLeft" || event.key === "ArrowDown";
    const backward = event.key === "ArrowRight" || event.key === "ArrowUp";
    if (!forward && !backward) return;
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
    if (items.length === 0) return;
    event.preventDefault();
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const step = forward ? 1 : -1;
    const next = index === -1 ? (forward ? 0 : items.length - 1) : (index + step + items.length) % items.length;
    items[next]?.focus();
  }

  function markStopped(verseKey = requestedVerse) {
    const key = verseKey || payload?.a.at(-1)?.k;
    if (!key || !page) return;
    saveLastRead({ verseKey: key, page, riwayah: "warsh", updatedAt: new Date().toISOString() });
    setSelected("");
  }

  async function playVerse(verseKey: string) {
    setActiveVerse(verseKey); setPlaying(true); setSelected("");
    const audio = audioRef.current;
    if (!audio) return;
    audio.src = warshAudioUrl(settings.warshReciterId, verseKey);
    try { await audio.play(); } catch { setPlaying(false); setPageError("تعذر تشغيل هذه الآية. تحقق من الاتصال وحاول مرة أخرى."); }
  }

  async function playAdjacent(delta: number) {
    if (!activeVerse) return;
    let [surah, ayah] = activeVerse.split(":").map(Number);
    ayah += delta;
    const current = surahs[surah - 1];
    if (ayah < 1 && surah > 1) { surah -= 1; ayah = surahs[surah - 1]?.verses_count ?? 1; }
    else if (current && ayah > current.verses_count && surah < 114) { surah += 1; ayah = 1; }
    else if (!current || ayah < 1 || ayah > current.verses_count) return;
    const verseKey = `${surah}:${ayah}`;
    await playVerse(verseKey);
    const target = pageOfVerse(verseKey);
    if (target && target !== page) await openPage(target, verseKey);
  }

  const showingReader = page > 0;

  return (
    <div>
      {showingReader ? (
        <>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <BackToSurahIndex onClick={() => { setPage(0); setPayload(null); router.replace("/quran?riwayah=warsh"); }} />
            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="warsh-jump-surah">انتقل إلى سورة</label>
              <select id="warsh-jump-surah" value="" onChange={(event) => { const item = surahs.find((s) => s.number === Number(event.target.value)); if (item) void openPage(item.pages[0], `${item.number}:1`); }} className="min-h-11 rounded-xl border border-outline bg-surface px-3 text-sm dark:border-outline-night dark:bg-surface-night"><option value="">اختر سورة</option>{surahs.map((s) => <option key={s.number} value={s.number}>{s.name_arabic}</option>)}</select>
            </div>
          </div>
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_18rem]">
            <section ref={cardRef} className="relative -mx-4 min-w-0 max-sm:overflow-x-clip px-1 py-4 sm:mx-0 sm:rounded-[1.75rem] sm:border sm:border-gold/30 sm:bg-surface-paper sm:px-8 sm:py-8 sm:shadow-sm sm:dark:bg-surface-night-paper" aria-label={`صفحة المصحف ${page} برواية ورش`} onTouchStart={(event) => { touchStartX.current = event.changedTouches[0]?.clientX ?? null; }} onTouchEnd={(event) => { if (touchStartX.current === null) return; const delta = event.changedTouches[0].clientX - touchStartX.current; touchStartX.current = null; if (delta < -55 && page < TOTAL_PAGES) void openPage(page + 1); else if (delta > 55 && page > 1) void openPage(page - 1); }}>
              <div className="mx-3 mb-5 flex items-center justify-between border-b border-gold/30 pb-3 text-xs sm:mx-0 font-semibold text-ink-muted dark:text-ink-night-muted"><span>{currentSurah?.name_arabic ?? "المصحف الشريف"}</span><span>الصفحة {digits(page)} من {digits(TOTAL_PAGES)}</span></div>
              {!pageLoading && payload && fontPage === page && <p className="mx-3 mb-4 rounded-xl bg-gold/10 px-3 py-2 text-center text-xs font-semibold leading-6 text-ink-muted sm:mx-0 dark:text-ink-night-muted">اضغط على رقم الآية لفتح الاستماع أو حفظ موضع توقفك</p>}
              {(pageLoading || (payload && fontPage !== page)) && <PageSkeleton />}
              {pageError && <div role="status" className="rounded-2xl bg-gold/10 p-5 text-center text-sm">{pageError}<button onClick={() => void openPage(page, requestedVerse)} className="mt-3 block min-h-11 w-full font-bold text-primary-700 dark:text-primary-300">إعادة المحاولة</button></div>}
              {!pageLoading && payload && fontPage === page && (
                <div dir="rtl" className="mx-auto max-w-3xl" style={{ containerType: "inline-size", fontSize: `${settings.fontSize}%` }}>
                  {segments.map((segment, index) => {
                    if (segment.kind === "banner") return <SurahBanner key={`banner-${segment.surah.number}-${index}`} surah={segment.surah} />;
                    if (segment.kind === "basmalah") return <p key={`basmalah-${index}`} aria-label="البسملة" className="mb-2 mt-1 text-center text-ink dark:text-ink-night" style={{ fontFamily: "WarshText, Amiri, serif", fontSize: "min(9cqw, 1.75rem)", lineHeight: 1.9 }}>{segment.text}</p>;
                    return (
                      <p key={`ayat-${index}`} className="text-justify text-ink dark:text-ink-night" style={{ fontSize: "min(6.13cqw, 1.9rem)", lineHeight: 2.35, textAlignLast: "center", wordSpacing: "0.08em" }}>
                        {segment.ayat.map((entry) => {
                          const { words, mark } = splitAyah(entry);
                          const active = entry.k === activeVerse || entry.k === requestedVerse;
                          return (
                            <Fragment key={entry.k}>
                              <span className={active ? "rounded-md bg-gold/20" : undefined}>
                                <span style={{ fontFamily: `${warshFamily(entry.f)}, Amiri, serif` }}>{words}</span>
                                <button
                                  ref={(element) => { markerRefs.current[entry.k] = element; }}
                                  type="button"
                                  onClick={() => setSelected(selected === entry.k ? "" : entry.k)}
                                  aria-label={`خيارات الآية ${entry.k.split(":").map((part) => digits(Number(part))).join(":")}`}
                                  aria-haspopup="menu"
                                  aria-expanded={selected === entry.k}
                                  className={`mx-[0.12em] rounded-md outline-none ${selected === entry.k ? "text-gold dark:text-primary-300" : ""} focus-visible:text-gold dark:focus-visible:text-primary-300`}
                                  style={{ fontFamily: `${warshFamily(entry.f)}, serif` }}
                                >{mark}</button>
                              </span>{" "}
                            </Fragment>
                          );
                        })}
                      </p>
                    );
                  })}
                </div>
              )}
              {selected && typeof document !== "undefined" && createPortal(
                <span ref={menuRef} dir="rtl" role="menu" aria-label={`خيارات الآية ${selected}`} onKeyDown={(event) => handleMenuKeyDown(event, selected)} style={{ position: "fixed", top: menuPos?.top ?? 0, left: menuPos?.left ?? 0, visibility: menuPos ? "visible" : "hidden" }} className="z-50 flex flex-wrap gap-1 rounded-xl border border-outline bg-surface p-2 text-[0.8rem] font-sans shadow-lg dark:border-outline-night dark:bg-surface-night">
                  <button role="menuitem" className="min-h-10 rounded-lg px-3 hover:bg-gold/20" onClick={() => { markStopped(selected); restoreMarkerFocus(selected); }}>موضع توقفي</button>
                  <button role="menuitem" className="min-h-10 rounded-lg px-3 hover:bg-gold/20" onClick={() => { const verse = selected; closeVerseMenu(verse); void playVerse(verse); }}>استمع</button>
                </span>,
                document.body,
              )}
              <div className="mx-3 mt-7 flex items-center justify-between border-t border-gold/30 pt-4 sm:mx-0">
                <button type="button" aria-label="الصفحة السابقة" onClick={() => void openPage(page - 1)} disabled={page <= 1} className="grid size-12 place-items-center rounded-full border border-outline disabled:opacity-40 dark:border-outline-night"><Icon name="chevron" className="size-5"/></button>
                <div className="flex items-center gap-2"><input key={page} aria-label="رقم الصفحة" type="number" min={1} max={TOTAL_PAGES} defaultValue={page} onKeyDown={(event) => { if (event.key === "Enter") void openPage(Number((event.target as HTMLInputElement).value)); }} className="h-11 w-20 rounded-xl border border-outline bg-transparent text-center text-sm dark:border-outline-night"/><button onClick={(event) => { const input = event.currentTarget.previousElementSibling as HTMLInputElement; void openPage(Number(input.value)); }} className="min-h-11 rounded-xl bg-primary-900 px-4 text-sm font-bold text-white">انتقال</button></div>
                <button type="button" aria-label="الصفحة التالية" onClick={() => void openPage(page + 1)} disabled={page >= TOTAL_PAGES} className="grid size-12 place-items-center rounded-full border border-outline disabled:opacity-40 dark:border-outline-night"><Icon name="chevron" className="size-5 rotate-180"/></button>
              </div>
            </section>
            <aside className="space-y-4">
              <Link href="/bookmarks" className="flex min-h-14 items-center justify-between rounded-2xl border border-outline bg-surface px-5 font-semibold dark:border-outline-night dark:bg-surface-night">الآيات المحفوظة <span>{bookmarks.length.toLocaleString("ar-EG")}</span></Link>
              <div className="rounded-2xl border border-outline bg-surface p-4 dark:border-outline-night dark:bg-surface-night"><h2 className="font-bold">رواية ورش عن نافع</h2><p className="mt-2 text-sm text-ink-muted dark:text-ink-night-muted">مصحف المدينة برواية ورش، ٦٠٤ صفحات، وخط صفحة مستقل يُحمّل عند الحاجة.</p><p className="mt-2 text-xs leading-6 text-ink-muted dark:text-ink-night-muted">تُحفظ الصفحات التي تفتحها على جهازك لتكون متاحة دون اتصال.</p></div>
            </aside>
          </div>
          <audio ref={audioRef} className="hidden" onEnded={() => repeat ? void playVerse(activeVerse) : void playAdjacent(1)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => { setPlaying(false); setPageError("تعذر تشغيل ملف التلاوة. جرّب قارئاً آخر."); }} />
          {activeVerse && <div className="fixed inset-x-3 bottom-[5.5rem] z-40 mx-auto flex max-w-lg items-center justify-between gap-2 rounded-2xl border border-outline bg-surface p-2 shadow-xl dark:border-outline-night dark:bg-surface-night lg:bottom-5 lg:right-[calc(17rem+0.75rem)]"><span className="px-3 text-sm font-semibold">{activeVerse.split(":").map((part) => digits(Number(part))).join(":")}</span><div className="flex gap-1"><button aria-label="الآية السابقة" onClick={() => void playAdjacent(-1)} className="grid size-11 place-items-center rounded-full hover:bg-surface-canvas"><Icon name="chevron" className="size-4"/></button><button aria-label={playing ? "إيقاف" : "تشغيل"} onClick={() => audioRef.current?.paused ? void audioRef.current.play() : audioRef.current?.pause()} className="grid size-11 place-items-center rounded-full bg-primary-900 text-white">{playing ? "Ⅱ" : "▶"}</button><button aria-label="الآية التالية" onClick={() => void playAdjacent(1)} className="grid size-11 place-items-center rounded-full hover:bg-surface-canvas"><Icon name="chevron" className="size-4 rotate-180"/></button><button aria-label="تكرار الآية" aria-pressed={repeat} onClick={() => setRepeat(!repeat)} className={`grid size-11 place-items-center rounded-full ${repeat ? "bg-gold/20 text-primary-900" : "hover:bg-surface-canvas"}`}>↻</button><button aria-label="اختيار القارئ" onClick={() => setModal("reciter")} className="grid size-11 place-items-center rounded-full hover:bg-surface-canvas"><Icon name="book" className="size-5"/></button></div></div>}
        </>
      ) : (
        <>
          <header className="mb-7 flex flex-wrap items-end justify-between gap-4"><div><p className="mb-2 text-xs font-bold text-gold">وَرَتِّلِ الْقُرْآنَ تَرْتِيلًا</p><h1 className="text-3xl font-bold text-primary-900 dark:text-primary-200">القرآن الكريم</h1><p className="mt-2 text-sm text-ink-muted dark:text-ink-night-muted">فهرس السور · رواية ورش عن نافع</p></div></header>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
            <section className="order-2 space-y-5 lg:order-1">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{surahs.map((surah) => <button key={surah.number} onClick={() => void openPage(surah.pages[0], `${surah.number}:1`)} className="flex min-h-[6.3rem] items-center gap-4 rounded-2xl border border-outline bg-surface p-4 text-right transition hover:border-gold hover:shadow-sm dark:border-outline-night dark:bg-surface-night"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary-100 text-sm font-bold text-primary-900 dark:bg-surface-night-high dark:text-primary-300">{surah.number.toLocaleString("ar-EG")}</span><span className="min-w-0 flex-1"><span className="block text-base font-bold">{surah.name_arabic}</span><span className="mt-1 block text-xs text-ink-muted dark:text-ink-night-muted">{surah.name_english} · {surah.verses_count.toLocaleString("ar-EG")} آية</span></span><Icon name="chevron" className="size-4"/></button>)}</div>
            </section>
            <aside className="order-1 space-y-4 lg:order-2">
              <div className="rounded-2xl border border-outline bg-surface p-5 dark:border-outline-night dark:bg-surface-night"><h2 className="font-bold">موضع القراءة المحفوظ</h2>{mounted && lastRead?.riwayah === "warsh" ? <><p className="mt-2 text-sm text-ink-muted dark:text-ink-night-muted">{surahs[Number(lastRead.verseKey.split(":")[0]) - 1]?.name_arabic ?? lastRead.verseKey} · آية {digits(Number(lastRead.verseKey.split(":")[1]))} · الصفحة {digits(lastRead.page)}</p><button onClick={() => void openPage(lastRead.page, lastRead.verseKey)} className="mt-3 min-h-11 w-full rounded-xl bg-primary-900 text-sm font-bold text-white">متابعة</button></> : <><p className={`mt-2 text-sm text-ink-muted dark:text-ink-night-muted${mounted ? "" : " invisible"}`}>لم تحفظ موضع قراءة في رواية ورش بعد.</p><button onClick={() => void openPage(1, "1:1")} className={`mt-3 min-h-11 w-full rounded-xl bg-primary-900 text-sm font-bold text-white${mounted ? "" : " invisible"}`}>ابدأ من الفاتحة</button></>}</div>
              <Link href="/bookmarks" className="flex min-h-14 items-center justify-between rounded-2xl border border-outline bg-surface px-5 font-semibold dark:border-outline-night dark:bg-surface-night">الآيات المحفوظة <span>{bookmarks.length.toLocaleString("ar-EG")}</span></Link>
              <p className="px-1 text-xs leading-6 text-ink-muted dark:text-ink-night-muted">نص القرآن: <a href="https://quranpedia.net" target="_blank" rel="noreferrer" className="font-semibold text-primary-700 underline dark:text-primary-300">quranpedia</a>، رواية ورش عن نافع، مع حفظ النص كما ورد.</p>
            </aside>
          </div>
        </>
      )}
      {modal === "reciter" && <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-5" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setModal(null); }}><section role="dialog" aria-modal="true" aria-labelledby="warsh-reciter-title" className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-t-[1.75rem] border border-outline bg-surface p-5 dark:border-outline-night dark:bg-surface-night sm:rounded-[1.75rem]"><div className="flex items-center justify-between"><h2 id="warsh-reciter-title" className="text-xl font-bold">اختيار القارئ · رواية ورش</h2><button aria-label="إغلاق" onClick={() => setModal(null)} className="grid size-11 place-items-center rounded-full hover:bg-surface-canvas dark:hover:bg-surface-night-high">×</button></div><div className="mt-4 grid gap-2 sm:grid-cols-2">{reciters.map((item) => <button key={item.id} onClick={() => { updateSettings({ warshReciterId: String(item.id) }); setSettings({ ...settings, warshReciterId: String(item.id) }); setModal(null); if (activeVerse) void playVerse(activeVerse); }} className={`min-h-14 rounded-xl border px-4 text-right ${String(item.id) === settings.warshReciterId ? "border-primary-700 bg-primary-100 dark:border-gold dark:bg-surface-night-high" : "border-outline dark:border-outline-night"}`}><span className="block font-semibold">{item.name_arabic}</span><span className="text-xs text-ink-muted dark:text-ink-night-muted">{item.name} · {item.style}</span></button>)}</div></section></div>}
    </div>
  );
}
