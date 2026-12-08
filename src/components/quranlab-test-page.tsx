"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { surahNames } from "@/lib/surah-names";
import { QuranLabPanel } from "@/components/quranlab-test/quranlab-panel";
import { TilawaPanel } from "@/components/quranlab-test/tilawa-panel";
import { fetchPassage, flattenPassage, type PassageAyah } from "@/components/quranlab-test/shared";

type Engine = "tilawa" | "quranlab";

export function QuranLabTestPage() {
  const [engine, setEngine] = useState<Engine>("tilawa");
  const [surah, setSurah] = useState(1);
  const [ayahFrom, setAyahFrom] = useState(1);
  const [ayahTo, setAyahTo] = useState(7);
  const [passage, setPassage] = useState<PassageAyah[] | null>(null);
  const [passageError, setPassageError] = useState<string | null>(null);
  const [position, setPosition] = useState<number | null>(null);

  const engineRef = useRef<Engine>(engine);
  useEffect(() => {
    engineRef.current = engine;
  }, [engine]);

  useEffect(() => {
    if (ayahTo < ayahFrom) return;
    let cancelled = false;
    fetchPassage(surah, ayahFrom, Math.min(ayahTo, ayahFrom + 9))
      .then((ayahs) => {
        if (cancelled) return;
        setPassage(ayahs);
        setPassageError(null);
        setPosition(null);
      })
      .catch(() => {
        if (cancelled) return;
        setPassage(null);
        setPassageError("مش عارف أجيب نص الآيات دلوقتي. اتأكد من النت وجرّب تاني.");
      });
    return () => {
      cancelled = true;
    };
  }, [surah, ayahFrom, ayahTo]);

  const reportPosition = useCallback((from: Engine, index: number | null) => {
    if (engineRef.current === from) setPosition(index);
  }, []);

  const reportTilawa = useCallback((index: number | null) => reportPosition("tilawa", index), [reportPosition]);
  const reportQuranLab = useCallback((index: number | null) => reportPosition("quranlab", index), [reportPosition]);

  const words = useMemo(() => (passage ? flattenPassage(passage) : []), [passage]);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-28 pt-6">
      <header className="rounded-xl border border-outline bg-surface-paper p-4 dark:border-outline-night dark:bg-surface-night-paper">
        <h1 className="text-xl font-bold text-primary-900 dark:text-ink-night">تجربة محرّكات التلاوة</h1>
        <p className="mt-2 text-sm leading-6 text-ink dark:text-ink-night">
          صفحة تجربة مؤقتة على فرع تجربة مش هيتدمج في main، ومش ميزة الحفظ. بتقارن محرّكين بيسمعوا على الجهاز: Tilawa v2 وQuran Lab.
          مفيش صوت بيتبعت من عندنا، ومفيش حاجة بتتسجل. أي حكم تلقائي على التلاوة ممكن يغلط ومش بديل عن شيخ.
        </p>
      </header>

      <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-surface-high p-1 dark:bg-surface-night-high" role="tablist" aria-label="المحرّك">
        <button
          type="button"
          role="tab"
          aria-selected={engine === "tilawa"}
          onClick={() => {
            setEngine("tilawa");
            setPosition(null);
          }}
          className={`min-h-12 rounded-lg text-sm font-bold transition-colors ${engine === "tilawa" ? "bg-primary-900 text-white" : "text-ink-muted hover:bg-surface-canvas dark:text-ink-night-muted dark:hover:bg-surface-night-canvas"}`}
        >
          Tilawa v2
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={engine === "quranlab"}
          onClick={() => {
            setEngine("quranlab");
            setPosition(null);
          }}
          className={`min-h-12 rounded-lg text-sm font-bold transition-colors ${engine === "quranlab" ? "bg-primary-900 text-white" : "text-ink-muted hover:bg-surface-canvas dark:text-ink-night-muted dark:hover:bg-surface-night-canvas"}`}
        >
          Quran Lab
        </button>
      </div>

      <section className="mt-4 rounded-xl border border-outline bg-surface p-4 dark:border-outline-night dark:bg-surface-night">
        <h2 className="text-base font-bold text-primary-900 dark:text-ink-night">المقطع (المحرّكين بيقروا نفس المقطع)</h2>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <label className="col-span-2 text-xs font-bold text-ink-muted dark:text-ink-night-muted">
            السورة
            <select
              value={surah}
              onChange={(event) => {
                setSurah(Number(event.target.value));
                setAyahFrom(1);
                setAyahTo(7);
              }}
              className="mt-1 min-h-12 w-full rounded-xl border border-outline bg-surface px-3 text-sm text-ink dark:border-outline-night dark:bg-surface-night dark:text-ink-night"
            >
              {Object.entries(surahNames).map(([number, name]) => (
                <option key={number} value={number}>
                  {number}. {name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-bold text-ink-muted dark:text-ink-night-muted">
            من آية
            <input
              type="number"
              min={1}
              value={ayahFrom}
              onChange={(event) => setAyahFrom(Math.max(1, Number(event.target.value) || 1))}
              className="mt-1 min-h-12 w-full rounded-xl border border-outline bg-surface px-3 text-sm text-ink dark:border-outline-night dark:bg-surface-night dark:text-ink-night"
            />
          </label>
          <label className="text-xs font-bold text-ink-muted dark:text-ink-night-muted">
            لآية
            <input
              type="number"
              min={1}
              value={ayahTo}
              onChange={(event) => setAyahTo(Math.max(1, Number(event.target.value) || 1))}
              className="mt-1 min-h-12 w-full rounded-xl border border-outline bg-surface px-3 text-sm text-ink dark:border-outline-night dark:bg-surface-night dark:text-ink-night"
            />
          </label>
        </div>
        <p className="mt-2 text-xs text-ink-muted dark:text-ink-night-muted">المقطع بيتحمّل بحد أقصى 10 آيات عشان الصفحة تفضل سريعة.</p>
        {passageError ? <p className="mt-2 text-xs text-error">{passageError}</p> : null}

        {passage ? (
          <div className="mt-3 space-y-2 rounded-lg bg-surface-canvas p-3 dark:bg-surface-night-canvas">
            {passage.map((ayah) => {
              const offset = words.filter((item) => item.ayah < ayah.ayah).length;
              return (
                <p key={ayah.ayah} className="font-quran text-2xl leading-[2.4] text-ink dark:text-ink-night">
                  {ayah.words.map((word, index) => {
                    const current = position === offset + index;
                    const passed = position !== null && offset + index < position;
                    return (
                      <span
                        key={`${ayah.ayah}-${index}`}
                        className={
                          current ? "rounded bg-primary-300 px-1 text-primary-900" : passed ? "text-primary-500" : undefined
                        }
                      >
                        {word}{" "}
                      </span>
                    );
                  })}
                  <span className="mx-1 align-middle text-xs text-gold">﴿{ayah.ayah}﴾</span>
                </p>
              );
            })}
          </div>
        ) : null}
        <p className="mt-2 text-xs leading-5 text-ink-muted dark:text-ink-night-muted">
          الكلمة الملوّنة هي اللي المحرّك بيقول إنك عندها. Tilawa بيدي مكانه بنفسه من الصوت، وQuran Lab الصفحة بتحاذي مخرجاته مع وحدات الآية.
        </p>
      </section>

      <div className={engine === "tilawa" ? "mt-4" : "hidden"}>
        <TilawaPanel surah={surah} ayahFrom={ayahFrom} ayahTo={ayahTo} words={words} onPosition={reportTilawa} />
      </div>
      <div className={engine === "quranlab" ? "mt-4" : "hidden"}>
        <QuranLabPanel surah={surah} ayahFrom={ayahFrom} ayahTo={ayahTo} onPosition={reportQuranLab} />
      </div>

      <section className="mt-4 rounded-xl border border-outline bg-surface p-4 text-xs leading-6 text-ink-muted dark:border-outline-night dark:bg-surface-night dark:text-ink-night-muted">
        <p>
          الترخيص: Tilawa كود MIT وأوزانه CC BY 4.0، من غير حساب. Quran Lab تحت ترخيص NPL-1.3: ممنوع نتقاضى على الموديل أو على أي ميزة
          بتستخدمه، وممنوع نستخدم مخرجاته في تدريب موديل تاني، وبيرسل إحصاءات يومية مجهولة مفيش طريقة تقفلها.
        </p>
        <p className="mt-2">الصفحة دي بتتحذف بعد التجربة. مفيش لينك ليها في القائمة.</p>
      </section>
    </div>
  );
}
