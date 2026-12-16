"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import { ensurePageFont, qcfFamily } from "@/components/quran-experience";
import { divineNames, namesWithoutMeaning } from "@/data/divine-names";

function normalizeArabic(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .toLocaleLowerCase("ar");
}

// The app's field style, the same one the prayer-times page uses for its inputs.
function fieldClass() {
  return "min-h-12 w-full rounded-[14px] border border-outline bg-surface-canvas px-4 text-sm text-ink outline-none transition hover:border-gold/60 focus:border-gold focus:ring-2 focus:ring-gold/25 dark:border-outline-night dark:bg-surface-night-canvas dark:text-ink-night dark:hover:border-gold/50";
}

const numbered = divineNames.map((entry, index) => ({ ...entry, index }));

// The hero ayah is drawn the way the Quran reader draws ayah text: with the per-page QCF font and that
// page's own glyph codes, not Unicode text. Page 174 of the QCF v2 edition carries 7:180, and the codes and
// the font have to come from the same page, so both are fixed together here. Amiri, the plain text below,
// is what shows until the glyphs and the face are ready, and what stays if the fetch fails.
const AYAH_PAGE = 174;
const AYAH_VERSE = "7:180";
const AYAH_WORDS = 5;
const AYAH_TEXT = "وَلِلَّهِ الْأَسْمَاءُ الْحُسْنَىٰ فَادْعُوهُ بِهَا ۖ";

type AyahPayload = {
  verses?: { verse_key?: string; words?: { char_type_name?: string; code_v2?: string }[] }[];
};

