type Context = { params: Promise<{ number: string }> };

type QuranWord = { verse_key?: string; surah_number?: number; ayah_number?: number; [key: string]: unknown };
type QuranVerse = { verse_key?: string; words?: QuranWord[]; [key: string]: unknown };
type PagePayload = { verses?: QuranVerse[]; data?: { words?: QuranWord[]; [key: string]: unknown }; [key: string]: unknown };

export const revalidate = 31536000;

// The page source returns far more per word than the reader draws: an English
// translation, a transliteration, a word audio url, ids and positions. None of
// it is used on the client, so only the fields the reader renders are sent on.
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

function projectPayload(payload: PagePayload): PagePayload {
  const verses = Array.isArray(payload.verses)
    ? payload.verses.map((verse) => ({ ...pick(verse, verseFields), words: (verse.words ?? []).map((word) => projectWord(word, verse.verse_key)) }))
    : undefined;
  const dataWords = Array.isArray(payload.data?.words) ? payload.data.words.map((word) => projectWord(word)) : undefined;
  return { ...(verses ? { verses } : {}), ...(dataWords && payload.data ? { data: { words: dataWords } } : {}) };
}

export async function GET(_request: Request, { params }: Context) {
  const page = Number((await params).number);
  if (!Number.isInteger(page) || page < 1 || page > 604) return Response.json({ error: "رقم الصفحة غير صحيح" }, { status: 400 });
  const quranFoundation = `https://api.qurancdn.com/api/qdc/verses/by_page/${page}?words=true&word_fields=code_v2%2Ctext_uthmani&per_page=all`;
  try {
    const response = await fetch(quranFoundation, { next: { revalidate: 31536000 }, signal: AbortSignal.timeout(9000) });
    if (!response.ok) throw new Error("QCF page source unavailable");
    const payload = projectPayload((await response.json()) as PagePayload);
    return Response.json({ source: "quran-foundation", ...payload }, { headers: { "Cache-Control": "public, max-age=31536000, immutable" } });
  } catch {
    try {
      const response = await fetch(`https://ummahapi.com/api/quran/page/${page}`, { next: { revalidate: 31536000 }, signal: AbortSignal.timeout(9000) });
      if (!response.ok) throw new Error("UmmahAPI page unavailable");
      const payload = projectPayload((await response.json()) as PagePayload);
      return Response.json({ source: "ummahapi", ...payload }, { headers: { "Cache-Control": "public, max-age=31536000, immutable" } });
    } catch {
      return Response.json({ success: false, error: "تعذّر تحميل صفحة المصحف. تحقق من اتصال الإنترنت ثم أعد المحاولة." }, { status: 503 });
    }
  }
}
