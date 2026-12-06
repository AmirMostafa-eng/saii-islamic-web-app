"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Icon } from "@/components/icons";
import { SurahBanner, ensurePageFont, qcfFamily } from "@/components/quran-experience";
import { defaultSettings, getSettings, updateSettings } from "@/lib/storage";

type Surah = { number: number; name_arabic: string; name_english: string; verses_count: number; revelation_place: string; pages: [number, number] };
type Reciter = { id: number; name: string; name_arabic: string; style: string };
type Radio = { id: number; name: string; url: string };
type Word = { verse_key?: string; line_number?: number; code_v2?: string; text_uthmani?: string; char_type_name?: string };

const pageCache = new Map<number, Word[]>();
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

async function fetchPage(number: number) {
  const cached = pageCache.get(number);
  if (cached) return cached;
  const response = await fetch(`/api/quran/page/${number}`, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error("page");
  const payload = (await response.json()) as { verses?: { words?: Word[] }[]; data?: { words?: Word[] } };
  const words = payload.verses ? payload.verses.flatMap((item) => item.words ?? []) : payload.data?.words ?? [];
  if (!Array.isArray(words) || words.length === 0) throw new Error("page");
  pageCache.set(number, words);
  return words;
}

type TurnStyle = "slide" | "flip" | "curl" | "scroll";
const TURN_STYLES: TurnStyle[] = ["slide", "flip", "curl", "scroll"];
const TURN_EASING = "360ms cubic-bezier(.22,.61,.36,1)";

function readTurnStyle(): TurnStyle {
  if (typeof window === "undefined") return "slide";
  const value = new URLSearchParams(window.location.search).get("turn");
  return TURN_STYLES.includes(value as TurnStyle) ? (value as TurnStyle) : "slide";
}

function turnAnimation(style: TurnStyle, direction: "next" | "prev", role: "in" | "out") {
  const suffix = direction === "next" ? "next" : "prev";
  const fill = role === "out" ? "forwards" : "both";
  if (style === "flip") return `turn-flip-${role}-${suffix} ${TURN_EASING} ${fill}`;
  if (style === "scroll") return `turn-scroll-${role}-${suffix} ${TURN_EASING} ${fill}`;
  return role === "out" ? `mushaf-page-out-${suffix} ${TURN_EASING} forwards` : `mushaf-page-${suffix} ${TURN_EASING} both`;
}

const digits = (value: number) => value.toLocaleString("ar-EG", { useGrouping: false });
const PRELOAD_AHEAD = 3;
const PRELOAD_PAGE_AYAHS = 3;

function pageFontReady(number: number) {
  return typeof document !== "undefined" && Boolean(document.getElementById(`sakina-qcf-page-${number}`)) && document.fonts.check(`1em ${qcfFamily(number)}`);
}

export function ListenPage() {
  const [surahs, setSurahs] = useState<Surah[]>([]);
  const [reciters, setReciters] = useState<Reciter[]>([]);
  const [reciterId, setReciterId] = useState(defaultSettings.reciterId);
  const [surah, setSurah] = useState(1);
  const [ayah, setAyah] = useState(1);
  const [page, setPage] = useState(1);
  const [pageWords, setPageWords] = useState<Word[]>([]);
  const [pageLoading, setPageLoading] = useState(true);
  const [pageError, setPageError] = useState("");
  const [fontPage, setFontPage] = useState(0);
  const [turnDir, setTurnDir] = useState<"next" | "prev">("next");
  const [outgoing, setOutgoing] = useState<{ id: number; page: number; words: Word[]; dir: "next" | "prev"; fit: string } | null>(null);
  const [turnStyle, setTurnStyle] = useState<TurnStyle>("slide");
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"quran" | "radio">("quran");
  const [radios, setRadios] = useState<Radio[]>([]);
  const [radio, setRadio] = useState<Radio | null>(null);
  const [radiosError, setRadiosError] = useState("");
  const audioRef = useRef<HTMLAudioElement>(null);
  const urlCache = useRef(new Map<string, string>());
  const token = useRef(0);
  const reciterRef = useRef(reciterId);
  const warmRef = useRef(new Map<string, HTMLAudioElement>());
  const wantedRef = useRef(new Set<string>());
  const pageRef = useRef(1);
  const pageBlockRef = useRef<HTMLDivElement>(null);
  const surahRef = useRef(0);
  const renderedRef = useRef<{ page: number; words: Word[] }>({ page: 0, words: [] });
  const outgoingId = useRef(0);
  const reduceRef = useRef(false);

  useEffect(() => {
    reciterRef.current = reciterId;
    urlCache.current.clear();
  }, [reciterId]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setReciterId(getSettings().reciterId));
    fetch("/data/surahs.json").then((r) => r.json()).then(setSurahs).catch(() => setError("تعذر تحميل قائمة السور."));
    fetch("/data/reciters.json").then((r) => r.json()).then(setReciters).catch(() => undefined);
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (mode !== "radio" || radios.length > 0) return;
    let active = true;
    fetch("/api/radio").then((response) => response.json()).then((data: { radios?: Radio[] }) => {
      if (!active) return;
      const list = data.radios ?? [];
      setRadios(list);
      if (list.length === 0) setRadiosError("تعذر تحميل قائمة الإذاعات. جرّب تحديث الصفحة.");
    }).catch(() => { if (active) setRadiosError("تعذر تحميل قائمة الإذاعات. جرّب تحديث الصفحة."); });
    return () => { active = false; };
  }, [mode, radios.length]);

  const audioUrl = useCallback(async (s: number, a: number) => {
    const key = `${reciterRef.current}:${s}:${a}`;
    const cached = urlCache.current.get(key);
    if (cached) return cached;
    const response = await fetch(`/api/quran/audio/${s}/${a}`);
    const data = await response.json();
    const list = data.data?.reciters ?? data.reciters ?? [];
    const chosen = list.find((item: { id: number }) => String(item.id) === String(reciterRef.current)) ?? list[0];
    if (!chosen?.audio_url) throw new Error("no audio");
    urlCache.current.set(key, chosen.audio_url);
    return chosen.audio_url as string;
  }, []);

  const clearWarm = useCallback(() => {
    wantedRef.current.clear();
    for (const element of warmRef.current.values()) { element.removeAttribute("src"); element.load(); }
    warmRef.current.clear();
  }, []);

  // Keeps the next few ayahs buffering, in playback order so the surah end is covered too.
  // Ayahs still in the window are left alone, so advancing does not refetch what is already warm.
  const preload = useCallback((s: number, a: number) => {
    const wanted: { s: number; a: number }[] = [];
    let currentSurah = s;
    let currentAyah = a;
    while (wanted.length < PRELOAD_AHEAD) {
      const count = surahs[currentSurah - 1]?.verses_count ?? 0;
      if (currentAyah < count) { currentAyah += 1; wanted.push({ s: currentSurah, a: currentAyah }); continue; }
      if (currentSurah >= surahs.length) break;
      currentSurah += 1; currentAyah = 1; wanted.push({ s: currentSurah, a: currentAyah });
    }
    wantedRef.current = new Set(wanted.map((item) => `${item.s}:${item.a}`));
    for (const [key, element] of warmRef.current) {
      if (wantedRef.current.has(key)) continue;
      element.removeAttribute("src"); element.load(); warmRef.current.delete(key);
    }
    for (const item of wanted) {
      const key = `${item.s}:${item.a}`;
      if (warmRef.current.has(key)) continue;
      void audioUrl(item.s, item.a).then((url) => {
        if (!wantedRef.current.has(key)) return;
        const warm = new Audio();
        warm.preload = "auto";
        warm.src = url;
        warmRef.current.set(key, warm);
      }).catch(() => undefined);
    }
  }, [audioUrl, surahs]);

  const prefetchPage = useCallback((number: number) => {
    if (number < 1 || number > 604) return;
    if (pageCache.has(number) && pageFontReady(number)) return;
    void fetchPage(number).then(() => ensurePageFont(number)).catch(() => undefined);
  }, []);

  const openPage = useCallback(async (target: number) => {
    const safe = Math.min(604, Math.max(1, target));
    const direction = safe < pageRef.current ? "prev" : "next";
    setTurnDir(direction);
    const leaving = renderedRef.current;
    if (!reduceRef.current && leaving.page > 0 && leaving.page !== safe && leaving.words.length > 0) {
      outgoingId.current += 1;
      setOutgoing({ id: outgoingId.current, page: leaving.page, words: leaving.words, dir: direction, fit: pageBlockRef.current?.style.getPropertyValue("--fit") || "1" });
    }
    const prefetched = pageCache.get(safe);
    if (prefetched && pageFontReady(safe)) {
      pageRef.current = safe;
      setPageError("");
      setPageWords(prefetched); setPage(safe); setFontPage(safe); setPageLoading(false);
      prefetchPage(safe + 1); prefetchPage(safe - 1);
      return;
    }
    setPageLoading(true); setPageError("");
    try {
      const words = await fetchPage(safe);
      await ensurePageFont(safe);
      pageRef.current = safe;
      setPageWords(words); setPage(safe); setFontPage(safe); setPageLoading(false);
      prefetchPage(safe + 1); prefetchPage(safe - 1);
    } catch {
      setPageLoading(false);
      setPageError("تعذر تحميل صفحة المصحف. تحقق من الاتصال ثم أعد المحاولة.");
    }
  }, [prefetchPage]);

  useEffect(() => {
    if (!surahs.length || surahRef.current === surah) return;
    surahRef.current = surah;
    void openPage(surahs[surah - 1]?.pages?.[0] ?? 1);
  }, [surah, surahs, openPage]);

  useEffect(() => {
    if (!pageWords.length || pageLoading) return;
    const key = `${surah}:${ayah}`;
    if (pageWords.some((word) => word.verse_key === key)) return;
    let cancelled = false;
    void (async () => {
      const next = page < 604 ? await fetchPage(page + 1).catch(() => null) : null;
      if (!cancelled && next?.some((word) => word.verse_key === key)) { void openPage(page + 1); return; }
      const previousPage = page > 1 ? await fetchPage(page - 1).catch(() => null) : null;
      if (!cancelled && previousPage?.some((word) => word.verse_key === key)) { void openPage(page - 1); return; }
      const response = await fetch(`/api/quran/locate/${key}`).catch(() => null);
      if (!response?.ok) return;
      const data = await response.json().catch(() => null);
      const located = Number(data?.verse?.page_number ?? data?.data?.page_number ?? data?.page_number);
      if (!cancelled && Number.isFinite(located) && located > 0) void openPage(located);
    })();
    return () => { cancelled = true; };
  }, [ayah, surah, page, pageWords, pageLoading, openPage]);

  useEffect(() => {
    if (!pageWords.length || pageLoading) return;
    const [firstSurah, firstAyah] = (pageWords[0]?.verse_key ?? "").split(":").map(Number);
    const [lastSurah, lastAyah] = (pageWords[pageWords.length - 1]?.verse_key ?? "").split(":").map(Number);
    const [currentSurah, currentAyah] = `${surah}:${ayah}`.split(":").map(Number);
    if (firstSurah !== lastSurah || firstSurah !== currentSurah) return;
    if (lastAyah - currentAyah <= PRELOAD_PAGE_AYAHS) prefetchPage(page + 1);
    if (currentAyah - firstAyah <= PRELOAD_PAGE_AYAHS) prefetchPage(page - 1);
  }, [ayah, surah, page, pageWords, pageLoading, prefetchPage]);

  // dev-only switch (?turn=), read once after mount so SSR and hydration stay on the default
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setTurnStyle(readTurnStyle()); }, []);

  useEffect(() => { renderedRef.current = { page, words: pageWords }; }, [page, pageWords]);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => { reduceRef.current = query.matches; };
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!outgoing) return;
    const timer = window.setTimeout(() => setOutgoing(null), 700);
    return () => window.clearTimeout(timer);
  }, [outgoing]);

  useIsoLayoutEffect(() => {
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
  }, [pageWords, fontPage]);

  const play = useCallback(async (s: number, a: number) => {
    const mine = ++token.current;
    setSurah(s); setAyah(a); setError(""); setLoading(true);
    try {
      const url = await audioUrl(s, a);
      if (mine !== token.current) return;
      const audio = audioRef.current;
      if (audio) { audio.src = url; await audio.play(); }
      preload(s, a);
    } catch {
      if (mine === token.current) { setPlaying(false); setError("تعذر تشغيل هذه الآية. تحقق من الاتصال وحاول مرة أخرى."); }
    } finally {
      if (mine === token.current) setLoading(false);
    }
  }, [audioUrl, preload]);

  const playRadio = useCallback(async (item: Radio) => {
    token.current++;
    clearWarm();
    setRadio(item); setError(""); setLoading(true);
    const audio = audioRef.current;
    try {
      if (audio) { audio.src = item.url; await audio.play(); }
    } catch {
      setPlaying(false); setError("تعذر تشغيل هذه الإذاعة. جرّب إذاعة أخرى.");
    } finally {
      setLoading(false);
    }
  }, [clearWarm]);

  const total = surahs[surah - 1]?.verses_count ?? 0;

  function next() {
    if (ayah < total) void play(surah, ayah + 1);
    else if (surah < 114) void play(surah + 1, 1);
    else setPlaying(false);
  }
  function previous() {
    if (ayah > 1) void play(surah, ayah - 1);
    else if (surah > 1) void play(surah - 1, surahs[surah - 2]?.verses_count ?? 1);
  }
  function toggle() {
    const audio = audioRef.current;
    if (audio?.src && audio.currentSrc && !audio.ended && audio.readyState > 0) { if (audio.paused) void audio.play(); else audio.pause(); }
    else void play(surah, ayah);
  }
  function chooseSurah(number: number) {
    token.current++;
    clearWarm();
    audioRef.current?.pause();
    setPlaying(false); setSurah(number); setAyah(1); setLoading(false); setError("");
    if (audioRef.current) audioRef.current.removeAttribute("src");
  }
  function chooseReciter(id: string) {
    clearWarm();
    setReciterId(id); updateSettings({ reciterId: id });
    reciterRef.current = id; urlCache.current.clear();
    if (playing || loading) void play(surah, ayah);
  }

  useEffect(() => () => clearWarm(), [clearWarm]);

  useEffect(() => {
    if (!playing) return;
    document.getElementById(`listen-verse-${surah}-${ayah}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [ayah, surah, playing, page, fontPage]);

  const reciter = reciters.find((item) => String(item.id) === String(reciterId));
  const renderMushafPage = (words: Word[], pageNumber: number, live: boolean) => {
    const lines = new Map<number, Word[]>();
    words.forEach((word) => { const number = word.line_number ?? 0; const items = lines.get(number) ?? []; items.push(word); lines.set(number, items); });
    return (
      <div dir="rtl" className="mx-auto max-w-3xl space-y-2 pb-4 pt-2 text-center text-[#2C2013] dark:text-[#EFE3C6]" style={{ containerType: "inline-size", fontFamily: `${qcfFamily(pageNumber)}, Amiri, serif` }}>
        {[...lines.entries()].sort(([a], [b]) => a - b).map(([lineNumber, lineWords]) => {
          const firstWord = lineWords[0];
          const firstIndex = firstWord ? words.indexOf(firstWord) : -1;
          const [startSurah, startAyah] = (firstWord?.verse_key ?? "").split(":").map(Number);
          const opensSurah = Boolean(firstWord) && startAyah === 1 && (firstIndex === 0 || words[firstIndex - 1]?.verse_key !== firstWord.verse_key);
          const bannerSurah = opensSurah ? surahs[startSurah - 1] : undefined;
          return (
            <Fragment key={lineNumber}>
              {bannerSurah ? <SurahBanner surah={bannerSurah} /> : null}
              <div className="min-h-10 text-[min(calc(6.13cqw*var(--fit,1)),calc(1.9rem*var(--fit,1)))] leading-[2.15]" dir="rtl">
                {lineWords.map((word, index) => {
                  const verseKey = word.verse_key ?? "";
                  const wordIndex = words.indexOf(word);
                  const startsNewVerse = wordIndex === 0 || words[wordIndex - 1]?.verse_key !== verseKey;
                  const active = live && verseKey === `${surah}:${ayah}`;
                  return (
                    <span key={`${verseKey || "w"}-${lineNumber}-${index}`} id={live && startsNewVerse && verseKey ? `listen-verse-${verseKey.replace(":", "-")}` : undefined} className={`relative me-[0.05em] last:me-0 ${active ? "rounded-md bg-[#C9A961]/35 dark:bg-[#E8C877]/20" : ""}`}>
                      <span className="font-qcf" style={{ fontFamily: `${qcfFamily(pageNumber)}, serif` }}>{word.code_v2 ?? word.text_uthmani}</span>
                    </span>
                  );
                })}
              </div>
            </Fragment>
          );
        })}
      </div>
    );
  };

  const current = surahs[surah - 1];
  const flipStyle: CSSProperties = turnStyle === "flip" ? { transformOrigin: "right center", backfaceVisibility: "hidden" } : {};
  const incomingTurnStyle: CSSProperties = { animation: turnAnimation(turnStyle, turnDir, "in"), willChange: "transform, opacity", ...flipStyle };
  const outgoingTurnStyle: CSSProperties = { animation: outgoing ? turnAnimation(turnStyle, outgoing.dir, "out") : undefined, willChange: "transform, opacity", ...flipStyle };

  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-28">
      <header>
        <h1 className="text-2xl font-bold text-primary-900 dark:text-ink-night lg:text-3xl">الاستماع للقرآن</h1>
        <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">اختر السورة والقارئ، وتابع الآية أثناء التلاوة.</p>
      </header>

      <div role="tablist" aria-label="نوع الاستماع" className="grid grid-cols-2 gap-1.5 rounded-2xl border border-outline bg-surface p-1.5 dark:border-outline-night dark:bg-surface-night">
        {([{ id: "quran", label: "الاستماع للقرآن" }, { id: "radio", label: "الاستماع للراديو" }] as const).map((item) => (
          <button key={item.id} type="button" role="tab" aria-selected={mode === item.id} onClick={() => setMode(item.id)} className={`min-h-11 rounded-xl text-sm font-bold transition-colors ${mode === item.id ? "bg-primary-900 text-white" : "text-ink-muted hover:bg-surface-canvas dark:text-ink-night-muted dark:hover:bg-surface-night-high"}`}>{item.label}</button>
        ))}
      </div>

      {mode === "quran" ? (
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-semibold text-primary-900 dark:text-ink-night">
          السورة
          <select value={surah} onChange={(event) => chooseSurah(Number(event.target.value))} className="mt-2 min-h-12 w-full rounded-xl border border-outline bg-surface px-3 text-sm dark:border-outline-night dark:bg-surface-night">
            {surahs.map((item) => <option key={item.number} value={item.number}>{digits(item.number)}. {item.name_arabic}</option>)}
          </select>
        </label>
        <label className="block text-sm font-semibold text-primary-900 dark:text-ink-night">
          القارئ
          <select value={reciterId} onChange={(event) => chooseReciter(event.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-outline bg-surface px-3 text-sm dark:border-outline-night dark:bg-surface-night">
            {reciters.map((item) => <option key={item.id} value={item.id}>{item.name_arabic}</option>)}
          </select>
        </label>
      </div>
      ) : null}

      {mode === "quran" ? (
      <section aria-label="نص السورة" className="rounded-2xl border border-[#D8BC84] bg-[#FBF2DC] p-2.5 shadow-[inset_0_0_0_6px_#FBF2DC,inset_0_0_0_7px_#C9A961,inset_0_0_0_12px_#FBF2DC,inset_0_0_0_13px_#E3CD9A] sm:p-4 dark:border-[#27454E] dark:bg-[#0E1C22] dark:shadow-[inset_0_0_0_6px_#0E1C22,inset_0_0_0_7px_#C9A961,inset_0_0_0_12px_#0E1C22,inset_0_0_0_13px_#3A5B64]">
        <div className="mx-2 mb-3 flex items-center justify-between border-b border-[#C9A961]/60 pb-3 text-xs font-semibold text-[#6E5B3E] sm:mx-4 dark:border-[#3A5B64] dark:text-[#B9C7C9]">
          <span>{current?.name_arabic ?? "المصحف الشريف"}</span>
          <span>الصفحة {digits(page)} من {digits(604)}</span>
        </div>
        {error ? <p role="alert" className="mx-2 mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{error}</p> : null}
        {pageError ? <div role="alert" className="mx-2 my-6 text-center text-sm text-[#6E5B3E] dark:text-[#B9C7C9]"><p>{pageError}</p><button type="button" onClick={() => void openPage(page)} className="mt-3 min-h-11 rounded-xl bg-primary-900 px-4 text-sm font-bold text-white">إعادة المحاولة</button></div> : null}
        {pageLoading || (pageWords.length > 0 && fontPage !== page) ? (
          <div aria-hidden="true" className="space-y-3 px-2 py-8 sm:px-4">
            {[92, 84, 88, 76, 90, 68].map((width, index) => <div key={index} className="mx-auto h-7 rounded-lg bg-[#C9A961]/15 dark:bg-[#E8C877]/10" style={{ width: `${width}%` }} />)}
          </div>
        ) : null}
        {!pageLoading && pageWords.length > 0 && fontPage === page ? (
          <div className="relative px-1 sm:px-3" style={{ perspective: "1400px" }}>
            {outgoing ? (
              <div key={`out-${outgoing.id}`} aria-hidden="true" className="pointer-events-none absolute inset-x-1 top-0 select-none sm:inset-x-3" style={{ "--fit": outgoing.fit, ...outgoingTurnStyle } as CSSProperties} onAnimationEnd={() => setOutgoing((current) => (current && current.id === outgoing.id ? null : current))}>
                {renderMushafPage(outgoing.words, outgoing.page, false)}
              </div>
            ) : null}
            <div key={page} ref={pageBlockRef} className="relative" style={incomingTurnStyle}>
              {renderMushafPage(pageWords, page, true)}
            </div>
            {turnStyle === "curl" && outgoing ? (
              <div key={`curl-${outgoing.id}`} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
                <div className="h-full w-full" style={{ background: "linear-gradient(90deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.07) 30%, rgba(0,0,0,0.30) 50%, rgba(0,0,0,0.07) 70%, rgba(0,0,0,0) 100%)", animation: `turn-curl-${outgoing.dir === "next" ? "next" : "prev"} ${TURN_EASING} forwards`, willChange: "transform" }} />
              </div>
            ) : null}
          </div>
        ) : null}
      </section>
      ) : (
      <section aria-label="إذاعات القرآن" className="rounded-2xl border border-outline bg-surface p-4 shadow-calm dark:border-outline-night dark:bg-surface-night sm:p-6">
        <h2 className="mb-3 text-center text-lg font-bold text-primary-900 dark:text-ink-night">إذاعات القرآن</h2>
        {radiosError ? <p role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{radiosError}</p> : null}
        {radios.length === 0 && !radiosError ? <p className="text-center text-sm text-ink-muted dark:text-ink-night-muted">جارٍ تحميل الإذاعات…</p> : null}
        <div className="grid gap-2 sm:grid-cols-2">
          {radios.map((item) => (
            <button key={item.id} type="button" onClick={() => void playRadio(item)} aria-pressed={radio?.id === item.id} className={`flex min-h-12 items-center justify-between gap-2 rounded-xl border px-3 text-start text-sm transition-colors ${radio?.id === item.id ? "border-gold bg-gold-light dark:bg-surface-night-high" : "border-outline bg-surface-canvas hover:border-primary-300 dark:border-outline-night dark:bg-surface-night-canvas"}`}>
              <span className="truncate font-semibold text-primary-900 dark:text-ink-night">{item.name}</span>
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-100 text-primary-700 dark:bg-surface-night-high dark:text-primary-300"><Icon name="play" className="size-4" /></span>
            </button>
          ))}
        </div>
      </section>
      )}

      <audio ref={audioRef} className="hidden" onEnded={() => { if (mode === "quran") next(); }} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => { setPlaying(false); setError(mode === "radio" ? "تعذر تشغيل هذه الإذاعة. جرّب إذاعة أخرى." : "تعذر تشغيل ملف التلاوة. جرّب قارئاً آخر."); }} />

      <div className="fixed inset-x-3 bottom-[5.5rem] z-40 mx-auto flex max-w-lg items-center justify-between gap-2 rounded-2xl border border-outline bg-surface p-2 shadow-xl dark:border-outline-night dark:bg-surface-night lg:bottom-5 lg:right-[calc(17rem+0.75rem)]">
        <div className="min-w-0 px-3">
          <p className="truncate text-sm font-semibold">{mode === "radio" ? radio?.name ?? "" : current ? `${current.name_arabic} · ${digits(ayah)}/${digits(total)}` : ""}</p>
          <p className="truncate text-xs text-ink-muted dark:text-ink-night-muted">{mode === "radio" ? "بث مباشر" : reciter?.name_arabic ?? ""}</p>
        </div>
        <div className="flex shrink-0 gap-1">
          {mode === "quran" ? <button type="button" aria-label="الآية السابقة" onClick={previous} className="grid size-11 place-items-center rounded-full hover:bg-surface-canvas dark:hover:bg-surface-night-high"><Icon name="chevron" className="size-4" /></button> : null}
          <button type="button" aria-label={playing ? "إيقاف مؤقت" : "تشغيل"} onClick={toggle} className="grid size-11 place-items-center rounded-full bg-primary-900 text-white">{loading ? "…" : playing ? "Ⅱ" : "▶"}</button>
          {mode === "quran" ? <button type="button" aria-label="الآية التالية" onClick={next} className="grid size-11 place-items-center rounded-full hover:bg-surface-canvas dark:hover:bg-surface-night-high"><Icon name="chevron" className="size-4 rotate-180" /></button> : null}
        </div>
      </div>
    </div>
  );
}
