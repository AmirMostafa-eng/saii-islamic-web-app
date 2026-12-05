export const revalidate = 86400;

type Mp3QuranRadio = { id: number; name: string; url: string };

export async function GET() {
  try {
    const response = await fetch("https://mp3quran.net/api/v3/radios?language=ar", { next: { revalidate: 86400 }, signal: AbortSignal.timeout(7000) });
    if (!response.ok) throw new Error("radio api failed");
    const data = (await response.json()) as { radios?: Mp3QuranRadio[] };
    const radios = (data.radios ?? []).map((item) => ({ id: item.id, name: item.name, url: item.url }));
    return Response.json({ radios }, { headers: { "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800" } });
  } catch {
    return Response.json({ radios: [] }, { status: 200 });
  }
}
