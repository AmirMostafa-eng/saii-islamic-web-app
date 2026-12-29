"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { formatMessage, intlLocale, type Locale } from "@/lib/i18n";
import { englishFor } from "@/lib/hadith-english";
import type { SeerahDictionary } from "@/lib/i18n/seerah";
import rawSeerah from "@/data/seerah.json";
import rawShamail from "@/data/seerah-shamail.json";
import rawSahihayn from "@/data/seerah-sahihayn.json";

type SeerahPoint = { volume?: string; page?: number; note?: string } | null;

type SeerahEntry = {
  id: string;
  order: number;
  section: string;
  title: string;
  short_title?: string;
  hijri_year: string | null;
  ce_year: string | null;
  place: string | null;
  text: string;
  starts_at?: SeerahPoint;
  stops_at?: SeerahPoint;
  citation: {
    book_ar: string;
    author_ar?: string;
    editor_ar?: string;
    publisher_ar?: string;
    edition_ar?: string;
    volumes?: number;
    volume?: string;
    page?: number;
    page_end?: number;
  };
  cross_check?: {
    book_ar?: string;
    editor_ar?: string;
    publisher_ar?: string;
    edition_ar?: string;
  };
};

// النصوص كما وردت في الملفين دون تصرف. مدخل الشمائل المفرد في ملف ابن هشام
// مستثنى لأن قسم الشمائل المستقل (ابن كثير) هو المعتمد للموضوع نفسه.
const entries = (rawSeerah as unknown as SeerahEntry[])
  .filter((entry) => entry.section !== "شمائله وصفاته")
  .sort((a, b) => a.order - b.order);

const shamail = (rawShamail as unknown as SeerahEntry[]).slice().sort((a, b) => a.order - b.order);
type HadithCitation = {
  book_ar: string;
  author_ar?: string;
  editor_ar?: string;
  publisher_ar?: string;
  edition_ar?: string;
  volumes?: number;
  volume?: string;
  page?: number;
};

type HadithRecord = {
  entry_id: string;
  collection: string;
  collection_key: string;
  kitab: string;
  bab: string;
  number: string;
  numbering: string;
  text: string;
  note_ar?: string | null;
  citation: HadithCitation;
};

const hadithById = new Map<string, HadithRecord>(
  (rawSahihayn as unknown as HadithRecord[]).map((record) => [record.entry_id, record]),
);

const ARABIC_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

const toArabicDigits = (value: string | number) =>
  String(value).replace(/\d/g, (digit) => ARABIC_DIGITS[Number(digit)]);

type SeerahSection = { name: string; items: SeerahEntry[] };

const sections: SeerahSection[] = [];
for (const entry of [...entries, ...shamail]) {
  const current = sections[sections.length - 1];
  if (current && current.name === entry.section) {
    current.items.push(entry);
  } else {
    sections.push({ name: entry.section, items: [entry] });
  }
}

// 1 milestone, 2 milestones, 3-10 milestones, 11+
function stationCount(count: number, copy: SeerahDictionary, locale: Locale) {
  const number = count.toLocaleString(intlLocale(locale), { useGrouping: false });
  if (count === 1) return copy.stationOne;
  if (count === 2) return copy.stationTwo;
  if (count <= 10) return formatMessage(copy.stationMany, { count: number });
  return formatMessage(copy.stationManyOverTen, { count: number });
}

// السنوات تُعرض بالأرقام العربية، والمقطع الرقمي في اتجاه LTR معزول حتى لا
// ينقلب المدى في السياق العربي (٥٧٠-٥٧٥ بدل ٥٧٥-٥٧٠).
function YearChip({ value, locale }: { value: string; locale: Locale }) {
  const match = value.match(/^([0-9][0-9\-–/]*)([\s\S]*)$/);
  const digits = match ? match[1] : value;
  const arabicRest = match ? match[2] : "";
  const rest = locale === "en" ? arabicRest.replace("هـ", " AH").replace("م", " CE") : arabicRest;
  return (
    <span className="inline-flex items-center rounded-md bg-gold-light px-1.5 py-px font-amiri text-[11px] font-bold text-gold dark:bg-surface-night-high dark:text-[#E8B04A]">
      <bdi dir="ltr" className="inline-block tabular-nums">
        {locale === "en" ? digits : toArabicDigits(digits)}
      </bdi>
      {rest ? <bdi>{rest}</bdi> : null}
    </span>
  );
}

