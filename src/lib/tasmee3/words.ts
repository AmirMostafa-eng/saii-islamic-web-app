export type Tasmee3Word = {
  surah: number;
  ayah: number;
  wordIndex: number;
  text: string;
  verseKey: string;
};

type ApiWord = {
  surah_number?: number;
  ayah_number?: number;
  verse_key?: string;
  text_uthmani?: string;
  char_type_name?: string;
};

type ApiPayload = {
  verses?: Array<{ verse_key?: string; verse_number?: number; words?: ApiWord[] }>;
  data?: { words?: ApiWord[] };
};

export function flattenWords(payload: ApiPayload): ApiWord[] {
  if (payload.verses) {
    return payload.verses.flatMap((verse) =>
      (verse.words ?? []).map((word) => ({
        ...word,
        verse_key: word.verse_key ?? verse.verse_key,
        ayah_number: word.ayah_number ?? verse.verse_number,
        surah_number: word.surah_number ?? (verse.verse_key ? Number(verse.verse_key.split(":")[0]) : undefined),
      })),
    );
  }
  return payload.data?.words ?? [];
}

export function buildExpectedWords(payload: ApiPayload): Tasmee3Word[] {
  let wordIndex = 0;
  const result: Tasmee3Word[] = [];
  let previousVerse = "";
  for (const word of flattenWords(payload)) {
    if (word.char_type_name !== "word") continue;
    const verseKey = word.verse_key ?? "";
    if (!verseKey) continue;
    if (verseKey !== previousVerse) {
      previousVerse = verseKey;
      wordIndex = 0;
    }
    const [surah, ayah] = verseKey.split(":").map(Number);
    result.push({
      surah: word.surah_number ?? surah,
      ayah: word.ayah_number ?? ayah,
      wordIndex,
      text: word.text_uthmani ?? "",
      verseKey,
    });
    wordIndex += 1;
  }
  return result;
}

export async function buildExpectedWordsWithFallback(payload: ApiPayload): Promise<Tasmee3Word[]> {
  const result = buildExpectedWords(payload);
  const missing = result.filter((word) => !word.text.trim());
  if (!missing.length) return result;
  const response = await fetch("/data/quran-uthmani.json", { cache: "force-cache" });
  if (!response.ok) throw new Error("تعذر تحميل نص الاحتياط للقرآن");
  const snapshot = await response.json() as { quran: Array<{ chapter: number; verse: number; text: string }> };
  const fallback = new Map(snapshot.quran.map((verse) => [`${verse.chapter}:${verse.verse}`, verse.text.split(/\s+/).filter(Boolean)]));
  for (const word of missing) {
    word.text = fallback.get(word.verseKey)?.[word.wordIndex] ?? "";
  }
  for (const verseKey of new Set(result.map((word) => word.verseKey))) {
    const apiCount = result.filter((word) => word.verseKey === verseKey).length;
    const fallbackCount = fallback.get(verseKey)?.length ?? 0;
    if (apiCount !== fallbackCount) console.warn("tasmee3: word-count mismatch", { verseKey, apiCount, fallbackCount });
  }
  return result;
}

