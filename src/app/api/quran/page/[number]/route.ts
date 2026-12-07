type Context = { params: Promise<{ number: string }> };

type QuranWord = { verse_key?: string; surah_number?: number; ayah_number?: number; [key: string]: unknown };
type QuranVerse = { verse_key?: string; words?: QuranWord[] };
type PagePayload = { verses?: QuranVerse[]; data?: { words?: QuranWord[]; [key: string]: unknown }; [key: string]: unknown };

export const revalidate = 31536000;

function verseKeyOf(word: QuranWord, verseKey?: string) {
  if (word.verse_key) return word.verse_key;
  if (verseKey) return verseKey;
  if (word.surah_number && word.ayah_number) return `${word.surah_number}:${word.ayah_number}`;
  return "";
}

function withVerseKeys(payload: PagePayload): PagePayload {
  const verses = Array.isArray(payload.verses)
    ? payload.verses.map((verse) => ({ ...verse, words: (verse.words ?? []).map((word) => (word.verse_key ? word : { ...word, verse_key: verseKeyOf(word, verse.verse_key) })) }))
    : undefined;
  const dataWords = Array.isArray(payload.data?.words)
    ? payload.data.words.map((word) => (word.verse_key ? word : { ...word, verse_key: verseKeyOf(word) }))
    : undefined;
  return { ...payload, ...(verses ? { verses } : {}), ...(dataWords && payload.data ? { data: { ...payload.data, words: dataWords } } : {}) };
}

export async function GET(_request: Request, { params }: Context) {
  const page = Number((await params).number);
  if (!Number.isInteger(page) || page < 1 || page > 604) return Response.json({ error: "رقم الصفحة غير صحيح" }, { status: 400 });
  const quranFoundation = `https://api.qurancdn.com/api/qdc/verses/by_page/${page}?words=true&word_fields=code_v2%2Ctext_uthmani%2Cposition&per_page=all`;
  try {
    const response = await fetch(quranFoundation, { next: { revalidate: 31536000 }, signal: AbortSignal.timeout(9000) });
    if (!response.ok) throw new Error("QCF page source unavailable");
    const payload = withVerseKeys((await response.json()) as PagePayload);
    return Response.json({ source: "quran-foundation", ...payload }, { headers: { "Cache-Control": "public, max-age=31536000, immutable" } });
  } catch {
    try {
      const response = await fetch(`https://ummahapi.com/api/quran/page/${page}`, { next: { revalidate: 31536000 }, signal: AbortSignal.timeout(9000) });
      if (!response.ok) throw new Error("UmmahAPI page unavailable");
      const payload = withVerseKeys((await response.json()) as PagePayload);
      return Response.json({ source: "ummahapi", ...payload }, { headers: { "Cache-Control": "public, max-age=31536000, immutable" } });
    } catch {
      return Response.json({ success: false, error: "تعذر تحميل صفحة المصحف. تحقق من اتصال الإنترنت ثم أعد المحاولة." }, { status: 503 });
    }
  }
}
