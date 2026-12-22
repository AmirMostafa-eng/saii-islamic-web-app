import { describe, expect, it } from "vitest";
import { pagesFromSnapshot, verseKeyFromId } from "../src/lib/offline/content-sync";

// Records copied from a real mushafs:1 snapshot fetched through the Content Sync
// API (prelive, 2026-12-22). The snapshot numbers words by verse_id and carries
// the QPC Hafs glyph in "text"; the reader needs surah:ayah and code_v2.
const records: Record<string, unknown>[] = [
  { id: 1, resource_content_id: null, name: "QCF V2", pages_count: 604, lines_per_page: 15, default_font_name: "v2", record_type: "mushaf" },
  { id: 605, mushaf_id: 1, page_number: 1, first_verse_id: 1, last_verse_id: 7, first_word_id: 1, last_word_id: 8420, verses_count: 7, verse_mapping: { "1": "1-7" }, record_type: "mushaf_page" },
  { id: 529417, mushaf_id: 1, word_id: 1, verse_id: 1, text: "ﱁ", char_type_id: 1, char_type_name: "word", page_number: 1, line_number: 2, position_in_verse: 1, position_in_line: 1, position_in_page: 1, record_type: "mushaf_word" },
  { id: 529418, mushaf_id: 1, word_id: 2, verse_id: 1, text: "ﱂ", char_type_id: 1, char_type_name: "word", page_number: 1, line_number: 2, position_in_verse: 2, position_in_line: 2, position_in_page: 2, record_type: "mushaf_word" },
  { id: 529453, mushaf_id: 1, word_id: 11, verse_id: 8, text: "ﱁ", char_type_id: 1, char_type_name: "word", page_number: 2, line_number: 3, position_in_verse: 1, position_in_line: 1, position_in_page: 1, record_type: "mushaf_word" },
  { id: 529454, mushaf_id: 1, word_id: 12, verse_id: 8, text: "ﱂ", char_type_id: 3, char_type_name: "end", page_number: 2, line_number: 3, position_in_verse: 2, position_in_line: 2, position_in_page: 2, record_type: "mushaf_word" },
];

describe("live snapshot shape", () => {
  it("maps verse ids to surah:ayah", () => {
    expect(verseKeyFromId(1)).toBe("1:1");
    expect(verseKeyFromId(7)).toBe("1:7");
    expect(verseKeyFromId(8)).toBe("2:1");
    expect(verseKeyFromId(6236)).toBe("114:6");
    expect(verseKeyFromId(6237)).toBe(null);
  });

  it("builds pages from the snapshot's own fields", () => {
    const pages = pagesFromSnapshot(records);
    expect([...pages.keys()]).toEqual([1, 2]);
    const first = pages.get(1);
    expect(first?.verses?.[0]?.verse_key).toBe("1:1");
    expect(first?.verses?.[0]?.words?.[0]).toMatchObject({ verse_key: "1:1", code_v2: "ﱁ", line_number: 2, char_type_name: "word" });
    // The next page starts at 2:1, and the ayah marker survives as char_type_name.
    expect(pages.get(2)?.verses?.[0]?.verse_key).toBe("2:1");
    expect(pages.get(2)?.verses?.[0]?.words?.[1]?.char_type_name).toBe("end");
  });

  it("ignores the mushaf metadata and page rows", () => {
    expect(pagesFromSnapshot(records.slice(0, 2)).size).toBe(0);
  });
});
