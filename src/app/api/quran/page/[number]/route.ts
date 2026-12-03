type Context = { params: Promise<{ number: string }> };

type FoundationWord = { verse_key?: string; [key: string]: unknown };
type FoundationVerse = { verse_key?: string; words?: FoundationWord[] };
type FoundationPayload = { verses?: FoundationVerse[]; [key: string]: unknown };

export const revalidate = 31536000;

export async function GET(_request: Request, { params }: Context) {
  const page = Number((await params).number);
  if (!Number.isInteger(page) || page < 1 || page > 604) return Response.json({ error: "رقم الصفحة غير صحيح" }, { status: 400 });
  const quranFoundation = `https://api.qurancdn.com/api/qdc/verses/by_page/${page}?words=true&word_fields=code_v2%2Ctext_uthmani&per_page=all`;
  try {
    const response = await fetch(quranFoundation, { next: { revalidate: 31536000 }, signal: AbortSignal.timeout(9000) });
    if (!response.ok) throw new Error("QCF page source unavailable");
    const payload = (await response.json()) as FoundationPayload;
    const verses = Array.isArray(payload.verses)
      ? payload.verses.map((verse) => ({
          ...verse,
          words: (verse.words ?? []).map((word) => (word.verse_key || !verse.verse_key ? word : { ...word, verse_key: verse.verse_key })),
        }))
      : undefined;
    return Response.json({ source: "quran-foundation", ...payload, ...(verses ? { verses } : {}) }, { headers: { "Cache-Control": "public, max-age=31536000, immutable" } });
  } catch {
    try {
      const response = await fetch(`https://ummahapi.com/api/quran/page/${page}`, { next: { revalidate: 31536000 }, signal: AbortSignal.timeout(9000) });
      if (!response.ok) throw new Error("UmmahAPI page unavailable");
      return Response.json({ source: "ummahapi", ...(await response.json()) }, { headers: { "Cache-Control": "public, max-age=31536000, immutable" } });
    } catch {
      return Response.json({ success: false, error: "تعذر تحميل صفحة المصحف. تحقق من اتصال الإنترنت ثم أعد المحاولة." }, { status: 503 });
    }
  }
}
