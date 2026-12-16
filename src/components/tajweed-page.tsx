import { BackToSurahIndex } from "@/components/back-to-surah-index";
import { surahNames } from "@/lib/surah-names";
import { TajweedExample } from "@/components/tajweed-example";
import { tajweedRules } from "@/lib/tajweed";

const groups = Array.from(new Set(tajweedRules.map((rule) => rule.group)));

export function TajweedPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 lg:space-y-8">
      <div className="flex flex-col items-start gap-3 pb-5 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
        <header>
          <h1 className="font-messiri text-[26px] font-semibold leading-[1.34] text-primary-900 dark:text-ink-night">أحكام التلاوة</h1>
          <p className="mt-1 text-sm leading-7 text-ink-muted dark:text-ink-night-muted">ملخص مبسط لأهم أحكام التجويد في رواية حفص عن عاصم، مع أمثلة من المصحف. يؤخذ التجويد بالتلقي والمشافهة، وهذه الصفحة للتذكير.</p>
        </header>
        <BackToSurahIndex />
      </div>

      {groups.map((group) => (
        <section key={group} aria-labelledby={`group-${group}`} className="space-y-3">
          <h2 id={`group-${group}`} className="font-messiri text-[17px] font-semibold text-primary-900 dark:text-ink-night">{group}</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {tajweedRules.filter((rule) => rule.group === group).map((rule, index, groupRules) => {
              const [surah, ayah] = rule.verse.split(":").map(Number);
              return (
                <article key={rule.id} className={`rounded-[22px] border border-outline bg-surface p-5 shadow-calm dark:border-outline-night dark:bg-surface-night sm:p-6${groupRules.length === 1 ? " md:col-span-2" : ""}`}>
                  <h3 className="font-messiri text-[15px] font-semibold text-primary-900 dark:text-ink-night">{rule.title}</h3>
                  {rule.letters ? <p className="mt-1 inline-flex items-center rounded-full border border-gold/30 bg-gold-light px-2.5 py-0.5 text-[11px] font-semibold text-gold dark:border-[#E8B04A]/30 dark:bg-surface-night-high dark:text-[#E8B04A]">الحروف: {rule.letters}</p> : null}
                  <p className="mt-2 font-quran text-[15px] leading-[2.1] text-primary-900 dark:text-ink-night">{rule.quote}</p>
                  <p className="mt-1 text-xs leading-5 text-ink-muted dark:text-ink-night-muted">{rule.source}</p>
                  <div className="mt-3 rounded-[16px] border border-outline bg-surface-canvas p-4 text-center dark:border-outline-night dark:bg-surface-night-canvas">
                    <p lang="ar" className="font-quran text-2xl leading-[2] text-primary-900 dark:text-ink-night">
                      <TajweedExample text={rule.example} ranges={rule.ranges} causes={rule.causes} />
                    </p>
                    <span className="text-xs font-semibold text-primary-700 dark:text-primary-300">
                      سورة {surahNames[surah] ?? surah} · آية {ayah.toLocaleString("ar-EG", { useGrouping: false })}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-6 text-primary-700 dark:text-primary-300">{rule.note}</p>
                </article>
              );
            })}
          </div>
        </section>
      ))}
      <p className="pb-4 text-xs text-ink-muted dark:text-ink-night-muted">نص الأمثلة: Tanzil، رواية حفص عن عاصم.</p>
    </div>
  );
}
