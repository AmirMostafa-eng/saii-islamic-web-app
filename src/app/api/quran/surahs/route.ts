export const revalidate = 86400;

export async function GET() {
  try {
    const response = await fetch("https://ummahapi.com/api/quran/surahs", { next: { revalidate: 86400 }, signal: AbortSignal.timeout(7000) });
    if (!response.ok) throw new Error("surahs api failed");
    return Response.json(await response.json(), { headers: { "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400" } });
  } catch {
    return Response.json({ success: false, error: "تعذر تحميل قائمة السور" }, { status: 503 });
  }
}
