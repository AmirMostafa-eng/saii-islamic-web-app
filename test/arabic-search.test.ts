import { describe, expect, it } from "vitest";
import { normalizeArabic } from "../src/lib/arabic-search";

describe("Arabic Quran search normalization", () => {
  it("matches الرحمن with common orthographic forms and full tashkeel", () => {
    const expected = normalizeArabic("الرحمن");
    expect(normalizeArabic("الرَّحْمَٰنِ")).toBe(expected);
    expect(normalizeArabic("الرحمان")).toBe(expected);
  });

  it("removes tatweel, tashkeel, and small Quranic marks", () => {
    expect(normalizeArabic("ٱلـرَّحْمَٰنِ۞")).toBe(normalizeArabic("الرحمن"));
  });

  it("unifies alef, hamza seats, and final ya forms", () => {
    expect(normalizeArabic("إِلَىٰ")).toBe(normalizeArabic("الى"));
    expect(normalizeArabic("مؤمنون")).toBe(normalizeArabic("مءمنون"));
    expect(normalizeArabic("هدى")).toBe(normalizeArabic("هدي"));
  });
});
