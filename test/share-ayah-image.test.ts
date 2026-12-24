import { describe, expect, it } from "vitest";
import {
  SHARE_AYAH_SIZES,
  ayahReferenceLabel,
  fitAyahFontSize,
  shareAyahFileName,
  wrapAyahText,
} from "../src/lib/share-ayah-image";

describe("share ayah image sizes", () => {
  it("defaults to a 1080x1350 post with a 1080x1920 story option", () => {
    expect(SHARE_AYAH_SIZES.post).toMatchObject({ width: 1080, height: 1350 });
    expect(SHARE_AYAH_SIZES.story).toMatchObject({ width: 1080, height: 1920 });
  });
});

describe("ayah reference label", () => {
  it("adds the سورة prefix and Arabic-Indic ayah number", () => {
    expect(ayahReferenceLabel("البقرة", 255)).toBe("سورة البقرة · الآية ٢٥٥");
  });

  it("does not double the prefix when the name already carries it", () => {
    expect(ayahReferenceLabel("سورة الكهف", 10)).toBe("سورة الكهف · الآية ١٠");
  });
});

describe("share ayah file name", () => {
  it("carries surah, ayah and size", () => {
    expect(shareAyahFileName(2, 255, "post")).toBe("saii-ayah-2-255-post.png");
    expect(shareAyahFileName(18, 10, "story")).toBe("saii-ayah-18-10-story.png");
  });
});

// Fixed-pitch fake measure: every character is half the font size wide.
const measureAt = (value: string, fontSize: number) => value.length * fontSize * 0.5;

describe("ayah text wrapping and fitting", () => {
  it("wraps on word boundaries within the max width", () => {
    const lines = wrapAyahText("one two three four", 45, (value) => measureAt(value, 10));
    expect(lines).toEqual(["one two", "three", "four"]);
    for (const line of lines) expect(measureAt(line, 10)).toBeLessThanOrEqual(45);
  });

  it("keeps a short ayah at the maximum size", () => {
    const { fontSize, lines } = fitAyahFontSize("قُلْ هُوَ ٱللَّهُ أَحَدٌ", 860, 800, measureAt);
    expect(fontSize).toBe(68);
    expect(lines).toHaveLength(1);
  });

  it("shrinks a long ayah until the wrapped block fits the height", () => {
    const longAyah = Array.from({ length: 60 }, () => "كلمة").join(" ");
    const { fontSize, lines } = fitAyahFontSize(longAyah, 860, 800, measureAt);
    expect(fontSize).toBeLessThan(68);
    expect(lines.length * fontSize * 2).toBeLessThanOrEqual(800);
    expect(lines.join(" ")).toBe(longAyah);
  });

  it("never goes below the minimum size, even for the longest ayah", () => {
    const longest = Array.from({ length: 400 }, () => "كلمة").join(" ");
    const { fontSize } = fitAyahFontSize(longest, 860, 800, measureAt);
    expect(fontSize).toBe(22);
  });
});
