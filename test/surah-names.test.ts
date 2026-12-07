import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { surahNames } from "../src/lib/surah-names";

const fromReader = JSON.parse(readFileSync("public/data/surahs.json", "utf8")) as Array<{ number: number; name_arabic: string }>;

// The same expression the last-read card uses at home-dashboard.tsx.
const title = (surah: number, ayah: number) => `سورة ${surahNames[surah] ?? `رقم ${surah}`} · الآية ${ayah}`;

describe("last-read card surah names", () => {
  it("resolves all 114 surahs to the names the reader loads", () => {
    expect(fromReader).toHaveLength(114);
    expect(Object.keys(surahNames)).toHaveLength(114);
    for (const surah of fromReader) expect(surahNames[surah.number]).toBe(surah.name_arabic);
  });

  it("keeps the six names the card used to hardcode", () => {
    expect(surahNames[1]).toBe("الفاتحة");
    expect(surahNames[2]).toBe("البقرة");
    expect(surahNames[18]).toBe("الكهف");
    expect(surahNames[36]).toBe("يس");
    expect(surahNames[55]).toBe("الرحمن");
    expect(surahNames[67]).toBe("الملك");
  });

  it("builds a real title for every surah instead of falling back to a number", () => {
    for (let surah = 1; surah <= 114; surah += 1) {
      const value = title(surah, 1);
      expect(value.startsWith("سورة ")).toBe(true);
      expect(value).not.toContain("رقم");
    }
    expect(title(3, 7)).toBe("سورة آل عمران · الآية 7");
    expect(title(114, 6)).toBe("سورة الناس · الآية 6");
  });
});
