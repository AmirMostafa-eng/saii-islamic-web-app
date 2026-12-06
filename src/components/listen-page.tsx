"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { defaultSettings, getSettings, updateSettings } from "@/lib/storage";

type Surah = { number: number; name_arabic: string; name_english: string; verses_count: number };
type Reciter = { id: number; name: string; name_arabic: string; style: string };
type Verse = { chapter: number; verse: number; text: string };
type Radio = { id: number; name: string; url: string };

let quranCache: Verse[] | null = null;

async function loadQuran() {
  if (!quranCache) {
    const response = await fetch("/data/quran-uthmani.json", { cache: "force-cache" });
    if (!response.ok) throw new Error("quran");
    quranCache = ((await response.json()) as { quran: Verse[] }).quran;
  }
  return quranCache;
}

const digits = (value: number) => value.toLocaleString("ar-EG", { useGrouping: false });
const PRELOAD_AHEAD = 3;

export function ListenPage() {
  const [surahs, setSurahs] = useState<Surah[]>([]);
  const [reciters, setReciters] = useState<Reciter[]>([]);
  const [reciterId, setReciterId] = useState(defaultSettings.reciterId);
  const [surah, setSurah] = useState(1);
  const [verses, setVerses] = useState<Verse[]>([]);
  const [ayah, setAyah] = useState(1);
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
    let active = true;
    loadQuran().then((all) => { if (active) setVerses(all.filter((item) => item.chapter === surah)); }).catch(() => setError("تعذر تحميل نص القرآن."));
    return () => { active = false; };
  }, [surah]);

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

  const total = surahs[surah - 1]?.verses_count ?? verses.length;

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
    document.getElementById(`listen-ayah-${ayah}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [ayah, playing]);

  const reciter = reciters.find((item) => String(item.id) === String(reciterId));
  const current = surahs[surah - 1];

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
      <section aria-label="نص السورة" className="rounded-2xl border border-outline bg-surface p-4 shadow-calm dark:border-outline-night dark:bg-surface-night sm:p-6">
        {current ? <h2 className="mb-3 text-center text-lg font-bold text-primary-900 dark:text-ink-night">سورة {current.name_arabic}</h2> : null}
        {error ? <p role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{error}</p> : null}
        <div lang="ar" className="font-quran text-xl leading-[2.4] text-primary-900 dark:text-ink-night sm:text-2xl sm:leading-[2.4] lg:text-[1.75rem] lg:leading-[2.3]">
          {verses.map((item) => (
            <button key={item.verse} id={`listen-ayah-${item.verse}`} type="button" onClick={() => void play(surah, item.verse)} aria-current={item.verse === ayah ? "true" : undefined} className={`me-1 rounded-lg px-1 text-start transition-colors ${item.verse === ayah ? "bg-gold/25" : "hover:bg-gold/10"}`}>
              {item.text} <span className="text-base text-gold">﴿{digits(item.verse)}﴾</span>
            </button>
          ))}
        </div>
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
