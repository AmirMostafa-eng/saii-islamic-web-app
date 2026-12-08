import Link from "next/link";
import { Icon } from "@/components/icons";
import rawSeerah from "@/data/seerah.json";
import rawShamail from "@/data/seerah-shamail.json";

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

// ١ محطة، ٢ محطتان، ٣-١٠ محطات، ١١+ محطة
function stationCount(count: number) {
  if (count === 1) return "محطة واحدة";
  if (count === 2) return "محطتان";
  if (count <= 10) return `${toArabicDigits(count)} محطات`;
  return `${toArabicDigits(count)} محطة`;
}

// السنوات تُعرض بالأرقام العربية، والمقطع الرقمي في اتجاه LTR معزول حتى لا
// ينقلب المدى في السياق العربي (٥٧٠-٥٧٥ بدل ٥٧٥-٥٧٠).
function YearChip({ value }: { value: string }) {
  const match = value.match(/^([0-9][0-9\-–/]*)([\s\S]*)$/);
  const digits = match ? match[1] : value;
  const rest = match ? match[2] : "";
  return (
    <span className="inline-flex items-center rounded-md bg-gold-light px-1.5 py-px font-amiri text-[11px] font-bold text-gold dark:bg-surface-night-high dark:text-[#E8B04A]">
      <bdi dir="ltr" className="inline-block tabular-nums">
        {toArabicDigits(digits)}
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

export function SeerahPage() {
  const sources = [...entries, ...shamail].reduce<SeerahEntry["citation"][]>((list, entry) => {
    if (!list.some((item) => item.book_ar === entry.citation.book_ar)) list.push(entry.citation);
    return list;
  }, []);

  return (
    <div className="mx-auto max-w-3xl space-y-6 lg:space-y-8">
      <nav aria-label="مسار التصفح" className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted dark:text-ink-night-muted">
        <Link href="/" className="text-primary-700 hover:underline dark:text-primary-300">
          الرئيسية
        </Link>
        <span aria-hidden="true">·</span>
        <span>السيرة النبوية</span>
      </nav>

      <header className="relative overflow-hidden rounded-[clamp(132px,30vw,220px)_clamp(132px,30vw,220px)_20px_20px] border-2 border-primary-300 bg-primary-900 px-6 pb-[clamp(24px,5vw,34px)] pt-[clamp(44px,9vw,84px)] text-center shadow-[0_6px_22px_-12px_rgba(11,60,73,0.35)] dark:bg-surface-night-high">
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-4 top-2.5 rounded-[clamp(132px,30vw,220px)_clamp(132px,30vw,220px)_0_0] border-t border-primary-300/40" />
        <h1 className="font-brand text-[30px] leading-[1.7] text-[#F8F2E2] sm:text-[34px]">السيرة النبوية</h1>
        <p className="mt-1 text-[12px] leading-6 text-[#F8F2E2]/80">محطات من حياة النبي ﷺ من المولد إلى الوفاة.</p>
      </header>

      <div className="space-y-7">
        {sections.map((section, sectionIndex) => (
          <section key={section.name} aria-labelledby={`seerah-section-${sectionIndex}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="grid size-7 shrink-0 place-items-center rounded-full border border-primary-300 bg-primary-100 font-amiri text-[13px] font-bold text-primary-900 dark:bg-surface-night-high dark:text-primary-300">
                  {toArabicDigits(sectionIndex + 1)}
                </span>
                <h2 id={`seerah-section-${sectionIndex}`} className="font-messiri text-[16px] font-bold leading-6 text-primary-900 dark:text-ink-night sm:text-[17px]">
                  {section.name}
                </h2>
              </div>
              <span className="shrink-0 rounded-full border border-outline px-2 py-0.5 text-[10px] font-semibold text-ink-muted dark:border-outline-night dark:text-ink-night-muted">
                {stationCount(section.items.length)}
              </span>
            </div>

            <ol className="mt-3">
              {section.items.map((entry) => (
                <li key={entry.id} className="relative border-s-2 border-primary-300/45 pb-3 ps-4 last:pb-0 sm:ps-5">
                  <span aria-hidden="true" className="absolute start-[-7px] top-5 size-3 rounded-full border-2 border-primary-300 bg-surface-canvas dark:bg-surface-night-canvas" />
                  <article className="rounded-2xl border border-outline bg-surface p-3.5 shadow-calm dark:border-outline-night dark:bg-surface-night">
                    <h3 className="font-messiri text-[15px] font-bold leading-7 text-primary-900 dark:text-ink-night">{entry.title}</h3>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1">
                      {entry.hijri_year ? <YearChip value={entry.hijri_year} /> : null}
                      {entry.ce_year ? <YearChip value={entry.ce_year} /> : null}
                      {entry.place ? (
                        <span className="inline-flex items-center gap-1 text-[10.5px] text-ink-muted dark:text-ink-night-muted">
                          <Icon name="pin" className="size-3 shrink-0" />
                          {entry.place}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-2 text-[13px] leading-[2] text-ink dark:text-ink-night">{entry.text}</p>
                    <p className="mt-2 border-t border-outline/70 pt-1.5 text-[10px] leading-5 text-ink-muted dark:border-outline-night/70 dark:text-ink-night-muted">
                      {citationLine(entry)}
                    </p>
                  </article>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>

      <section aria-labelledby="seerah-sources" className="rounded-2xl border border-outline bg-surface p-4 shadow-calm dark:border-outline-night dark:bg-surface-night">
        <h2 id="seerah-sources" className="font-messiri text-[16px] font-bold text-primary-900 dark:text-ink-night">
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
