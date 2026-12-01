export const revalidate = 86400;

export async function GET() {
  try {
    const response = await fetch("https://ummahapi.com/api/quran/reciters", { next: { revalidate: 86400 }, signal: AbortSignal.timeout(7000) });
    if (!response.ok) throw new Error("reciters api failed");
    return Response.json(await response.json(), { headers: { "Cache-Control": "public, max-age=86400" } });
  } catch {
    return Response.json({ success: false, error: "تعذر تحميل القراء" }, { status: 503 });
  }
}
