"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import rawShamail from "@/data/seerah-shamail.json";
import rawSahihayn from "@/data/seerah-sahihayn.json";

type Point = { volume?: string; page?: number; note?: string } | null;

type ShamailEntry = {
  id: string;
  order: number;
  section: string;
  title: string;
  short_title?: string;
  text: string;
  starts_at?: Point;
  stops_at?: Point;
  citation: {
    book_ar: string;
    author_ar?: string;
    editor_ar?: string;
    publisher_ar?: string;
    edition_ar?: string;
    chapter_ar?: string;
    volumes?: number;
    volume?: string;
    page?: number;
    page_end?: number;
  };
};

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
  kitab: string;
  bab: string;
  number: string;
  numbering: string;
  text: string;
  note_ar?: string | null;
  citation: HadithCitation;
};

// النصوص كما وردت في ملف الشمائل دون تصرف، مرتبة على ترتيب ابن كثير.
const entries = (rawShamail as unknown as ShamailEntry[]).slice().sort((a, b) => a.order - b.order);

const hadithById = new Map<string, HadithRecord>(
  (rawSahihayn as unknown as HadithRecord[]).map((record) => [record.entry_id, record]),
);

const ARABIC_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

const toArabicDigits = (value: string | number) =>
  String(value).replace(/\d/g, (digit) => ARABIC_DIGITS[Number(digit)]);