function citationLine(entry: SeerahEntry) {
  const { citation } = entry;
  const parts: string[] = [citation.book_ar];
  if (citation.volume) parts.push(`ج${toArabicDigits(citation.volume)}`);
  if (citation.page) {
    parts.push(
      citation.page_end && citation.page_end !== citation.page
        ? `ص ${toArabicDigits(citation.page)} إلى ${toArabicDigits(citation.page_end)}`
        : `ص ${toArabicDigits(citation.page)}`,
    );
  }
  return parts.join(" · ");
}

function hadithCitationLine(record: HadithRecord) {
  const parts: string[] = [record.citation.book_ar];
  if (record.citation.volume) parts.push(`ج${toArabicDigits(record.citation.volume)}`);
  if (record.citation.page) parts.push(`ص ${toArabicDigits(record.citation.page)}`);
  return parts.join(" · ");
}

export function SeerahPage() {
  const { locale, t } = useLanguage();
  const copy = t.pages.seerah;
  const [openCards, setOpenCards] = useState<Set<string>>(() => new Set());
  const toggleCard = (id: string) =>
    setOpenCards((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const sourceCitations: HadithCitation[] = [
    ...entries.map((entry) => entry.citation),
    ...shamail.map((entry) => entry.citation),
    ...(rawSahihayn as unknown as HadithRecord[]).map((record) => record.citation),
  ];
  const sources = sourceCitations.reduce<HadithCitation[]>((list, item) => {
    if (!list.some((known) => known.book_ar === item.book_ar)) list.push(item);
    return list;
  }, []);

  return (
    <div className="mx-auto max-w-3xl space-y-6 lg:space-y-8">
      <nav aria-label={copy.breadcrumbAria} className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted dark:text-ink-night-muted">
        <Link href="/" className="text-primary-700 hover:underline dark:text-primary-300">
          {t.common.backToHome}
        </Link>
        <span aria-hidden="true">·</span>
        <span>{copy.crumb}</span>
      </nav>

      <header className="relative overflow-hidden rounded-[clamp(132px,30vw,220px)_clamp(132px,30vw,220px)_20px_20px] border-2 border-[#E8B04A] bg-primary-900 px-6 pb-[clamp(24px,5vw,34px)] pt-[clamp(44px,9vw,84px)] text-center shadow-[0_6px_22px_-12px_rgba(11,60,73,0.35)] dark:bg-surface-night-high">
        <h1 className="font-brand text-[30px] leading-[1.7] text-[#F8F2E2] sm:text-[34px]">{copy.title}</h1>
        <p className="mt-1 text-[12px] leading-6 text-[#F8F2E2]/80">{copy.subtitle}</p>
      </header>

      <div className="space-y-7">
        {sections.map((section, sectionIndex) => (
          <section key={section.name} aria-labelledby={`seerah-section-${sectionIndex}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="grid size-7 shrink-0 place-items-center rounded-full border border-primary-300 bg-primary-100 font-amiri text-[13px] font-bold text-primary-900 dark:bg-surface-night-high dark:text-primary-300">
                  {toArabicDigits(sectionIndex + 1)}
                </span>
                <h2 id={`seerah-section-${sectionIndex}`} lang="ar" className="font-messiri text-[16px] font-bold leading-6 text-primary-900 dark:text-ink-night sm:text-[17px]">
                  {section.name}
                </h2>
              </div>
              <span className="shrink-0 rounded-full border border-outline px-2 py-0.5 text-[10px] font-semibold text-ink-muted dark:border-outline-night dark:text-ink-night-muted">
                {stationCount(section.items.length, copy, locale)}
              </span>
            </div>

            <ol className="mt-3">
              {section.items.map((entry) => {
                const isOpen = openCards.has(entry.id);
                const hadith = hadithById.get(entry.id);
                return (
                <li key={entry.id} className="relative border-s-2 border-primary-300/45 pb-3 ps-4 last:pb-0 sm:ps-5">
                  <span aria-hidden="true" className="absolute start-[-7px] top-5 size-3 rounded-full border-2 border-primary-300 bg-surface-canvas dark:bg-surface-night-canvas" />
                  <article className="rounded-2xl border border-outline bg-surface p-3.5 shadow-calm dark:border-outline-night dark:bg-surface-night">
                    <button
                      type="button"
                      onClick={() => toggleCard(entry.id)}
                      aria-expanded={isOpen}
                      aria-controls={`seerah-body-${entry.id}`}
                      className="flex w-full items-start justify-between gap-2 text-start"
                    >
                      <span className="min-w-0 flex-1">
                        <span lang="ar" className="block font-messiri text-[15px] font-bold leading-7 text-primary-900 dark:text-ink-night">{entry.title}</span>
                        <span className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1">
                          {entry.hijri_year ? <YearChip value={entry.hijri_year} locale={locale} /> : null}
                          {entry.ce_year ? <YearChip value={entry.ce_year} locale={locale} /> : null}
                          {entry.place ? (
                            <span lang="ar" className="inline-flex items-center gap-1 text-[10.5px] text-ink-muted dark:text-ink-night-muted">
                              <Icon name="pin" className="size-3 shrink-0" />
                              {entry.place}
                            </span>
                          ) : null}
                        </span>
                      </span>
                      <Icon
                        name="chevron"
                        className={`mt-1.5 size-3.5 shrink-0 text-ink-muted transition-transform dark:text-ink-night-muted ${isOpen ? "rotate-90" : "rotate-180"}`}
                      />
                    </button>
                    <div id={`seerah-body-${entry.id}`} className={isOpen ? "block" : "hidden"}>
                      <p lang="ar" dir="rtl" className="mt-2 text-[13px] leading-[2] text-ink dark:text-ink-night">{entry.text}</p>
                      <p lang="ar" className="mt-2 border-t border-outline/70 pt-1.5 text-[10px] leading-5 text-ink-muted dark:border-outline-night/70 dark:text-ink-night-muted">
                        {citationLine(entry)}
                      </p>
                      {hadith ? (
                        <div className="mt-3 rounded-xl border border-gold/35 bg-gold-light/50 p-2.5 dark:border-[#E8B04A]/30 dark:bg-surface-night-high">
                          <p className="text-[10.5px] font-bold leading-5 text-primary-900 dark:text-ink-night">
                            {formatMessage(copy.hadithMeta, { collection: hadith.collection, number: hadith.number })}
                          </p>
                          <p lang="ar" className="mt-0.5 text-[10px] leading-5 text-ink-muted dark:text-ink-night-muted">
                            {hadith.kitab} · {hadith.bab}
                          </p>
                          <p lang="ar" className="mt-0.5 text-[9.5px] leading-5 text-ink-muted dark:text-ink-night-muted">{hadith.numbering}</p>
                          {hadith.note_ar ? (
                            <p lang="ar" className="mt-1 text-[9.5px] leading-5 text-ink-muted dark:text-ink-night-muted">{hadith.note_ar}</p>
                          ) : null}
                          <p lang="ar" dir="rtl" className="mt-2 whitespace-pre-line font-amiri text-[13px] leading-[2.1] text-ink dark:text-ink-night">{hadith.text}</p>
                          {locale === "en" && englishFor(`${hadith.collection_key}:${hadith.number}`) ? <p lang="en" dir="ltr" className="mt-1 text-[11.5px] leading-6 text-ink-muted dark:text-ink-night-muted">{englishFor(`${hadith.collection_key}:${hadith.number}`)}</p> : null}
                          <p className="mt-2 border-t border-gold/30 pt-1.5 text-[10px] leading-5 text-ink-muted dark:border-[#E8B04A]/25 dark:text-ink-night-muted">
                            {hadithCitationLine(hadith)}
                          </p>
                        </div>
                      ) : null}
                    </div>
                  </article>
                </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>

      <section aria-labelledby="seerah-sources" className="rounded-2xl border border-outline bg-surface p-4 shadow-calm dark:border-outline-night dark:bg-surface-night">
        <h2 id="seerah-sources" className="font-messiri text-[16px] font-bold text-primary-900 dark:text-ink-night">
          {copy.sourcesTitle}
        </h2>
        {sources.map((source) => (
          <div key={source.book_ar} lang="ar" className="mt-3 space-y-1 border-t border-outline/70 pt-2 text-[11.5px] leading-6 text-ink-muted first:border-t-0 first:pt-0 dark:border-outline-night/70 dark:text-ink-night-muted">
            <p lang="ar" className="font-bold text-ink dark:text-ink-night">{source.book_ar}</p>
            {source.author_ar ? <p lang="ar">{source.author_ar}</p> : null}
            {source.editor_ar ? <p lang="ar">{formatMessage(copy.editor, { name: source.editor_ar })}</p> : null}
            <p>
              {[source.publisher_ar, source.edition_ar, source.volumes ? (String(source.volumes) === "2" ? copy.volumesTwo : formatMessage(copy.volumesMany, { count: source.volumes.toLocaleString(intlLocale(locale), { useGrouping: false }) })) : ""]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        ))}
      </section>
    </div>
  );
}
