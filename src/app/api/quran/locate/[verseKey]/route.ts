type Context = { params: Promise<{ verseKey: string }> };
export const revalidate = 31536000;

export async function GET(_request: Request, { params }: Context) {
  const { verseKey } = await params;
  const match = /^(\d{1,3}):(\d{1,3})$/.exec(verseKey);
  if (!match || Number(match[1]) > 114 || Number(match[2]) < 1) return Response.json({ error: "رقم الآية غير صحيح" }, { status: 400 });
  try {
    const response = await fetch(`https://api.qurancdn.com/api/qdc/verses/by_key/${verseKey}?fields=verse_key%2Cpage_number%2Cjuz_number`, { next: { revalidate: 31536000 }, signal: AbortSignal.timeout(7000) });
    if (!response.ok) throw new Error("Quran page lookup unavailable");
    return Response.json(await response.json(), { headers: { "Cache-Control": "public, max-age=31536000, immutable" } });
  } catch {
    return Response.json({ error: "تعذر تحديد صفحة الآية" }, { status: 503 });
  }
}
