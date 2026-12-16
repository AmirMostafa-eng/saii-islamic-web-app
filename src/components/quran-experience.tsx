"use client";

import { SURAH_NAME_GLYPHS, SURAH_WORD_GLYPH } from "@/data/surah-name-glyphs";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { BackToSurahIndex } from "@/components/back-to-surah-index";
import { Icon } from "@/components/icons";
import { RubStar } from "@/components/rub-star";
import { defaultSettings, getBookmarks, getLastRead, getSettings, removeBookmark, saveBookmark, saveLastRead, updateSettings, type Bookmark, type PrayerSettings } from "@/lib/storage";
import { getLocalVerse, normalizeArabic, preloadQuranSearch, searchLocalQuran, type QuranVerse } from "@/lib/arabic-search";
import { readCachedPage, storeCachedPage } from "@/lib/quran-page-cache";

type Surah = { number: number; name_arabic: string; name_english: string; verses_count: number; revelation_place: string; pages: [number, number] };
type Reciter = { id: number; name: string; name_arabic: string; style: string };
type Word = { code_v2?: string; text_uthmani: string; line_number: number; verse_key?: string; surah_number?: number; ayah_number?: number; char_type_name: string; juz_number?: number | null; hizb_number?: number | null; sajdah_number?: number | null };
type PagePayload = { source?: string; verses?: Array<{ verse_key?: string; verse_number: number; page_number: number; juz_number?: number; hizb_number?: number; sajdah_number?: number | null; words?: Word[] }>; data?: { words?: Word[] } };
type Tafsir = { text?: string; tafsir?: string; author_name?: string; name?: string; error?: string };

const juzPages = [1, 22, 42, 62, 82, 102, 121, 142, 162, 182, 201, 222, 242, 262, 282, 302, 322, 342, 362, 382, 402, 422, 442, 462, 482, 502, 522, 542, 562, 582];
// First verse of each hizb, 1 to 60. An odd hizb also opens a juz, so hizb 41 opens juz 21.
const hizbStarts = "1:1 2:75 2:142 2:203 2:253 3:15 3:93 3:171 4:24 4:88 4:148 5:27 5:82 6:36 6:111 7:1 7:88 7:171 8:41 9:34 9:93 10:26 11:6 11:84 12:53 13:19 15:1 16:51 17:1 17:99 18:75 20:1 21:1 22:1 23:1 24:21 25:21 26:111 27:56 28:51 29:46 31:22 33:31 34:24 36:28 37:145 39:32 40:41 41:47 43:24 46:1 48:18 51:31 55:1 58:1 62:1 67:1 72:1 78:1 87:1".split(" ");
const sajdahGlyph = "\u06E9";

function hizbMarkAt(word: Word) {
  if (word.verse_key === "1:1") return null;
  const index = hizbStarts.indexOf(word.verse_key ?? "");
  if (index < 0) return null;
  const hizb = word.hizb_number ?? index + 1;
  return { hizb, juz: hizb % 2 === 1 ? word.juz_number ?? (hizb + 1) / 2 : 0 };
}
const tafsirs = [
  { id: "muyassar", label: "الميسر", author: "مجمع الملك فهد" },
  { id: "saadi", label: "السعدي", author: "عبد الرحمن السعدي" },
  { id: "ibnKathir", label: "ابن كثير", author: "إسماعيل بن كثير" },
  { id: "tabari", label: "الطبري", author: "محمد بن جرير الطبري" },
];
const bismillah = "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ";
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

function cleanTafsirText(text: string, edition: string) {
  const cleaned = edition === "tabari" ? text.replace(/\[\[[\s\S]*?\]\]/g, "") : text;
  return edition === "saadi" ? cleaned.replace(/[\t ]*\r?\n+[\t ]*/g, " ").replace(/ {2,}/g, " ").trim() : cleaned.trim();
}

function highlightedAyah(text: string, query: string) {
  const needle = normalizeArabic(query);
  if (!needle) return text;
  let normalized = "";
  const offsets: number[] = [];
  for (let offset = 0; offset < text.length;) {
    const character = String.fromCodePoint(text.codePointAt(offset) ?? 0);
    const folded = normalizeArabic(character);
    for (let i = 0; i < folded.length; i += 1) offsets.push(offset);
    normalized += folded;
    offset += character.length;
  }
  const index = normalized.indexOf(needle);
  if (index < 0 && normalizeArabic(text).includes(needle)) return <mark className="rounded bg-gold/30 px-0.5">{text}</mark>;
  if (index < 0) return text;
  const start = offsets[index] ?? 0;
  let end = offsets[index + needle.length] ?? text.length;
  if (end <= start) end = text.length;
  return <>{text.slice(0, start)}<mark className="rounded bg-gold/30 px-0.5">{text.slice(start, end)}</mark>{text.slice(end)}</>;
}

function verseKeyOf(word: Word, verseKey?: string) {
  if (word.verse_key) return word.verse_key;
  if (verseKey) return verseKey;
  if (word.surah_number && word.ayah_number) return `${word.surah_number}:${word.ayah_number}`;
  return "";
}

// The QCF page font carries the rub-el-hizb mark as a glyph inside the verse text (U+FC41, or U+06DE in the
// fallback text). The glyph stays in place but invisible, so the line keeps its exact width, and the drawn mark
// is centred on it.
function qcfGlyphText(text: string, plain?: string) {
  if (!plain || !plain.trimStart().startsWith("\u06DE")) return text;
  const parts = text.match(/^(\s*)(\S)([\s\S]*)$/);
  if (!parts) return text;
  return <>
    <span className="relative inline-block"><span aria-hidden="true" className="invisible">{parts[1]}{parts[2]}</span><RubStar className="pointer-events-none absolute left-1/2 top-1/2 h-[19.65px] w-[15px] -translate-x-1/2 -translate-y-1/2"/></span>
    {parts[3]}
  </>;
}

function withVerseKeys(verses?: PagePayload["verses"], words?: Word[]): Word[] {
  if (verses) return verses.flatMap((verse) => (verse.words ?? []).map((word) => ({ ...word, verse_key: verseKeyOf(word, verse.verse_key), juz_number: word.juz_number ?? verse.juz_number ?? null, hizb_number: word.hizb_number ?? verse.hizb_number ?? null, sajdah_number: word.sajdah_number ?? verse.sajdah_number ?? null })));
  return (words ?? []).map((word) => (word.verse_key ? word : { ...word, verse_key: verseKeyOf(word) }));
}

export function qcfFamily(page: number) {
  return `QCFPage${page}`;
}

