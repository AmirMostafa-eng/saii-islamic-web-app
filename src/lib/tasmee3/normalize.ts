import { normalizeArabic } from "../arabic-search";

export function normalizeTasmee3(value: string): string {
  return normalizeArabic(value)
    .replace(/[ٰٖٗ٘ٙٚٛٝٞۖۗۘۙۚۛۜ۟۠ۡۢ]/g, "")
    .replace(/[ىی]/g, "ي")
    .replace(/ۀ/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/اا+/g, "ا")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizedWords(value: string): string[] {
  return normalizeTasmee3(value).split(" ").filter(Boolean);
}

