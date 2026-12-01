type Context = { params: Promise<{ surah: string; ayah: string }> };
export const revalidate = 86400;

export async function GET(_request: Request, { params }: Context) {
  const { surah, ayah } = await params;
  const s = Number(surah); const a = Number(ayah);
  if (!Number.isInteger(s) || s < 1 || s > 114 || !Number.isInteger(a) || a < 1 || a > 286) return Response.json({ error: "رقم الآية غير صحيح" }, { status: 400 });
  try {
    const response = await fetch(`https://ummahapi.com/api/quran/audio/${s}/${a}`, { next: { revalidate: 86400 }, signal: AbortSignal.timeout(7000) });
    if (!response.ok) throw new Error("audio api failed");
    return Response.json(await response.json(), { headers: { "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800" } });
  } catch {
    return Response.json({ success: false, error: "تعذر تحميل بيانات التلاوة" }, { status: 503 });
  }
}
