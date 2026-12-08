"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import { divineNames, namesWithoutMeaning } from "@/data/divine-names";

function normalizeArabic(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .toLocaleLowerCase("ar");
}

const numbered = divineNames.map((entry, index) => ({ ...entry, index }));

export function DivineNamesPage() {
  const [query, setQuery] = useState("");
  const [openNames, setOpenNames] = useState<Set<number>>(() => new Set());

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
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-2 block text-sm font-semibold text-gold">تسعةٌ وتسعون اسماً</p>
          <h1 className="text-2xl font-bold text-primary-900 dark:text-ink-night sm:text-3xl">أسماء الله الحسنى</h1>
          <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">التعداد المشهور كما ورد عند الترمذي، ومع كل اسم معناه من كتب العلماء.</p>
        </div>
        <Link href="/" className="inline-flex min-h-11 items-center gap-2 self-start rounded-full border border-outline px-4 text-sm font-semibold text-primary-900 hover:bg-surface dark:border-outline-night dark:text-primary-300 dark:hover:bg-surface-night">العودة للرئيسية <Icon name="arrow" className="size-4 rotate-180" /></Link>
      </header>

      <section aria-label="آية الدعاء بالأسماء الحسنى" className="rounded-[24px] bg-primary-900 px-5 py-8 text-center text-white shadow-calm sm:px-8 sm:py-10">
        <span aria-hidden="true" className="mx-auto mb-5 block h-px w-16 bg-[#E8B04A]" />
        <p lang="ar" className="font-quran text-[23px] leading-[2.1] sm:text-[40px] sm:leading-[1.9]">وَلِلَّهِ الْأَسْمَاءُ الْحُسْنَىٰ فَادْعُوهُ بِهَا</p>
        <p className="mt-4 text-xs font-semibold text-primary-100">سورة الأعراف، الآية ١٨٠</p>
      </section>

      <section aria-labelledby="divine-names-title" className="rounded-[24px] border border-outline bg-surface p-5 shadow-calm dark:border-outline-night dark:bg-surface-night sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="divine-names-title" className="font-bold text-primary-900 dark:text-ink-night">الأسماء ومعانيها</h2>
            <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">
              {results.length === divineNames.length
                ? `${divineNames.length.toLocaleString("ar-EG")} اسماً`
                : `يظهر ${results.length.toLocaleString("ar-EG")} من ${divineNames.length.toLocaleString("ar-EG")}`}
            </p>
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
                className="min-h-12 w-full rounded-xl border border-outline bg-surface-canvas ps-11 pe-4 text-sm outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 dark:border-outline-night dark:bg-surface-night-canvas"
              />
            </span>
          </label>
        </div>

        <p className="mt-4 flex items-start gap-2 rounded-xl border border-gold/30 bg-gold-light px-4 py-3 text-sm font-semibold leading-6 text-primary-900 dark:border-[#E8B04A]/30 dark:bg-surface-night-high dark:text-ink-night">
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
                  className={`flex w-full flex-col items-start gap-1 rounded-2xl border px-3 py-3 text-right transition ${isOpen ? "border-primary-300 bg-gold-light dark:border-primary-700 dark:bg-surface-night-high" : "border-outline bg-surface-canvas hover:border-primary-300 hover:bg-gold-light dark:border-outline-night dark:bg-surface-night-canvas dark:hover:border-primary-700 dark:hover:bg-surface-night-high"}`}
                >
                  <span className="flex w-full items-center justify-between gap-2">
                    <span className="font-quran text-[20px] leading-[1.5] sm:text-[22px] text-primary-900 dark:text-ink-night">{name}</span>
                    <span className="rounded-full bg-primary-100 px-2 py-0.5 text-[10px] font-bold tabular-nums text-primary-900 dark:bg-surface-night-high dark:text-primary-300">{(index + 1).toLocaleString("ar-EG")}</span>
                  </span>
                  <div id={`name-meaning-${index}`} className={isOpen ? "flex flex-col items-start gap-0.5" : "hidden"}>
                    {meaning && <span className="text-[10.5px] leading-4 text-ink-muted dark:text-ink-night-muted">{meaning}</span>}
                    {source && <span className="text-[9px] leading-3 text-primary-700 dark:text-primary-300">{source}</span>}
                  </div>
                </button>
              </li>
            );
          })}
          {results.length === 0 && <li className="col-span-full rounded-2xl bg-surface-canvas p-5 text-center text-sm text-ink-muted dark:bg-surface-night-canvas dark:text-ink-night-muted">لا يوجد اسم مطابق للبحث.</li>}
        </ul>
      </section>

      <section aria-labelledby="divine-names-source-title" className="rounded-[24px] border border-outline bg-surface-canvas p-5 dark:border-outline-night dark:bg-surface-night-canvas sm:p-6">
        <h2 id="divine-names-source-title" className="text-sm font-bold text-primary-900 dark:text-ink-night">المصادر</h2>
        <p className="mt-2 text-xs leading-6 text-ink-muted dark:text-ink-night-muted">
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
      </section>
    </div>
  );
}
