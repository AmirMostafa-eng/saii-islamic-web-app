type Context = { params: Promise<{ page: string }> };
export const revalidate = 31536000;

export async function GET(_request: Request, { params }: Context) {
  const page = Number((await params).page);
  if (!Number.isInteger(page) || page < 1 || page > 604) return new Response("Not found", { status: 404 });
  try {
    const response = await fetch(`https://verses.quran.foundation/fonts/quran/hafs/v2/woff2/p${page}.woff2`, { next: { revalidate: 31536000 }, signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error("font unavailable");
    return new Response(response.body, { headers: { "Content-Type": "font/woff2", "Cache-Control": "public, max-age=31536000, immutable", "Access-Control-Allow-Origin": "*" } });
  } catch {
    return new Response("Font unavailable", { status: 503 });
  }
}
