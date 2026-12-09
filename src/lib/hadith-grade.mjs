// How a grade string from the sunnah.com snapshot is read. One implementation, used by the build
// script (the search index flag) and by the pages (badge colour, filter, label).

// Tashkeel, Quranic marks and tatweel (kashida), which the snapshot puts inside grade words.
const MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF\u0640]/g;

/** Grade text with diacritics and kashida removed and Urdu letter forms turned into Arabic ones. */
export function foldGrade(value) {
  return (value || "")
    .normalize("NFKC")
    .replace(MARKS, "")
    .replace(/[\u06CC\u06D2]/g, "ي")
    .replace(/[\u06C1\u06BE\u06D5\u06C3]/g, "ه")
    .replace(/\u06A9/g, "ك")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/\s+/g, " ")
    .trim();
}

const WEAK = /ضعيف|موضوع|منكر|شاذ|باطل|لا اصل|واه|لم اره/;
const UNSTUDIED = /لم تتم ?دراسته/;

/**
 * "none"     no grade, or the snapshot only says the study of it is not completed
 * "daif"     names a weak, rejected, odd or baseless grade anywhere in the text
 * "sahih"    صحيح (or متفق عليه, agreed upon by Bukhari and Muslim)
 * "hasan"    حسن
 * "other"    anything else (قوي، جيد، مقطوع، a grade mixed with an unstudied part ...)
 */
export function gradeKind(grade) {
  const folded = foldGrade(grade);
  if (!folded) return "none";
  const parts = folded.split(/\s*[,،]\s*/).filter(Boolean);
  if (parts.length && parts.every((part) => UNSTUDIED.test(part) || /^\d+ ?\(?لم تتم ?دراسته\)?$/.test(part))) return "none";
  if (WEAK.test(folded)) return "daif";
  if (UNSTUDIED.test(folded)) return "other";
  if (/صحيح|متفق عليه|متفق علهي/.test(folded)) return "sahih";
  if (/حسن/.test(folded)) return "hasan";
  return "other";
}

/** The "sahih and hasan only" filter. */
export function isStrong(grade) {
  const kind = gradeKind(grade);
  return kind === "sahih" || kind === "hasan";
}

/** The grade as it reads on the card: kashida removed, Urdu letter forms made Arabic, harakat kept. */
export function displayGrade(grade) {
  return (grade || "")
    .normalize("NFKC")
    .replace(/\u0640/g, "")
    .replace(/[\u06CC\u06D2]/g, "ي")
    .replace(/[\u06C1\u06BE\u06D5\u06C3]/g, "ه")
    .replace(/\u06A9/g, "ك")
    .replace(/\s+/g, " ")
    .trim();
}

