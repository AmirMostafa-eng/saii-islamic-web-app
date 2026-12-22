// One Mushaf page, in the shape the reader draws.
//
// The page source returns far more per word than the reader uses: an English
// translation, a transliteration, a word audio url, ids and positions. Only the
// fields the reader renders are kept. The server route and the offline sync both
// go through here, so a page downloaded on the device is byte-for-byte the page
// the deployed site serves.

export type QuranWord = { verse_key?: string; surah_number?: number; ayah_number?: number; [key: string]: unknown };
export type QuranVerse = { verse_key?: string; words?: QuranWord[]; [key: string]: unknown };
export type PagePayload = { verses?: QuranVerse[]; data?: { words?: QuranWord[]; [key: string]: unknown }; [key: string]: unknown };

export const QURAN_FIRST_PAGE = 1;
export const QURAN_LAST_PAGE = 604;

const wordFields = ["verse_key", "surah_number", "ayah_number", "code_v2", "text_uthmani", "line_number", "char_type_name", "juz_number", "hizb_number", "sajdah_number"] as const;
const verseFields = ["verse_key", "verse_number", "page_number", "juz_number", "hizb_number", "sajdah_number"] as const;

function verseKeyOf(word: QuranWord, verseKey?: string) {
  if (word.verse_key) return word.verse_key;
  if (verseKey) return verseKey;
  if (word.surah_number && word.ayah_number) return `${word.surah_number}:${word.ayah_number}`;
  return "";
}

function pick(source: Record<string, unknown>, fields: readonly string[]) {
  const kept: Record<string, unknown> = {};
  for (const field of fields) if (source[field] !== undefined) kept[field] = source[field];
  return kept;
}

function projectWord(word: QuranWord, verseKey?: string) {
  const kept = pick(word, wordFields);
  if (!kept.verse_key) kept.verse_key = verseKeyOf(word, verseKey);
  return kept;
}

export function projectPayload(payload: PagePayload): PagePayload {
  const verses = Array.isArray(payload.verses)
    ? payload.verses.map((verse) => ({ ...pick(verse, verseFields), words: (verse.words ?? []).map((word) => projectWord(word, verse.verse_key)) }))
    : undefined;
  const dataWords = Array.isArray(payload.data?.words) ? payload.data.words.map((word) => projectWord(word)) : undefined;
  return { ...(verses ? { verses } : {}), ...(dataWords && payload.data ? { data: { words: dataWords } } : {}) };
}

export function isPageNumber(value: number) {
  return Number.isInteger(value) && value >= QURAN_FIRST_PAGE && value <= QURAN_LAST_PAGE;
}

// Two sources, the Quran Foundation one first. Both are public and need no key,
// which is what lets the device sync the same pages the server serves.
export async function fetchPageUpstream(page: number, signal?: AbortSignal): Promise<PagePayload & { source: string }> {
  if (!isPageNumber(page)) throw new Error("page out of range");
  const timeout = signal ?? AbortSignal.timeout(9000);
  try {
    const response = await fetch(`https://api.qurancdn.com/api/qdc/verses/by_page/${page}?words=true&word_fields=code_v2%2Ctext_uthmani&per_page=all`, { signal: timeout });
    if (!response.ok) throw new Error("QCF page source unavailable");
    return { source: "quran-foundation", ...projectPayload((await response.json()) as PagePayload) };
  } catch (error) {
    if (signal?.aborted) throw error;
    const response = await fetch(`https://ummahapi.com/api/quran/page/${page}`, { signal: timeout });
    if (!response.ok) throw new Error("UmmahAPI page unavailable");
    return { source: "ummahapi", ...projectPayload((await response.json()) as PagePayload) };
  }
}
