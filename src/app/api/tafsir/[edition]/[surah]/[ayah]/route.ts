const editions: Record<string, string> = {
  muyassar: "ar-tafsir-muyassar",
  saadi: "ar-tafsir-as-saadi",
  ibnKathir: "ar-tafsir-ibn-kathir",
  tabari: "ar-tafsir-al-tabari",
};
type Context = { params: Promise<{ edition: string; surah: string; ayah: string }> };
export const revalidate = 2592000;

export async function GET(_request: Request, { params }: Context) {
  const { edition, surah, ayah } = await params;
  const s = Number(surah); const a = Number(ayah); const slug = editions[edition];
  if (!slug || !Number.isInteger(s) || s < 1 || s > 114 || !Number.isInteger(a) || a < 1 || a > 286) return Response.json({ error: "الآية أو التفسير غير صحيح" }, { status: 400 });
  try {
    const response = await fetch(`https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/${slug}/${s}/${a}.json`, { next: { revalidate: 2592000 }, signal: AbortSignal.timeout(9000) });
    if (!response.ok) throw new Error("tafsir source unavailable");
    return Response.json(await response.json(), { headers: { "Cache-Control": "public, max-age=2592000, stale-while-revalidate=31536000" } });
  } catch {
    return Response.json({ error: "تعذر تحميل التفسير. يمكنك المحاولة مرة أخرى عند عودة الاتصال." }, { status: 503 });
  }
}
