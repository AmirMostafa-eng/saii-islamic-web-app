import { type Hadith, displayGrade, gradeKind, sunnahUrl } from "@/lib/hadith-data";

const GRADE_STYLE = {
  sahih: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200",
  hasan: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200",
  daif: "bg-red-100 text-red-900 dark:bg-red-900/40 dark:text-red-200",
  other: "bg-surface-high text-ink dark:bg-surface-night-high dark:text-ink-night",
  none: "bg-surface-high text-ink-muted dark:bg-surface-night-high dark:text-ink-night-muted",
} as const;

const KIND_LABEL = { sahih: "صحيح", hasan: "حسن", daif: "ضعيف", other: "الدرجة في المصدر" } as const;

export function arabicNumber(value: number | string) {
  return String(value).replace(/\d/g, (digit) => "٠١٢٣٤٥٦٧٨٩"[Number(digit)]);
}

export function HadithCard({
  hadith,
  collection,
  collectionTitle,
  context,
}: {
  hadith: Hadith;
  collection: string;
  collectionTitle: string;
  context?: string;
}) {
  const kind = gradeKind(hadith.g);
  const full = displayGrade(hadith.g);
  // A short grade is the badge. A long one (partial, conditional, per-part) puts the kind on the
  // badge and the source's own words in a line under it, so the qualifier is never lost.
  const long = full.length > 24;
  const badge = kind === "none" ? "غير مصنَّف في المصدر" : long ? KIND_LABEL[kind] : full;
  return (
    <article className="rounded-[22px] border border-outline bg-surface p-5 shadow-calm dark:border-outline-night dark:bg-surface-night sm:p-6">
      <header className="flex flex-wrap items-center gap-2">
        <span className="rounded-full border border-gold/30 bg-gold-light px-2.5 py-1 text-[11px] font-semibold text-gold dark:border-[#E8B04A]/30 dark:bg-surface-night-high dark:text-[#E8B04A]">
          {arabicNumber(hadith.n)}
        </span>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${GRADE_STYLE[kind]}`}>
          {badge}
        </span>
        {hadith.r ? <span className="text-xs text-ink-muted dark:text-ink-night-muted">حكم: {hadith.r}</span> : null}
      </header>
      {long && kind !== "none" ? (
        <p className="mt-3 rounded-[16px] bg-surface-canvas px-3 py-2 text-xs leading-6 text-ink-muted dark:bg-surface-night-canvas dark:text-ink-night-muted">
          الدرجة في المصدر: {full}
        </p>
      ) : null}
      {context ? <p className="mt-3 text-xs leading-6 text-ink-muted dark:text-ink-night-muted">{context}</p> : null}
      <p className="mt-3 font-amiri text-[20px] leading-[2.2] text-primary-900 dark:text-ink-night">{hadith.t}</p>
      <footer className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-outline pt-3 text-xs text-ink-muted dark:border-outline-night dark:text-ink-night-muted">
        <span>
          {collectionTitle} · رقم {arabicNumber(hadith.n)}
        </span>
        <a
          href={sunnahUrl(collection, hadith.n)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center font-semibold text-primary-700 underline dark:text-primary-300"
        >
          المصدر: Sunnah.com
        </a>
      </footer>
    </article>
  );
}

export function HadithUnavailable() {
  return (
    <div className="rounded-[22px] border border-outline bg-surface p-6 text-center shadow-calm dark:border-outline-night dark:bg-surface-night">
      <p className="font-semibold">نص الأحاديث غير مثبّت في هذه النسخة.</p>
      <p className="mt-2 text-sm leading-7 text-ink-muted dark:text-ink-night-muted">
        يُبنى النص من لقطة Sunnah.com الخاصة عند النشر. أضف المتغير HADITH_DATA_TOKEN في إعدادات Vercel ثم أعد البناء.
      </p>
    </div>
  );
}

export function Pager({ page, pages, href }: { page: number; pages: number; href: (page: number) => string }) {
  if (pages <= 1) return null;
  const link =
    "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-outline bg-surface px-4 text-sm font-bold text-primary-700 transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night dark:text-primary-300";
  const off = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-transparent px-4 text-sm text-ink-muted opacity-50 dark:text-ink-night-muted";
  return (
    <nav aria-label="الصفحات" className="flex items-center justify-between gap-2">
      {page > 1 ? (
        <a href={href(page - 1)} className={link} rel="prev">
          السابق
        </a>
      ) : (
        <span className={off}>السابق</span>
      )}
      <span className="text-xs text-ink-muted dark:text-ink-night-muted">
        صفحة {arabicNumber(page)} من {arabicNumber(pages)}
      </span>
      {page < pages ? (
        <a href={href(page + 1)} className={link} rel="next">
          التالي
        </a>
      ) : (
        <span className={off}>التالي</span>
      )}
    </nav>
  );
}
