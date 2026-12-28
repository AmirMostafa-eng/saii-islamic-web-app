export const revalidate = 31536000;

// The basmalah that opens a surah is not part of any ayah in the Warsh mushaf,
// and the page glyph fonts carry no separate glyph for it, so that one line is
// drawn with quranpedia's plain Warsh text face.
export async function GET() {
  try {
    const response = await fetch("https://api.quranpedia.net/fonts/uthmanic-warsh.woff2", {
      next: { revalidate: 31536000 },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error("font unavailable");
    return new Response(response.body, {
      headers: {
        "Content-Type": "font/woff2",
        "Cache-Control": "public, max-age=31536000, immutable",
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch {
    return new Response("Font unavailable", { status: 503 });
  }
}