export function ensurePageFont(page: number) {
  if (typeof document === "undefined" || !page) return Promise.resolve();
  const id = `sakina-qcf-page-${page}`;
  if (!document.getElementById(id)) {
    const style = document.createElement("style");
    style.id = id;
    style.textContent = `@font-face{font-family:${qcfFamily(page)};src:url('/api/fonts/qcf-v2/${page}') format('woff2');font-display:block}`;
    document.head.appendChild(style);
  }
  const preloadId = `sakina-qcf-preload-${page}`;
  if (!document.getElementById(preloadId)) {
    const preload = document.createElement("link");
    preload.id = preloadId;
    preload.rel = "preload";
    preload.as = "font";
    preload.type = "font/woff2";
    preload.crossOrigin = "anonymous";
    preload.href = `/api/fonts/qcf-v2/${page}`;
    document.head.appendChild(preload);
  }
  return document.fonts.load(`1em ${qcfFamily(page)}`).then(() => undefined).catch(() => undefined);
}


const bannerMask = (extra: Record<string, string>) => ({ WebkitMaskImage: "url(/banner-frame.svg)", maskImage: "url(/banner-frame.svg)", WebkitMaskRepeat: "no-repeat", maskRepeat: "no-repeat", ...extra });

export function SurahBanner({ surah }: { surah: Surah }) {
  const digits = (value: number) => value.toLocaleString("ar-EG");
  const side = "calc(var(--bh) * 3.448)";
  const label = "absolute flex flex-col items-center justify-center font-sans font-bold leading-none text-primary-900 dark:text-primary-300";
  return <div className="mb-1 mt-3 select-none" data-surah-banner={surah.number}>
    <div className="w-full [container-type:inline-size]">
      <div dir="ltr" className="relative flex w-full" style={{ "--bh": "min(11.09cqw, 3.61rem)", height: "var(--bh)" } as React.CSSProperties}>
        <span aria-hidden="true" className="bg-gold dark:bg-primary-300" style={{ width: side, ...bannerMask({ WebkitMaskSize: "calc(var(--bh) * 7.758621) 100%", maskSize: "calc(var(--bh) * 7.758621) 100%", WebkitMaskPosition: "0 0", maskPosition: "0 0" }) }}/>
        <span aria-hidden="true" className="flex-1 bg-gold dark:bg-primary-300" style={bannerMask({ WebkitMaskSize: "900% 100%", maskSize: "900% 100%", WebkitMaskPosition: "50% 0", maskPosition: "50% 0" })}/>
        <span aria-hidden="true" className="bg-gold dark:bg-primary-300" style={{ width: side, ...bannerMask({ WebkitMaskSize: "calc(var(--bh) * 7.758621) 100%", maskSize: "calc(var(--bh) * 7.758621) 100%", WebkitMaskPosition: "calc(var(--bh) * -4.310345) 0", maskPosition: "calc(var(--bh) * -4.310345) 0" }) }}/>
        <h2 dir="rtl" aria-label={`سورة ${surah.name_arabic}`} className="absolute flex items-center whitespace-nowrap leading-none text-primary-900 dark:text-primary-300" style={{ left: "50%", top: "63%", transform: "translate(-50%, -50%)", fontFamily: "SurahNames", fontSize: "calc(var(--bh) * 0.68)", gap: "0.15em" }}><span aria-hidden="true">{String.fromCodePoint(SURAH_WORD_GLYPH)}</span><span aria-hidden="true">{String.fromCodePoint(SURAH_NAME_GLYPHS[surah.number - 1])}</span></h2>
        <div className={label} style={{ right: "calc(var(--bh) * 1.606)", top: "56%", transform: "translate(50%, -50%)", gap: "calc(var(--bh) * 0.045)" }}>
          <span className="font-amiri font-bold" style={{ fontSize: "calc(var(--bh) * 0.2)" }}>ترتيبها</span>
          <span className="font-amiri font-bold" style={{ fontSize: "calc(var(--bh) * 0.3)" }}>{digits(surah.number)}</span>
        </div>
        <div className={label} style={{ left: "calc(var(--bh) * 1.63)", top: "56%", transform: "translate(-50%, -50%)", gap: "calc(var(--bh) * 0.045)" }}>
          <span className="font-amiri font-bold" style={{ fontSize: "calc(var(--bh) * 0.2)", position: "relative", top: "calc(var(--bh) * 0.05)" }}>آياتها</span>
          <span className="font-amiri font-bold" style={{ fontSize: "calc(var(--bh) * 0.3)" }}>{digits(surah.verses_count)}</span>
        </div>
      </div>
    </div>
    {surah.number !== 1 && surah.number !== 9 && <p dir="rtl" aria-label={bismillah} className="mt-1 flex items-center justify-center text-ink dark:text-ink-night" style={{ fontFamily: "QCFBismillah", fontSize: "1.55rem", lineHeight: 1, paddingBottom: "0.3em" }}><span aria-hidden="true">{"\u0021"}</span><span aria-hidden="true" className="relative inline-block"><span style={{ clipPath: BISMILLAH_BLACK_CLIP }}>{"\u0022"}</span><span className="absolute left-0 top-0 text-[#c8312f] dark:text-[#ff6b68]" style={{ clipPath: BISMILLAH_RED_CLIP }}>{"\u0022"}</span></span><span aria-hidden="true">{"\u0023"}</span></p>}
  </div>;
}

// QCF_BSML glyph 0x22 holds "الله" and "الرحمن" in one outline. These polygons (em units, glyph units / 2048)
// split it at the gap before "الله" (x=3625, and x=3430 below y=-450 for its kasra) so only "الله" is red.
const BISMILLAH_RED_CLIP = "polygon(1.77em -2em, 8em -2em, 8em 3em, 1.675em 3em, 1.675em 1.004em, 1.77em 1.004em)";
const BISMILLAH_BLACK_CLIP = "polygon(-5em -2em, 1.77em -2em, 1.77em 1.004em, 1.675em 1.004em, 1.675em 3em, -5em 3em)";

function PageSkeleton({ lines }: { lines: number }) {
  const count = Math.max(6, Math.min(lines || 15, 15));
  return (
    <div role="status" aria-label="جارٍ تحميل الصفحة" dir="rtl" className="mx-auto max-w-3xl space-y-2">
      <span className="sr-only">جارٍ تحميل الصفحة…</span>
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="flex min-h-10 items-center justify-center">
          <span className="h-4 animate-pulse rounded-full bg-primary-100 dark:bg-surface-night-high" style={{ width: `${68 + ((index * 37) % 27)}%` }} />
        </div>
      ))}
    </div>
  );
}

