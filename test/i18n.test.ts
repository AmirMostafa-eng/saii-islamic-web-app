import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dictionaries, dirForLocale, formatMessage, isLocale } from "../src/lib/i18n";
import { surahName, surahNamesEn } from "../src/lib/surah-names";

const fromReader = JSON.parse(readFileSync("public/data/surahs.json", "utf8")) as Array<{
  number: number;
  name_english: string;
}>;

function keysOf(value: unknown, prefix = ""): string[] {
  if (!value || typeof value !== "object") return [prefix];
  return Object.entries(value).flatMap(([key, child]) =>
    keysOf(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe("i18n dictionary", () => {
  it("has exactly the same keys in Arabic and English", () => {
    expect(keysOf(dictionaries.en).sort()).toEqual(keysOf(dictionaries.ar).sort());
  });

  it("has no empty strings in either language", () => {
    for (const dictionary of Object.values(dictionaries)) {
      for (const key of keysOf(dictionary)) {
        const value = key.split(".").reduce<unknown>(
          (node, part) => (node as Record<string, unknown>)[part],
          dictionary,
        );
        expect(typeof value, key).toBe("string");
        expect((value as string).trim(), key).not.toBe("");
      }
    }
  });

  it("maps locales to directions and rejects unknown locales", () => {
    expect(dirForLocale("ar")).toBe("rtl");
    expect(dirForLocale("en")).toBe("ltr");
    expect(isLocale("ar")).toBe(true);
    expect(isLocale("en")).toBe(true);
    expect(isLocale("fr")).toBe(false);
    expect(isLocale(null)).toBe(false);
  });

  it("fills template placeholders and leaves unknown ones alone", () => {
    expect(formatMessage(dictionaries.en.home.surahPageAyah, { name: "Al-Kahf", page: 293, ayah: 1 }))
      .toBe("Surah Al-Kahf · Page 293 · Ayah 1");
    expect(formatMessage("{missing}", {})).toBe("{missing}");
  });
});

describe("English surah names", () => {
  it("matches name_english in public/data/surahs.json for all 114 surahs", () => {
    expect(fromReader).toHaveLength(114);
    expect(Object.keys(surahNamesEn)).toHaveLength(114);
    for (const surah of fromReader) expect(surahNamesEn[surah.number]).toBe(surah.name_english);
  });

  it("picks the name for the locale", () => {
    expect(surahName(1, "ar")).toBe("الفاتحة");
    expect(surahName(1, "en")).toBe("Al-Fatihah");
    expect(surahName(114, "en")).toBe("An-Nas");
    expect(surahName(115, "en")).toBeUndefined();
  });
});
