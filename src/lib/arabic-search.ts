const TASHKEEL_AND_QURAN_MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF]/g;

export function normalizeArabic(value: string): string {
  return value
    .normalize("NFKC")
    .replace(TASHKEEL_AND_QURAN_MARKS, "")
    .replace(/[\u0640\u200C\u200D]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/[ؤئ]/g, "ء")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/الرحمان/g, "الرحمن")
    .replace(/\s+/g, " ")
    .trim();
}

export type QuranVerse = { chapter: number; verse: number; text: string };
type QuranSnapshot = { quran: QuranVerse[] };

let verseIndex: Array<QuranVerse & { normalized: string }> | null = null;

async function loadVerseIndex() {
  if (!verseIndex) {
    const response = await fetch("/data/quran-uthmani.json", { cache: "force-cache" });
    if (!response.ok) throw new Error("تعذر تحميل نص القرآن للبحث");
    const snapshot = await response.json() as QuranSnapshot;
    verseIndex = snapshot.quran.map((verse) => ({ ...verse, normalized: normalizeArabic(verse.text) }));
  }
  return verseIndex;
}

export function preloadQuranSearch() {
  void loadVerseIndex().catch(() => undefined);
}

export async function getLocalVerse(verseKey: string): Promise<QuranVerse | null> {
  const match = /^(\d{1,3}):(\d{1,3})$/.exec(verseKey);
  if (!match) return null;
  const index = await loadVerseIndex();
  const verse = index.find((item) => item.chapter === Number(match[1]) && item.verse === Number(match[2]));
  return verse ? { chapter: verse.chapter, verse: verse.verse, text: verse.text } : null;
}

export async function searchLocalQuran(query: string, limit = 80): Promise<Array<QuranVerse & { normalized: string }>> {
  const normalizedQuery = normalizeArabic(query);
  if (!normalizedQuery) return [];
  const index = await loadVerseIndex();
  return index.filter((verse) => verse.normalized.includes(normalizedQuery)).slice(0, limit);
}

/**
 * Verses of one surah between two ayah numbers (inclusive), in mushaf order,
 * from the same local Tanzil snapshot the search and offline reader use.
 * Returns an empty list for an out-of-range request instead of guessing.
 */
export async function getLocalVerses(chapter: number, fromVerse: number, toVerse: number): Promise<QuranVerse[]> {
  if (!Number.isInteger(chapter) || chapter < 1 || chapter > 114) return [];
  if (!Number.isInteger(fromVerse) || !Number.isInteger(toVerse) || fromVerse < 1 || toVerse < fromVerse) return [];
  const index = await loadVerseIndex();
  return index
    .filter((verse) => verse.chapter === chapter && verse.verse >= fromVerse && verse.verse <= toVerse)
    .map((verse) => ({ chapter: verse.chapter, verse: verse.verse, text: verse.text }));
}