export function DivineNamesPage() {
  const [query, setQuery] = useState("");
  const [openNames, setOpenNames] = useState<Set<number>>(() => new Set());
  const [ayahGlyphs, setAyahGlyphs] = useState<string[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/quran/page/${AYAH_PAGE}`)
      .then((response) => (response.ok ? (response.json() as Promise<AyahPayload>) : null))
      .then(async (payload) => {
        const verse = payload?.verses?.find((item) => item.verse_key === AYAH_VERSE);
        const codes = (verse?.words ?? [])
          .filter((word) => word.char_type_name !== "end")
          .slice(0, AYAH_WORDS)
          .map((word) => word.code_v2)
          .filter((code): code is string => Boolean(code));
        if (codes.length !== AYAH_WORDS) return;
        await ensurePageFont(AYAH_PAGE);
        if (!cancelled) setAyahGlyphs(codes);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const results = useMemo(() => {
    const search = normalizeArabic(query.trim());
    if (!search) return numbered;
    return numbered.filter((entry) => normalizeArabic(entry.name).includes(search) || normalizeArabic(entry.meaning ?? "").includes(search));
  }, [query]);

  function toggleName(index: number) {
    setOpenNames((current) => {
      const next = new Set(current);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  }

  return (
    <div className="space-y-6 lg:space-y-8">
      <div className="flex flex-col items-start gap-3 pb-5 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
        <div>
          <h1 className="font-messiri text-[26px] font-semibold leading-[1.34] text-primary-900 dark:text-ink-night">أسماء الله الحسنى</h1>
          <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">التعداد المشهور كما ورد عند الترمذي، ومع كل اسم معناه من كتب العلماء.</p>
        </div>
        <Link href="/" className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-outline bg-surface px-4 text-sm font-semibold text-primary-900 transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night dark:text-primary-300">العودة للرئيسية <Icon name="arrow" className="size-4 rotate-180" /></Link>
      </div>

      <section aria-label="آية الدعاء بالأسماء الحسنى" className="home-hero text-white">
        {/* The same arch frame as the home hero, but with the names page's own photo: the Alhambra stucco arabesque. */}
        <div className="home-hero-photo" aria-hidden="true" style={{ backgroundImage: 'url("/images/names-hero-arabesque.webp")' }} />
        <div className="home-hero-scrim" aria-hidden="true" />
        <div className="home-hero-arch" aria-hidden="true" />
        <div className="relative flex flex-col items-center px-[26px] pb-6 pt-[34px] text-center sm:px-10 sm:pb-8 sm:pt-12 lg:px-14 lg:pb-9 lg:pt-14">
          <p lang="ar" className="font-quran text-[23px] leading-[2.1] sm:text-[40px] sm:leading-[1.9]">
            {ayahGlyphs ? (
              <>
                <span className="sr-only">{AYAH_TEXT}</span>
                <span aria-hidden="true">
                  {ayahGlyphs.map((code, index) => (
                    <span key={index} style={{ fontFamily: qcfFamily(AYAH_PAGE) }} className={index === ayahGlyphs.length - 1 ? undefined : "me-[0.06em]"}>
                      {code}
                    </span>
                  ))}
                </span>
              </>
            ) : (
              AYAH_TEXT
            )}
          </p>
          <p className="mt-4 text-xs font-semibold text-[#BCD3D8]">سورة الأعراف، الآية ١٨٠</p>
        </div>
      </section>

      <section aria-labelledby="divine-names-title" className="rounded-[22px] border border-outline bg-surface p-5 shadow-calm dark:border-outline-night dark:bg-surface-night sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-gold-light text-gold dark:bg-surface-night-high dark:text-primary-300"><Icon name="sparkles" className="size-5" /></span>
            <div>
              <h2 id="divine-names-title" className="font-messiri text-[17px] font-semibold text-primary-900 dark:text-ink-night">الأسماء ومعانيها</h2>
              <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">
                {results.length === divineNames.length
                  ? `${divineNames.length.toLocaleString("ar-EG")} اسماً`
                  : `يظهر ${results.length.toLocaleString("ar-EG")} من ${divineNames.length.toLocaleString("ar-EG")}`}
              </p>
            </div>
          </div>
          <label className="w-full sm:max-w-sm">
            <span className="sr-only">ابحث في الأسماء ومعانيها</span>
            <span className="relative block">
              <Icon name="search" className="absolute right-4 top-1/2 size-5 -translate-y-1/2 text-ink-muted dark:text-ink-night-muted" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                type="search"
                placeholder="ابحث عن اسم أو معنى"
                className={`${fieldClass()} ps-11 pe-4`}
              />
            </span>
          </label>
        </div>

        <p className="mt-4 flex items-start gap-2 rounded-[16px] border border-gold/30 bg-gold-light px-4 py-3 text-sm font-semibold leading-6 text-primary-900 dark:border-[#E8B04A]/30 dark:bg-surface-night-high dark:text-ink-night">
          <Icon name="sparkles" className="mt-1 size-4 shrink-0 text-gold dark:text-[#E8B04A]" />
          <span>اضغط على أي اسم ليظهر معناه ومصدره، واضغط عليه مرة أخرى لإخفائه.</span>
        </p>

        <ul className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
          {results.map(({ name, meaning, source, index }) => {
            const isOpen = openNames.has(index);
            return (
              <li key={index}>
                <button
                  type="button"
                  onClick={() => toggleName(index)}
                  aria-expanded={isOpen}
                  aria-controls={`name-meaning-${index}`}
                  aria-label={name}
                  className={`flex w-full flex-col items-start gap-1 rounded-[16px] px-3 py-3 text-right transition ${isOpen ? "border-2 border-gold bg-gold-light shadow-calm dark:border-gold dark:bg-surface-night-high" : "border border-outline bg-surface-canvas hover:border-gold/60 hover:bg-gold-light/50 dark:border-outline-night dark:bg-surface-night-canvas dark:hover:border-gold/50 dark:hover:bg-surface-night-high"}`}
                >
                  <span className="flex w-full items-center justify-between gap-2">
                    <span className="font-quran text-[20px] leading-[1.5] text-primary-900 sm:text-[22px] dark:text-ink-night">{name}</span>
                    <span className="font-messiri rounded-full bg-primary-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-primary-700 dark:bg-surface-night-high dark:text-primary-300">{(index + 1).toLocaleString("ar-EG")}</span>
                  </span>
                  <div id={`name-meaning-${index}`} className={isOpen ? "flex flex-col items-start gap-1" : "hidden"}>
                    {meaning && <span className="text-[11.5px] leading-5 text-ink-muted dark:text-ink-night-muted">{meaning}</span>}
                    {source && <span className="font-messiri text-[10.5px] leading-4 text-primary-700 dark:text-primary-300">{source}</span>}
                  </div>
                </button>
              </li>
            );
          })}
          {results.length === 0 && <li className="col-span-full rounded-[16px] border border-outline bg-surface-canvas p-5 text-center text-sm text-ink-muted dark:border-outline-night dark:bg-surface-night-canvas dark:text-ink-night-muted">لا يوجد اسم مطابق للبحث.</li>}
        </ul>
      </section>

      <section aria-labelledby="divine-names-source-title" className="rounded-[22px] border border-outline bg-surface p-5 shadow-calm dark:border-outline-night dark:bg-surface-night sm:p-6">
        <div className="mb-4 flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-gold-light text-gold dark:bg-surface-night-high dark:text-primary-300"><Icon name="book" className="size-5" /></span>
          <div>
            <h2 id="divine-names-source-title" className="font-messiri text-[17px] font-semibold text-primary-900 dark:text-ink-night">المصادر</h2>
            <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">من كتب العلماء، بنصّها وموضعها.</p>
          </div>
        </div>
        <div className="rounded-[16px] border border-outline bg-surface-canvas p-4 dark:border-outline-night dark:bg-surface-night-canvas">
          <p className="text-xs leading-6 text-ink-muted dark:text-ink-night-muted">
            التعداد كما ورد في حديث أبي هريرة رضي الله عنه: «إِنَّ لِلَّهِ تَعَالَى تِسْعَةً وَتِسْعِينَ اسْمًا، مِائَةً غَيْرَ وَاحِدَةٍ، مَنْ أَحْصَاهَا دَخَلَ الْجَنَّةَ»، ثم ذكر الأسماء. رواه الترمذي في كتاب الدعوات، حديث ٣٥٠٧.
          </p>
          <p className="mt-3 text-xs leading-6 text-ink-muted dark:text-ink-night-muted">
            المعاني منقولة بنصّها من أربعة كتب: «الأسماء والصفات» لأبي بكر البيهقي (ت ٤٥٨هـ)، و«شأن الدعاء» لأبي سليمان الخطابي (ت ٣٨٨هـ)، و«المقصد الأسنى» لأبي حامد الغزالي (ت ٥٠٥هـ)، و«تفسير أسماء الله الحسنى» لأبي إسحاق الزجاج (ت ٣١١هـ)، وكُتب في بطاقة كل اسم موضعه من الكتاب الذي نُقل عنه: الجزء والصفحة. ولم يُكتب في هذه الصفحة معنى من عندنا.
          </p>
          {namesWithoutMeaning.length > 0 ? (
            <p className="mt-3 text-xs leading-6 text-ink-muted dark:text-ink-night-muted">
              الأسماء التي لم نقف لها على نصّ في هذه الكتب تركت بلا سطر معنى، وهي {namesWithoutMeaning.length.toLocaleString("ar-EG")} أسماء: {namesWithoutMeaning.join("، ")}.
            </p>
          ) : (
            <p className="mt-3 text-xs leading-6 text-ink-muted dark:text-ink-night-muted">
              ولكل اسم من الأسماء التسعة والتسعين نصّ منقول من أحد هذه الكتب، ولم يُترك اسم بلا معنى.
            </p>
          )}
          <p className="mt-3 text-xs leading-6 text-ink-muted dark:text-ink-night-muted">
            تنبيه: العدد «تسعة وتسعون» ثابت في الصحيحين، أما تعداد الأسماء فانفرد به هذا الحديث، وقد حكم الترمذي عليه بالغرابة وضعّفه المحققون، وأسماء الله لا تنحصر في هذا العدد. الصفحة تعرض التعداد المشهور كما هو، لا على أنه حصر.
          </p>
        </div>
      </section>
    </div>
  );
}
