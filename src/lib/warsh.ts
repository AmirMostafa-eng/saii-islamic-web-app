// Shared, DOM-free pieces of the Warsh reading mode. The reader renders what
// these return; keeping them here lets the data and the numbering be tested
// without a browser.

export const WARSH_TOTAL_PAGES = 604;
export const WARSH_FONT_RANGES = 51;

export type WarshAyah = { k: string; f: number; x: string; t: string; b?: string };
export type WarshPage = { p: number; a: WarshAyah[] };

// The page glyph set is 51 range fonts, named QCF4_Warsh_01_W … QCF4_Warsh_51_W.
export function warshFamily(range: number) {
  return `QCF4_Warsh_${String(range).padStart(2, "0")}_W`;
}

export const warshFontUrl = (range: number) => `/api/fonts/warsh/${range}`;

export const warshPageFile = (page: number) => `/data/warsh/pages/${String(page).padStart(3, "0")}.json`;

export const warshAudioUrl = (recitationId: string, verseKey: string) => {
  const [surah, ayah] = verseKey.split(":").map(Number);
  return `https://files.quranpedia.net/recitations/${recitationId}/${String(surah).padStart(3, "0")}${String(ayah).padStart(3, "0")}.mp3`;
};

// Each ayah is one string of pre-shaped word glyphs whose last glyph is the
// ayah-number mark, so the mark can be drawn on its own as the menu's target.
export function splitAyah(entry: Pick<WarshAyah, "x">) {
  const glyphs = Array.from(entry.x);
  const mark = glyphs.pop() ?? "";
  return { words: glyphs.join(" "), mark };
}

// pageStarts[n] is the first ayah of page n + 1, in Warsh's own numbering.
export function warshPageOfVerse(pageStarts: readonly string[], verseKey: string) {
  const [surah, ayah] = verseKey.split(":").map(Number);
  let low = 0;
  let high = pageStarts.length - 1;
  let found = 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const [markSurah, markAyah] = pageStarts[mid].split(":").map(Number);
    if (markSurah < surah || (markSurah === surah && markAyah <= ayah)) { found = mid + 1; low = mid + 1; }
    else high = mid - 1;
  }
  return found;
}
