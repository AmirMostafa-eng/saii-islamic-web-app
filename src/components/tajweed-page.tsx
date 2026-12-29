"use client";

import { BackToSurahIndex } from "@/components/back-to-surah-index";
import { surahNames } from "@/lib/surah-names";
import { TajweedExample } from "@/components/tajweed-example";
import { useLanguage } from "@/components/language-provider";
import { tajweedRules } from "@/lib/tajweed";
import { formatMessage, intlLocale } from "@/lib/i18n";

const groups = Array.from(new Set(tajweedRules.map((rule) => rule.group)));

export function TajweedPage() {
  const { locale, t } = useLanguage();
  const copy = t.pages.misc.tajweed;
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BackToSurahIndex />
      </div>
      <header>
        <h1 className="text-2xl font-bold text-primary-900 dark:text-ink-night lg:text-3xl">{copy.title}</h1>
        <p className="mt-1 text-sm leading-7 text-ink-muted dark:text-ink-night-muted">{copy.subtitle}</p>
      </header>

      {groups.map((group) => (
        <section key={group} aria-labelledby={`group-${group}`} className="space-y-3">
          <h2 id={`group-${group}`} lang="ar" className="font-bold text-primary-900 dark:text-ink-night">{group}</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {tajweedRules.filter((rule) => rule.group === group).map((rule, index, groupRules) => {
              const [surah, ayah] = rule.verse.split(":").map(Number);
              return (
                <article key={rule.id} className={`rounded-2xl border border-outline bg-surface p-4 shadow-calm dark:border-outline-night dark:bg-surface-night${groupRules.length === 1 ? " md:col-span-2" : ""}`}>
                  <h3 lang="ar" className="font-bold text-primary-900 dark:text-ink-night">{rule.title}</h3>
                  {rule.letters ? <p className="mt-1 text-xs font-semibold text-gold dark:text-[#E8B04A]">{formatMessage(copy.letters, { letters: rule.letters })}</p> : null}
                  <p lang="ar" dir="rtl" className="mt-2 font-quran text-[15px] leading-[2.1] text-primary-900 dark:text-ink-night">{rule.quote}</p>
                  <p lang="ar" className="mt-1 text-xs leading-5 text-ink-muted dark:text-ink-night-muted">{rule.source}</p>
                  <div className="mt-3 rounded-xl bg-surface-canvas p-3 text-center dark:bg-surface-night-canvas">
                    <p lang="ar" dir="rtl" className="font-quran text-2xl leading-[2] text-primary-900 dark:text-ink-night">
                      <TajweedExample text={rule.example} ranges={rule.ranges} causes={rule.causes} />
                    </p>
                    <span className="text-xs font-semibold text-primary-700 dark:text-primary-300">
                      {formatMessage(copy.exampleRef, { surah: surahNames[surah] ?? surah, ayah: ayah.toLocaleString(intlLocale(locale), { useGrouping: false }) })}
                    </span>
                  </div>
                  <p lang="ar" className="mt-2 text-xs leading-6 text-primary-700 dark:text-primary-300">{rule.note}</p>
                </article>
              );
            })}
          </div>
        </section>
      ))}
      <p className="pb-4 text-xs text-ink-muted dark:text-ink-night-muted">{copy.footer}</p>
    </div>
  );
}