function citationLine(entry: ShamailEntry) {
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

export function ShamailPage() {
  const [openCards, setOpenCards] = useState<Set<string>>(() => new Set());
  const toggleCard = (id: string) =>
    setOpenCards((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const sources = entries.reduce<HadithCitation[]>((list, entry) => {
    if (!list.some((known) => known.book_ar === entry.citation.book_ar)) list.push(entry.citation);
    return list;
  }, []);

  return (
    <div className="mx-auto max-w-3xl space-y-6 lg:space-y-8">
      <nav aria-label="مسار التصفح" className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-ink-muted dark:text-ink-night-muted">
        <Link href="/" className="text-primary-700 hover:underline dark:text-primary-300">
          الرئيسية
        </Link>
        <span aria-hidden="true">·</span>
        <Link href="/seerah" className="text-primary-700 hover:underline dark:text-primary-300">
          السيرة النبوية
        </Link>
        <span aria-hidden="true">·</span>
        <span>شمائله وصفاته</span>
      </nav>

      <header className="relative overflow-hidden rounded-[clamp(132px,30vw,220px)_clamp(132px,30vw,220px)_20px_20px] border-2 border-[#E8B04A] bg-primary-900 px-6 pb-[clamp(24px,5vw,34px)] pt-[clamp(44px,9vw,84px)] text-center shadow-[0_6px_22px_-12px_rgba(11,60,73,0.35)] dark:bg-surface-night-high">
        <h1 className="font-brand text-[30px] leading-[1.7] text-[#F8F2E2] sm:text-[34px]">شمائله وصفاته</h1>
        <p className="mt-1 text-[12px] leading-6 text-[#F8F2E2]/80">صفته وخلقه ﷺ كما نقله ابن كثير في البداية والنهاية.</p>
      </header>

      <section aria-labelledby="shamail-section">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="grid size-7 shrink-0 place-items-center rounded-full border border-primary-300 bg-primary-100 font-amiri text-[13px] font-bold text-primary-900 dark:bg-surface-night-high dark:text-primary-300">
              {toArabicDigits(1)}
            </span>
            <h2 id="shamail-section" className="font-messiri text-[17px] font-semibold leading-6 text-primary-900 dark:text-ink-night">
              الشمائل
            </h2>
          </div>
          <span className="shrink-0 rounded-full border border-gold/30 bg-gold-light px-2.5 py-0.5 text-[10px] font-semibold text-gold dark:border-[#E8B04A]/30 dark:bg-surface-night-high dark:text-[#E8B04A]">
            {toArabicDigits(entries.length)} باباً
          </span>
        </div>

        <ol className="mt-3">
          {entries.map((entry) => {
            const isOpen = openCards.has(entry.id);
            const hadith = hadithById.get(entry.id);
            return (
              <li key={entry.id} className="relative border-s-2 border-primary-300/45 pb-3 ps-4 last:pb-0 sm:ps-5">
                <span aria-hidden="true" className="absolute start-[-7px] top-5 size-3 rounded-full border-2 border-primary-300 bg-surface-canvas dark:bg-surface-night-canvas" />
                <article className="rounded-[22px] border border-outline bg-surface p-4 shadow-calm dark:border-outline-night dark:bg-surface-night">
                  <button
                    type="button"
                    onClick={() => toggleCard(entry.id)}
                    aria-expanded={isOpen}
                    aria-controls={`shamail-body-${entry.id}`}
                    className="flex w-full items-start justify-between gap-2 text-start"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-messiri text-[15px] font-semibold leading-7 text-primary-900 dark:text-ink-night">{entry.title}</span>
                    </span>
                    <Icon
                      name="chevron"
                      className={`mt-1.5 size-3.5 shrink-0 text-ink-muted transition-transform dark:text-ink-night-muted ${isOpen ? "rotate-90" : "rotate-180"}`}
                    />
                  </button>
                  <div id={`shamail-body-${entry.id}`} className={isOpen ? "block" : "hidden"}>
                    <p className="mt-2 text-[13px] leading-[2] text-ink dark:text-ink-night">{entry.text}</p>
                    <p className="mt-2 border-t border-outline/70 pt-1.5 text-[10px] leading-5 text-ink-muted dark:border-outline-night/70 dark:text-ink-night-muted">
                      {citationLine(entry)}
                    </p>
                    {hadith ? (
                      <div className="mt-3 rounded-[16px] border border-gold/35 bg-gold-light/50 p-3 dark:border-[#E8B04A]/30 dark:bg-surface-night-high">
                        <p className="text-[10.5px] font-bold leading-5 text-primary-900 dark:text-ink-night">
                          {hadith.collection} · حديث {hadith.number}
                        </p>
                        <p className="mt-0.5 text-[10px] leading-5 text-ink-muted dark:text-ink-night-muted">
                          {hadith.kitab} · {hadith.bab}
                        </p>
                        <p className="mt-0.5 text-[9.5px] leading-5 text-ink-muted dark:text-ink-night-muted">{hadith.numbering}</p>
                        {hadith.note_ar ? (
                          <p className="mt-1 text-[9.5px] leading-5 text-ink-muted dark:text-ink-night-muted">{hadith.note_ar}</p>
                        ) : null}
                        <p className="mt-2 whitespace-pre-line font-amiri text-[13px] leading-[2.1] text-ink dark:text-ink-night">{hadith.text}</p>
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

      <section aria-labelledby="shamail-sources" className="rounded-[22px] border border-outline bg-surface p-5 shadow-calm dark:border-outline-night dark:bg-surface-night sm:p-6">
        <h2 id="shamail-sources" className="font-messiri text-[17px] font-semibold text-primary-900 dark:text-ink-night">
          المصادر
        </h2>
        {sources.map((source) => (
          <div key={source.book_ar} className="mt-3 space-y-1 border-t border-outline/70 pt-2 text-[11.5px] leading-6 text-ink-muted first:border-t-0 first:pt-0 dark:border-outline-night/70 dark:text-ink-night-muted">
            <p className="font-bold text-ink dark:text-ink-night">{source.book_ar}</p>
            {source.author_ar ? <p>{source.author_ar}</p> : null}
            {source.editor_ar ? <p>تحقيق: {source.editor_ar}</p> : null}
            <p>
              {[source.publisher_ar, source.edition_ar, source.volumes ? (String(source.volumes) === "2" ? "مجلدان" : `${toArabicDigits(source.volumes)} مجلدات`) : ""]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        ))}
      </section>
    </div>
  );
}
