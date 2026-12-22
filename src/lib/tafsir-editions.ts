// The tafsir editions the app offers, mapped to the slugs the source uses.
export const TAFSIR_EDITIONS: Record<string, string> = {
  muyassar: "ar-tafsir-muyassar",
  saadi: "ar-tafsir-as-saadi",
  ibnKathir: "ar-tafsir-ibn-kathir",
  tabari: "ar-tafsir-al-tabari",
};

export const TAFSIR_SOURCE = "https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir";

export function tafsirSlug(edition: string) {
  return TAFSIR_EDITIONS[edition] ?? null;
}
