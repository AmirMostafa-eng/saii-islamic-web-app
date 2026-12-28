type Context = { params: Promise<{ range: string }> };

export const revalidate = 31536000;

// The Warsh page glyph set ships as 51 range fonts (QCF4_Warsh_01_W … _51_W):
// each carries the pre-shaped words of the pages it covers. They are served
// through this route so the browser caches them from the app's own origin, the
// same way the Hafs page fonts are.
export async function GET(_request: Request, { params }: Context) {
  const range = Number((await params).range);
  if (!Number.isInteger(range) || range < 1 || range > 51) return new Response("Not found", { status: 404 });
  const family = `QCF4_Warsh_${String(range).padStart(2, "0")}_W`;
  try {
    const response = await fetch(`https://fonts.quran.ws/bundles/warsh-glyphs-v4/font/${family}.ttf`, {
      next: { revalidate: 31536000 },
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error("font unavailable");
    return new Response(response.body, {
      headers: {
        "Content-Type": "font/ttf",
        "Cache-Control": "public, max-age=31536000, immutable",
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch {
    return new Response("Font unavailable", { status: 503 });
  }
}
