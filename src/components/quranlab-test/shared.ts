// Shared pieces of the temporary recitation test page: the passage text and the
// word indexing both engines report against.

export const VERSE_API = "https://api.qurancdn.com/api/qdc/verses/by_key";

export type PassageAyah = { ayah: number; words: string[] };
export type PassageWord = { ayah: number; word: number; text: string; index: number };

export async function fetchPassage(surah: number, from: number, to: number): Promise<PassageAyah[]> {
  const ayahs: PassageAyah[] = [];
  for (let ayah = from; ayah <= to; ayah += 1) {
    const response = await fetch(`${VERSE_API}/${surah}:${ayah}?words=true&word_fields=text_uthmani`, {
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error(`verse ${surah}:${ayah} ${response.status}`);
    const payload = (await response.json()) as {
      verse?: { words?: Array<{ char_type_name?: string; text_uthmani?: string; text?: string }> };
    };
    const words = (payload.verse?.words ?? [])
      .filter((word) => word.char_type_name !== "end")
      .map((word) => word.text_uthmani ?? word.text ?? "");
    ayahs.push({ ayah, words });
  }
  return ayahs;
}

export function flattenPassage(passage: PassageAyah[]): PassageWord[] {
  const flat: PassageWord[] = [];
  for (const ayah of passage) {
    ayah.words.forEach((text, position) => {
      flat.push({ ayah: ayah.ayah, word: position + 1, text, index: flat.length });
    });
  }
  return flat;
}

/** The index of an ayah's word in the flattened passage, or -1 when it is outside it. */
export function indexOfWord(words: PassageWord[], ayah: number, word: number): number {
  const found = words.find((item) => item.ayah === ayah && item.word === word);
  return found ? found.index : -1;
}

export function megabytes(bytes: number): string {
  return (bytes / 1048576).toFixed(1);
}

export function seconds(ms: number): string {
  return (ms / 1000).toFixed(1);
}