export function QuranExperience() {
  const router = useRouter();
  const query = useSearchParams();
  const requestedPage = Number(query.get("page")) || 0;
  const requestedVerse = query.get("verse") || "";
  const [surahs, setSurahs] = useState<Surah[]>([]);
  const [reciters, setReciters] = useState<Reciter[]>([]);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<QuranVerse[]>([]);
  const [resultsFor, setResultsFor] = useState("");
  const [searchError, setSearchError] = useState("");
  const [page, setPage] = useState(0);
  const [payload, setPayload] = useState<PagePayload | null>(null);
  const [pageLoading, setPageLoading] = useState(false);
  const [fontPage, setFontPage] = useState(0);
  const [pageError, setPageError] = useState("");
  const [offlineVerse, setOfflineVerse] = useState<QuranVerse | null>(null);
  const [selected, setSelected] = useState("");
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const cardRef = useRef<HTMLElement | null>(null);
  const pageBlockRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLSpanElement | null>(null);
  const markerRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [settings, setSettings] = useState<PrayerSettings>(defaultSettings);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [lastRead, setLastRead] = useState<ReturnType<typeof getLastRead>>(null);
  const [mounted, setMounted] = useState(false);
  const [modal, setModal] = useState<"tafsir" | "reciter" | null>(null);
  const [tafsirId, setTafsirId] = useState("muyassar");
  const [tafsir, setTafsir] = useState<Tafsir | null>(null);
  const [tafsirLoading, setTafsirLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [activeVerse, setActiveVerse] = useState("");
  const audioRef = useRef<HTMLAudioElement>(null);
  const [tafsirVerse, setTafsirVerse] = useState("");
  const touchStartX = useRef<number | null>(null);
  const appNavigation = useRef("");

  useEffect(() => {
    fetch("/data/surahs.json").then((r) => r.json()).then(setSurahs).catch(() => undefined);
    fetch("/data/reciters.json").then((r) => r.json()).then(setReciters).catch(() => undefined);
    const frame = requestAnimationFrame(() => { setSettings(getSettings()); setBookmarks(getBookmarks()); setLastRead(getLastRead()); setTafsirId(getSettings().tafsirId); setMounted(true); });
    const sync = () => { setSettings(getSettings()); setBookmarks(getBookmarks()); setLastRead(getLastRead()); };
    window.addEventListener("sakina:settings-updated", sync);
    window.addEventListener("sakina:last-read-updated", sync);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("sakina:settings-updated", sync); window.removeEventListener("sakina:last-read-updated", sync); };
  }, []);

  const openPage = useCallback(async (target: number, verseKey = "") => {
    const safePage = Math.max(1, Math.min(604, Math.floor(target)));
    setPage(safePage); setSelected(""); setPageError(""); setOfflineVerse(null); setPageLoading(true); setPayload(null); setFontPage(0);
    void ensurePageFont(safePage).then(() => setFontPage(safePage));
    if (verseKey) setActiveVerse(verseKey);
    appNavigation.current = `${safePage}|${verseKey}`;
    router.replace(`/quran?page=${safePage}${verseKey ? `&verse=${encodeURIComponent(verseKey)}` : ""}`, { scroll: false });
    try {
      const response = await fetch(`/api/quran/page/${safePage}`, { signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error("network");
      const data = await response.json() as PagePayload;
      setPayload(data);
      // The page is on screen now. Caching is best effort: a storage quota problem must never become a page error.
      storeCachedPage(window.localStorage, safePage, data);
    } catch {
      let cached: PagePayload | null = null;
      let unreadable = false;
      try { cached = readCachedPage<PagePayload>(window.localStorage, safePage); } catch { unreadable = true; }
      if (cached) setPayload(cached);
      else if (unreadable) setPageError("تعذر قراءة الصفحة المحفوظة.");
      else {
        setPageError("تعذر تحميل صفحة المصحف. يعرض التطبيق آية محفوظة محلياً إن أمكن.");
        try {
          let key = verseKey;
          if (!key) {
            const chapters = surahs.length ? surahs : await fetch("/data/surahs.json").then((r) => r.json() as Promise<Surah[]>);
            const chapter = chapters.filter((item) => item.pages?.[0] <= safePage).at(-1) ?? chapters[0];
            key = `${chapter.number}:1`;
          }
          setOfflineVerse(await getLocalVerse(key));
        } catch { setOfflineVerse(null); }
      }
    } finally { setPageLoading(false); }
    if (safePage < 604) void ensurePageFont(safePage + 1);
    if (safePage < 604) fetch(`/api/quran/page/${safePage + 1}`).then((r) => r.ok ? r.json() : null).then((data) => { if (data) storeCachedPage(window.localStorage, safePage + 1, data); }).catch(() => undefined);
  }, [router, surahs]);

  useEffect(() => {
    if (!requestedPage) return;
    if (appNavigation.current === `${requestedPage}|${requestedVerse}`) { appNavigation.current = ""; return; }
    const frame = requestAnimationFrame(() => void openPage(requestedPage, requestedVerse));
    return () => cancelAnimationFrame(frame);
  }, [requestedPage, requestedVerse, openPage]);

  useEffect(() => {
    if (!page) return;
    const timer = setTimeout(() => setFontPage((current) => (current === page ? current : page)), 1200);
    return () => clearTimeout(timer);
  }, [page]);

  useEffect(() => {
    if (!page || fontPage !== page) return;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (connection?.saveData) return;
    if (connection?.effectiveType && ["slow-2g", "2g", "3g"].includes(connection.effectiveType)) return;
    const timer = setTimeout(() => {
      [page + 1, page + 2, page + 3, page - 1].forEach((target) => {
        if (target >= 1 && target <= 604) void ensurePageFont(target);
      });
      document.querySelectorAll('style[id^="sakina-qcf-page-"], link[id^="sakina-qcf-preload-"]').forEach((node) => {
        const target = Number(node.id.replace(/^sakina-qcf-(page|preload)-/, ""));
        if (!(target >= page - 1 && target <= page + 3)) node.remove();
      });
    }, 900);
    return () => clearTimeout(timer);
  }, [page, fontPage]);

  useEffect(() => {
    if (!requestedVerse || !surahs.length || requestedPage) return;
    fetch(`/api/quran/locate/${encodeURIComponent(requestedVerse)}`).then((r) => r.json()).then((data) => {
      const foundPage = data.verses?.[0]?.page_number ?? data.verse?.page_number;
      if (foundPage) void openPage(Number(foundPage), requestedVerse);
    }).catch(() => undefined);
  }, [requestedVerse, requestedPage, surahs.length, openPage]);

  const pageWords = useMemo(() => withVerseKeys(payload?.verses, payload?.data?.words), [payload]);
  const markerWord = useMemo(() => pageWords.find((word) => word.char_type_name === "end"), [pageWords]);
  const pageFirstVerse = useMemo(() => pageWords[0]?.verse_key?.split(":").map(Number), [pageWords]);
  const boundaryMarks = useMemo(() => {
    const marks = new Map<Word, { hizb: number; juz: number }>();
    pageWords.forEach((word, index) => {
      if (index > 0 && pageWords[index - 1]?.verse_key === word.verse_key) return;
      const mark = hizbMarkAt(word);
      if (mark) marks.set(word, mark);
    });
    return marks;
  }, [pageWords]);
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


  useIsomorphicLayoutEffect(() => {
    const block = pageBlockRef.current;
    if (!block) return;
    const fit = () => {
      block.style.setProperty("--fit", "1");
      const box = block.getBoundingClientRect().width;
      let widest = 0;
      for (const line of Array.from(block.children) as HTMLElement[]) {
        if (!line.querySelector(".font-qcf")) continue;
        const previous = line.style.cssText;
        line.style.whiteSpace = "nowrap"; line.style.width = "max-content";
        widest = Math.max(widest, line.getBoundingClientRect().width);
        line.style.cssText = previous;
      }
      block.style.setProperty("--fit", widest > box && box > 0 ? String(Math.floor((box / widest) * 1000) / 1000) : "1");
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [pageWords, fontPage, page]);

  const filteredSurahs = useMemo(() => {
    const query = normalizeArabic(search);
    if (!query) return surahs;
    return surahs.filter((surah) => normalizeArabic(`${surah.name_arabic} ${surah.name_english}`).includes(query));
  }, [surahs, search]);
  const currentSurah = pageFirstVerse?.[0] ? surahs[pageFirstVerse[0] - 1] : undefined;
  const lastReadSurah = lastRead ? surahs[Number(lastRead.verseKey.split(":")[0]) - 1]?.name_arabic : undefined;
  const byLine = useMemo(() => {
    const lines = new Map<number, Word[]>();
    pageWords.forEach((word) => { const items = lines.get(word.line_number) ?? []; items.push(word); lines.set(word.line_number, items); });
    return [...lines.entries()].sort(([a], [b]) => a - b);
  }, [pageWords]);

  useEffect(() => {
    if (!page || !pageWords.length || pageLoading) return;
    const lastKey = requestedVerse || pageWords.at(-1)?.verse_key;
    if (!lastKey) return;
    saveLastRead({ verseKey: lastKey, page, updatedAt: new Date().toISOString() });
  }, [page, pageWords, pageLoading, requestedVerse]);

  const searchTerm = search.trim();
  const searchActive = normalizeArabic(searchTerm).length >= 2;
  const searchReady = searchActive && resultsFor === searchTerm;

  useEffect(() => {
    if (!searchActive) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      searchLocalQuran(searchTerm)
        .then((found) => { if (!cancelled) { setResults(found); setResultsFor(searchTerm); setSearchError(""); } })
        .catch(() => { if (!cancelled) setSearchError("تعذر تحميل نص البحث. حاول مرة أخرى عند عودة الاتصال."); });
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [searchActive, searchTerm]);

  async function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    if (!searchActive) return;
    try { setResults(await searchLocalQuran(searchTerm)); setResultsFor(searchTerm); setSearchError(""); } catch { setSearchError("تعذر تحميل نص البحث. حاول مرة أخرى عند عودة الاتصال."); }
  }

  async function goToVerse(verseKey: string) {
    try {
      const response = await fetch(`/api/quran/locate/${encodeURIComponent(verseKey)}`);
      const data = await response.json();
      const verse = data.verses?.[0] ?? data.verse;
      if (verse?.page_number) { setResults([]); setResultsFor(""); setSearch(""); await openPage(Number(verse.page_number), verseKey); return; }
    } catch { /* fall back to the surah's first page */ }
    const surah = Number(verseKey.split(":")[0]);
    await openPage(surahs[surah - 1]?.pages?.[0] ?? 1, verseKey);
  }

  function markStopped(verseKey = requestedVerse) {
    const key = verseKey || (offlineVerse ? `${offlineVerse.chapter}:${offlineVerse.verse}` : pageWords.at(-1)?.verse_key);
    if (!key || !page) return;
    saveLastRead({ verseKey: key, page, updatedAt: new Date().toISOString() });
    setSelected("");
  }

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

  function toggleBookmark(verseKey: string) {
    const existing = bookmarks.some((item) => item.verseKey === verseKey);
    if (existing) removeBookmark(verseKey);
    else saveBookmark({ verseKey, page, createdAt: new Date().toISOString() });
    setBookmarks(getBookmarks()); setSelected("");
  }

  async function moveOfflineVerse(delta: number) {
    if (!offlineVerse) return;
    const chapter = surahs[offlineVerse.chapter - 1];
    let nextChapter = offlineVerse.chapter;
    let nextAyah = offlineVerse.verse + delta;
    if (nextAyah < 1 && nextChapter > 1) { nextChapter -= 1; nextAyah = surahs[nextChapter - 1].verses_count; }
    if (nextAyah > chapter.verses_count && nextChapter < 114) { nextChapter += 1; nextAyah = 1; }
    const found = await getLocalVerse(`${nextChapter}:${nextAyah}`);
    if (found) { setOfflineVerse(found); setActiveVerse(`${found.chapter}:${found.verse}`); }
  }

  async function openTafsir(verseKey: string) {
    setTafsirVerse(verseKey); setTafsir(null); setModal("tafsir"); setTafsirLoading(true);
    const [surah, ayah] = verseKey.split(":");
    try { const response = await fetch(`/api/tafsir/${tafsirId}/${surah}/${ayah}`); const data = await response.json(); if (!response.ok) throw new Error(data.error); setTafsir(data); }
    catch { setTafsir({ error: "تعذر تحميل التفسير. يمكنك المحاولة مرة أخرى عند عودة الاتصال." }); }
    finally { setTafsirLoading(false); }
  }

  async function playVerse(verseKey: string) {
    const [surah, ayah] = verseKey.split(":"); setActiveVerse(verseKey); setPlaying(true); setSelected("");
    try {
      const response = await fetch(`/api/quran/audio/${surah}/${ayah}`);
      const data = await response.json();
      const audioList = data.data?.reciters ?? data.reciters ?? [];
      const chosen = audioList.find((item: { id: number }) => String(item.id) === String(settings.reciterId)) ?? audioList[0];
      if (!chosen?.audio_url) throw new Error("لا يتوفر ملف صوتي لهذه الآية");
      const audio = audioRef.current;
      if (audio) { audio.src = chosen.audio_url; await audio.play(); }
    } catch { setPlaying(false); setPageError("تعذر تشغيل هذه الآية. تحقق من الاتصال وحاول مرة أخرى."); }
  }

  async function playAdjacent(delta: number) {
    if (!activeVerse) return;
    let [surah, ayah] = activeVerse.split(":").map(Number); ayah += delta;
    const current = surahs[surah - 1];
    if (ayah < 1 && surah > 1) { surah--; ayah = surahs[surah - 1].verses_count; }
    else if (ayah > current.verses_count && surah < 114) { surah++; ayah = 1; }
    const verseKey = `${surah}:${ayah}`;
    await playVerse(verseKey);
    const lookup = await fetch(`/api/quran/locate/${verseKey}`).then((r) => r.json()).catch(() => null);
    const foundPage = lookup?.verses?.[0]?.page_number ?? lookup?.verse?.page_number;
    if (foundPage && Number(foundPage) !== page) await openPage(Number(foundPage), verseKey);
  }

  const showingReader = page > 0;

  return (
    <div className="mx-auto max-w-6xl">
      {showingReader ? (
        <>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <BackToSurahIndex onClick={() => { setPage(0); setPayload(null); router.replace("/quran"); }} />
            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="jump-surah">انتقل إلى سورة</label>
              <select id="jump-surah" value="" onChange={(event) => { const item = surahs.find((s) => s.number === Number(event.target.value)); if (item) void openPage(item.pages[0], `${item.number}:1`); }} className="min-h-11 rounded-[14px] border border-outline bg-surface-canvas px-3 text-sm text-ink outline-none transition hover:border-gold/60 focus:border-gold focus:ring-2 focus:ring-gold/25 dark:border-outline-night dark:bg-surface-night-canvas dark:text-ink-night"><option value="">اختر سورة</option>{surahs.map((s) => <option key={s.number} value={s.number}>{s.name_arabic}</option>)}</select>
              <label className="sr-only" htmlFor="jump-juz">انتقل إلى جزء</label>
              <select value="" id="jump-juz" onChange={(event) => { const target = juzPages[Number(event.target.value) - 1]; if (target) void openPage(target); }} className="min-h-11 rounded-[14px] border border-outline bg-surface-canvas px-3 text-sm text-ink outline-none transition hover:border-gold/60 focus:border-gold focus:ring-2 focus:ring-gold/25 dark:border-outline-night dark:bg-surface-night-canvas dark:text-ink-night"><option value="">اختر جزءاً</option>{juzPages.map((_, i) => <option key={i} value={i + 1}>الجزء {i + 1}</option>)}</select>
            </div>
          </div>
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_18rem]">
            <section ref={cardRef} className="relative -mx-4 min-w-0 max-sm:overflow-x-clip px-1 py-4 sm:mx-0 sm:rounded-[1.75rem] sm:border sm:border-gold/30 sm:bg-surface-paper sm:px-8 sm:py-8 sm:shadow-sm sm:dark:bg-surface-night-paper" aria-label={`صفحة المصحف ${page}`} onTouchStart={(event) => { touchStartX.current = event.changedTouches[0]?.clientX ?? null; }} onTouchEnd={(event) => { if (touchStartX.current === null) return; const delta = event.changedTouches[0].clientX - touchStartX.current; touchStartX.current = null; if (delta < -55 && page < 604) void openPage(page + 1); else if (delta > 55 && page > 1) void openPage(page - 1); }}>
              <div className="mx-3 mb-5 flex items-center justify-between border-b border-gold/30 pb-3 text-xs sm:mx-0 font-semibold text-ink-muted dark:text-ink-night-muted"><span>{currentSurah?.name_arabic ?? "المصحف الشريف"}</span><span>الصفحة {page} من 604</span></div>
              {!pageLoading && pageWords.length > 0 && fontPage === page && <p className="mx-3 mb-4 rounded-xl bg-gold/10 px-3 py-2 text-center text-xs font-semibold leading-6 text-ink-muted sm:mx-0 dark:text-ink-night-muted">اضغط على رقم الآية{markerWord ? <span className="mx-1 inline-block align-middle font-normal text-[1.45rem] leading-none text-ink dark:text-ink-night" style={{ fontFamily: `${qcfFamily(page)}, serif` }} aria-hidden="true">{markerWord.code_v2 ?? markerWord.text_uthmani}</span> : " "}لفتح التفسير أو الاستماع أو حفظ موضع توقفك</p>}
              {(pageLoading || (pageWords.length > 0 && fontPage !== page)) && <PageSkeleton lines={byLine.length} />}
              {pageError && <div role="status" className="rounded-2xl bg-gold/10 p-5 text-center text-sm">{pageError}<button onClick={() => void openPage(page, requestedVerse)} className="mt-3 block min-h-11 w-full font-bold text-primary-700 dark:text-primary-300">إعادة المحاولة</button></div>}
              {!payload && offlineVerse && <div className="mx-auto max-w-3xl py-5 text-center"><p className="text-xs font-semibold text-ink-muted dark:text-ink-night-muted">آية من النسخة المحفوظة على الجهاز · {surahs[offlineVerse.chapter - 1]?.name_arabic} {offlineVerse.chapter}:{offlineVerse.verse}</p><p className="my-5 font-amiri text-3xl leading-[2.3] text-ink dark:text-ink-night">{offlineVerse.text}</p><div className="flex flex-wrap justify-center gap-2"><button onClick={() => moveOfflineVerse(-1)} className="min-h-11 rounded-xl border border-outline px-4 text-sm dark:border-outline-night">الآية السابقة</button><button onClick={() => { const key = `${offlineVerse.chapter}:${offlineVerse.verse}`; saveLastRead({ verseKey: key, page, updatedAt: new Date().toISOString() }); }} className="min-h-11 rounded-xl bg-primary-900 px-4 text-sm font-bold text-white">احفظ موضع القراءة</button><button onClick={() => moveOfflineVerse(1)} className="min-h-11 rounded-xl border border-outline px-4 text-sm dark:border-outline-night">الآية التالية</button></div></div>}
              {!pageLoading && pageWords.length > 0 && fontPage === page && <div ref={pageBlockRef} dir="rtl" className="mx-auto max-w-3xl space-y-2 text-center" style={{ containerType: "inline-size", fontFamily: `${qcfFamily(page)}, Amiri, serif`, fontSize: `${settings.fontSize}%` }}>
                {byLine.map(([lineNumber, words]) => {
                  const firstWord = words[0];
                  const firstIndex = firstWord ? pageWords.indexOf(firstWord) : -1;
                  const [startSurah, startAyah] = (firstWord?.verse_key ?? "").split(":").map(Number);
                  const opensSurah = Boolean(firstWord) && startAyah === 1 && (firstIndex === 0 || pageWords[firstIndex - 1]?.verse_key !== firstWord.verse_key);
                  const bannerSurah = opensSurah ? surahs[startSurah - 1] : undefined;
                  const boundaryWord = words.find((word) => boundaryMarks.has(word));
                  const boundary = boundaryWord ? boundaryMarks.get(boundaryWord) : undefined;
                  return <Fragment key={lineNumber}>{bannerSurah ? <SurahBanner surah={bannerSurah}/> : null}<div className={`relative min-h-10 ${bannerSurah && boundary ? "mt-5" : ""} text-[min(calc(6.13cqw*var(--fit,1)),calc(1.9rem*var(--fit,1)))] leading-[2.15]`} dir="rtl">{boundary ? <span className="pointer-events-none absolute bottom-full right-0 z-10 mb-[0.5px] flex items-center gap-1 whitespace-nowrap font-sans text-[0.55rem] font-bold leading-none text-gold"><span className="flex items-center gap-1 rounded-full border border-gold/50 bg-gold-light px-[0.4rem] py-[1px] dark:border-primary-300/40 dark:bg-primary-300/10 dark:text-primary-300"><svg aria-hidden="true" viewBox="0 0 12 12" fill="currentColor" fillRule="evenodd" className="size-[0.6rem] shrink-0"><path d="M9.815 7.022 A1.022 1.022 0 0 1 8.793 8.793 A1.022 1.022 0 0 1 7.022 9.815 A1.022 1.022 0 0 1 4.978 9.815 A1.022 1.022 0 0 1 3.207 8.793 A1.022 1.022 0 0 1 2.185 7.022 A1.022 1.022 0 0 1 2.185 4.978 A1.022 1.022 0 0 1 3.207 3.207 A1.022 1.022 0 0 1 4.978 2.185 A1.022 1.022 0 0 1 7.022 2.185 A1.022 1.022 0 0 1 8.793 3.207 A1.022 1.022 0 0 1 9.815 4.978 A1.022 1.022 0 0 1 9.815 7.022ZM8.4 6A2.4 2.4 0 1 1 3.6 6A2.4 2.4 0 1 1 8.4 6Z"/></svg>الحزب {boundary.hizb.toLocaleString("ar-EG")}</span>{boundary.juz ? <span className="rounded-full border border-gold/50 bg-gold-light px-[0.4rem] py-[1px] dark:border-primary-300/40 dark:bg-primary-300/10 dark:text-primary-300">الجزء {boundary.juz.toLocaleString("ar-EG")}</span> : null}</span> : null}{words.map((word, index) => {
                  const verseKey = word.verse_key ?? "";
                  const active = Boolean(verseKey) && (verseKey === activeVerse || verseKey === requestedVerse);
                  const wordIndex = pageWords.indexOf(word);
                  const startsNewVerse = wordIndex === 0 || pageWords[wordIndex - 1]?.verse_key !== verseKey;
                  const endsVerse = wordIndex === pageWords.length - 1 || pageWords[wordIndex + 1]?.verse_key !== verseKey;
                  const ayahNumber = verseKey ? Number(verseKey.split(":")[1]) : Number.NaN;
                  const showAyah = endsVerse && Number.isFinite(ayahNumber);
                  return <span key={`${verseKey || "word"}-${lineNumber}-${index}`} className={`${active ? "rounded-md bg-gold/20" : ""} relative me-[0.05em] last:me-0`}>{startsNewVerse && verseKey ? <span className="sr-only">الآية {verseKey}: </span> : null}{showAyah ? <button ref={(element) => { markerRefs.current[verseKey] = element; }} type="button" onClick={() => setSelected(selected === verseKey ? "" : verseKey)} aria-label={`خيارات الآية ${verseKey.split(":").map((part) => Number(part).toLocaleString("ar-EG")).join(":")}`} aria-haspopup="menu" aria-expanded={selected === verseKey} className="peer absolute left-0 top-1/2 size-8 -translate-y-1/2 rounded-full outline-none focus-visible:outline-none"/> : null}<span className={`font-qcf transition-colors${showAyah && word.char_type_name === "end" ? " peer-focus-visible:text-gold dark:peer-focus-visible:text-primary-300" : ""}${selected === verseKey && showAyah && word.char_type_name === "end" ? " text-gold dark:text-primary-300" : ""}`} style={{ fontFamily: `${qcfFamily(page)}, serif` }}>{qcfGlyphText(word.code_v2 ?? word.text_uthmani, word.text_uthmani)}</span>{showAyah && word.sajdah_number != null ? <span className="pointer-events-none absolute left-1/2 top-full z-10 mt-[0.34rem] flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border border-gold/50 bg-gold/10 px-[0.86rem] py-[1px] font-sans text-[0.55rem] font-bold leading-none text-gold dark:border-primary-300/40 dark:bg-primary-300/10 dark:text-primary-300"><span aria-hidden="true" className="font-amiri text-[0.68rem] leading-none">{sajdahGlyph}</span>سجدة</span> : null}{showAyah && selected === verseKey && verseKey && typeof document !== "undefined" ? createPortal(<span ref={menuRef} dir="rtl" role="menu" aria-label={`خيارات الآية ${verseKey}`} onKeyDown={(event) => handleMenuKeyDown(event, verseKey)} style={{ position: "fixed", top: menuPos?.top ?? 0, left: menuPos?.left ?? 0, visibility: menuPos ? "visible" : "hidden" }} className="z-50 flex flex-wrap gap-1 rounded-[16px] border border-outline bg-surface p-2 text-[0.8rem] font-sans shadow-lg dark:border-outline-night dark:bg-surface-night"><button role="menuitem" className="min-h-10 rounded-lg px-3 hover:bg-gold/20" onClick={() => { closeVerseMenu(verseKey); void openTafsir(verseKey); }}>التفسير</button><button role="menuitem" className="min-h-10 rounded-lg px-3 hover:bg-gold/20" onClick={() => { markStopped(verseKey); restoreMarkerFocus(verseKey); }}>موضع توقفي</button><button role="menuitem" className="min-h-10 rounded-lg px-3 hover:bg-gold/20" onClick={() => { closeVerseMenu(verseKey); void playVerse(verseKey); }}>استمع</button></span>, document.body) : null}</span>;
                })}</div></Fragment>;
                })}
              </div>}
              <div className="mx-3 mt-7 flex items-center justify-between border-t border-gold/30 pt-4 sm:mx-0">
                <button type="button" aria-label="الصفحة السابقة" onClick={() => void openPage(page - 1)} disabled={page <= 1} className="grid size-12 place-items-center rounded-full border border-outline bg-surface transition hover:border-gold/60 disabled:opacity-40 dark:border-outline-night dark:bg-surface-night dark:hover:border-gold/50"><Icon name="chevron" className="size-5"/></button>
                <div className="flex items-center gap-2"><input key={page} aria-label="رقم الصفحة" type="number" min={1} max={604} defaultValue={page} onKeyDown={(event) => { if (event.key === "Enter") void openPage(Number((event.target as HTMLInputElement).value)); }} className="h-11 w-20 rounded-[14px] border border-outline bg-surface-canvas text-center text-sm text-ink outline-none transition focus:border-gold focus:ring-2 focus:ring-gold/25 dark:border-outline-night dark:bg-surface-night-canvas dark:text-ink-night"/><button onClick={(event) => { const input = event.currentTarget.previousElementSibling as HTMLInputElement; void openPage(Number(input.value)); }} className="min-h-11 rounded-full bg-primary-700 px-4 text-sm font-bold text-white transition hover:bg-primary-900">انتقال</button></div>
                <button type="button" aria-label="الصفحة التالية" onClick={() => void openPage(page + 1)} disabled={page >= 604} className="grid size-12 place-items-center rounded-full border border-outline bg-surface transition hover:border-gold/60 disabled:opacity-40 dark:border-outline-night dark:bg-surface-night dark:hover:border-gold/50"><Icon name="chevron" className="size-5 rotate-180"/></button>
              </div>
            </section>
            <aside className="space-y-4">
              <Link href="/bookmarks" className="flex min-h-14 items-center justify-between rounded-[22px] border border-outline bg-surface px-5 font-semibold shadow-calm transition hover:border-gold/60 dark:border-outline-night dark:bg-surface-night dark:hover:border-gold/50">الآيات المحفوظة <span>{bookmarks.length.toLocaleString("ar-EG")}</span></Link>
              <div className="rounded-[22px] border border-outline bg-surface p-5 shadow-calm dark:border-outline-night dark:bg-surface-night"><h2 className="font-messiri text-[17px] font-semibold text-primary-900 dark:text-ink-night">طريقة العرض</h2><p className="mt-2 text-sm text-ink-muted dark:text-ink-night-muted">مصحف المدينة، ١٥ سطراً، وخط صفحة مستقل يُحمّل عند الحاجة.</p><p className="mt-2 text-xs leading-6 text-ink-muted dark:text-ink-night-muted">تُحفظ الصفحات التي تفتحها على جهازك لتكون متاحة دون اتصال.</p></div>
            </aside>
          </div>
              <audio ref={audioRef} className="hidden" onEnded={() => repeat ? void playVerse(activeVerse) : void playAdjacent(1)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => { setPlaying(false); setPageError("تعذر تشغيل ملف التلاوة. جرّب قارئاً آخر."); }} />
          {activeVerse && <div className="fixed inset-x-3 bottom-[5.5rem] z-40 mx-auto flex max-w-lg items-center justify-between gap-2 rounded-2xl border border-outline bg-surface p-2 shadow-xl dark:border-outline-night dark:bg-surface-night lg:bottom-5 lg:right-[calc(17rem+0.75rem)]"><span className="px-3 text-sm font-semibold">{activeVerse}</span><div className="flex gap-1"><button aria-label="الآية السابقة" onClick={() => void playAdjacent(-1)} className="grid size-11 place-items-center rounded-full hover:bg-surface-canvas"><Icon name="chevron" className="size-4"/></button><button aria-label={playing ? "إيقاف" : "تشغيل"} onClick={() => audioRef.current?.paused ? void audioRef.current.play() : audioRef.current?.pause()} className="grid size-11 place-items-center rounded-full bg-primary-900 text-white">{playing ? "Ⅱ" : "▶"}</button><button aria-label="الآية التالية" onClick={() => void playAdjacent(1)} className="grid size-11 place-items-center rounded-full hover:bg-surface-canvas"><Icon name="chevron" className="size-4 rotate-180"/></button><button aria-label="تكرار الآية" aria-pressed={repeat} onClick={() => setRepeat(!repeat)} className={`grid size-11 place-items-center rounded-full ${repeat ? "bg-gold/20 text-primary-900" : "hover:bg-surface-canvas"}`}>↻</button><button aria-label="اختيار القارئ" onClick={() => setModal("reciter")} className="grid size-11 place-items-center rounded-full hover:bg-surface-canvas"><Icon name="book" className="size-5"/></button></div></div>}
        </>
      ) : (
        <>
          <header className="flex flex-wrap items-end justify-between gap-4 pb-5"><div><p className="mb-1 text-[11px] font-semibold text-gold dark:text-[#E8B04A]">وَرَتِّلِ الْقُرْآنَ تَرْتِيلًا</p><h1 className="font-messiri text-[26px] font-semibold leading-[1.34] text-primary-900 dark:text-ink-night">القرآن الكريم</h1><p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">فهرس السور والبحث في آيات القرآن</p></div></header>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
            <section className="order-2 space-y-5 lg:order-1">
              <form onSubmit={(e) => void submitSearch(e)} className="flex gap-2"><label htmlFor="quran-search" className="sr-only">ابحث في آيات القرآن</label><input id="quran-search" value={search} onChange={(e) => setSearch(e.target.value)} onFocus={preloadQuranSearch} enterKeyHint="search" placeholder="ابحث في آيات القرآن" className="min-h-12 min-w-0 flex-1 rounded-[14px] border border-outline bg-surface-canvas px-4 text-sm text-ink outline-none transition hover:border-gold/60 focus:border-gold focus:ring-2 focus:ring-gold/25 dark:border-outline-night dark:bg-surface-night-canvas dark:text-ink-night dark:hover:border-gold/50"/></form>
              {searchError && <p role="alert" className="text-sm text-primary-700 dark:text-gold-light">{searchError}</p>}
              
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{filteredSurahs.map((surah) => <button key={surah.number} onClick={() => void openPage(surah.pages[0], `${surah.number}:1`)} className="flex min-h-[6.3rem] items-center gap-4 rounded-[16px] border border-outline bg-surface p-4 text-right transition hover:border-gold/60 hover:bg-gold-light/50 dark:border-outline-night dark:bg-surface-night dark:hover:border-gold/50 dark:hover:bg-surface-night-high"><span className="font-messiri grid size-11 shrink-0 place-items-center rounded-[14px] bg-primary-100 text-[13px] font-semibold tabular-nums text-primary-700 dark:bg-surface-night-high dark:text-primary-300">{surah.number.toLocaleString("ar-EG")}</span><span className="min-w-0 flex-1"><span className="block text-base font-bold">{surah.name_arabic}</span><span className="mt-1 block text-xs text-ink-muted dark:text-ink-night-muted">{surah.name_english} · {surah.verses_count.toLocaleString("ar-EG")} آية</span></span><Icon name="chevron" className="size-4"/></button>)}</div>{searchActive && !searchReady && !searchError && <p role="status" className="text-sm text-ink-muted dark:text-ink-night-muted">جارٍ البحث…</p>}{searchReady && results.length === 0 && filteredSurahs.length === 0 && <p role="status" className="py-6 text-center text-sm text-ink-muted dark:text-ink-night-muted">لا توجد نتائج</p>}{searchReady && results.length > 0 && <div className="rounded-[22px] border border-outline bg-surface p-4 shadow-calm dark:border-outline-night dark:bg-surface-night"><h2 className="font-messiri px-2 py-2 text-[15px] font-semibold text-primary-900 dark:text-ink-night">نتائج البحث ({results.length})</h2>{results.map((result) => <button key={`${result.chapter}:${result.verse}`} onClick={() => void goToVerse(`${result.chapter}:${result.verse}`)} className="block w-full rounded-[14px] p-3 text-right transition hover:bg-gold-light/50 dark:hover:bg-surface-night-high"><span className="text-xs font-bold text-primary-700 dark:text-primary-300">{surahs[result.chapter - 1]?.name_arabic ?? `سورة ${result.chapter}`} · الآية {result.verse}</span><span className="mt-1 block font-amiri text-lg leading-8">{highlightedAyah(result.text, search)}</span></button>)}</div>}
            </section>
              <aside className="order-1 space-y-4 lg:order-2"><div className="rounded-[22px] border border-outline bg-surface p-5 shadow-calm dark:border-outline-night dark:bg-surface-night"><h2 className="font-messiri text-[17px] font-semibold text-primary-900 dark:text-ink-night">موضع القراءة المحفوظ</h2>{mounted && lastRead ? <><p className="mt-2 text-sm text-ink-muted dark:text-ink-night-muted">{lastReadSurah ?? lastRead.verseKey} · آية {Number(lastRead.verseKey.split(":")[1]).toLocaleString("ar-EG")} · الصفحة {lastRead.page.toLocaleString("ar-EG")}</p><button onClick={() => void openPage(lastRead.page, lastRead.verseKey)} className="mt-3 min-h-11 w-full rounded-full bg-primary-700 text-sm font-bold text-white transition hover:bg-primary-900">متابعة</button></> : <><p className={`mt-2 text-sm text-ink-muted dark:text-ink-night-muted${mounted ? "" : " invisible"}`}>لم تحفظ موضع قراءة بعد.</p><button onClick={() => void openPage(1, "1:1")} className={`mt-3 min-h-11 w-full rounded-full bg-primary-700 text-sm font-bold text-white transition hover:bg-primary-900${mounted ? "" : " invisible"}`}>ابدأ من الفاتحة</button></>}</div><Link href="/bookmarks" className="flex min-h-14 items-center justify-between rounded-[22px] border border-outline bg-surface px-5 font-semibold shadow-calm transition hover:border-gold/60 dark:border-outline-night dark:bg-surface-night dark:hover:border-gold/50">الآيات المحفوظة <span>{bookmarks.length.toLocaleString("ar-EG")}</span></Link><Link href="/quran/tajweed" className="flex min-h-14 items-center justify-between rounded-[22px] border border-outline bg-surface px-5 font-semibold shadow-calm transition hover:border-gold/60 dark:border-outline-night dark:bg-surface-night dark:hover:border-gold/50">أحكام التلاوة <Icon name="chevron" className="size-4 rotate-180" /></Link><p className="px-1 text-xs leading-6 text-ink-muted dark:text-ink-night-muted">نص القرآن: <a href="https://tanzil.net" target="_blank" rel="noreferrer" className="font-semibold text-primary-700 underline dark:text-primary-300">Tanzil، رواية حفص عن عاصم</a>، مع حفظ النص كما ورد.</p></aside>
          </div>
        </>
      )}
      {modal && <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-5" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setModal(null); }}><section role="dialog" aria-modal="true" aria-labelledby="quran-modal-title" className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-t-[22px] border border-outline bg-surface p-5 dark:border-outline-night dark:bg-surface-night sm:rounded-[22px]"><div className="flex items-center justify-between"><h2 id="quran-modal-title" className="font-messiri text-[20px] font-semibold text-primary-900 dark:text-ink-night">{modal === "tafsir" ? `تفسير الآية ${tafsirVerse}` : "اختيار القارئ"}</h2><button aria-label="إغلاق" onClick={() => setModal(null)} className="grid size-11 place-items-center rounded-full hover:bg-surface-canvas dark:hover:bg-surface-night-high">×</button></div>{modal === "tafsir" ? <><div className="my-4 flex flex-wrap gap-2">{tafsirs.map((item) => <button key={item.id} onClick={async () => { setTafsirId(item.id); updateSettings({ tafsirId: item.id }); const [s, a] = tafsirVerse.split(":"); setTafsirLoading(true); setTafsir(null); try { const r = await fetch(`/api/tafsir/${item.id}/${s}/${a}`); const data = await r.json(); if (!r.ok) throw new Error(data.error); setTafsir(data); } catch { setTafsir({ error: "تعذر تحميل التفسير، حاول مرة أخرى." }); } finally { setTafsirLoading(false); } }} className={`min-h-11 rounded-full px-4 text-sm font-semibold transition ${tafsirId === item.id ? "bg-gold-light text-gold dark:bg-surface-night-high dark:text-[#E8B04A]" : "bg-surface-canvas text-ink-muted dark:bg-surface-night-high dark:text-ink-night-muted"}`}>{item.label}</button>)}</div>{tafsirLoading ? <p className="py-8 text-center">جارٍ تحميل التفسير…</p> : <p className="whitespace-pre-wrap text-base leading-8">{tafsir?.error ?? (tafsir?.text ? cleanTafsirText(tafsir.text, tafsirId) : tafsir?.tafsir || "لم يظهر نص التفسير.")}</p>}<p className="mt-4 text-xs text-ink-muted dark:text-ink-night-muted">{tafsirs.find((item) => item.id === tafsirId)?.label} · {tafsirs.find((item) => item.id === tafsirId)?.author}</p></> : <div className="mt-4 grid gap-2 sm:grid-cols-2">{reciters.map((item) => <button key={item.id} onClick={() => { const next = { ...settings, reciterId: String(item.id) }; updateSettings({ reciterId: String(item.id) }); setSettings(next); setModal(null); if (activeVerse) void playVerse(activeVerse); }} className={`min-h-14 rounded-[16px] border px-4 text-right transition ${String(item.id) === settings.reciterId ? "border-gold bg-gold-light dark:border-[#E8B04A]/60 dark:bg-surface-night-high" : "border-outline hover:border-gold/60 dark:border-outline-night"}`}><span className="block font-semibold">{item.name_arabic}</span><span className="text-xs text-ink-muted dark:text-ink-night-muted">{item.name} · {item.style}</span></button>)}</div>}</section></div>}
    </div>
  );
}
