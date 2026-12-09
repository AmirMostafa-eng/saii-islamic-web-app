// Server-only reader for the private sunnah.com snapshot built by scripts/hadith-build.mjs into
// `.hadith-data/`. Nothing here is imported by client components: the phone only receives the HTML
// of the page it asked for.
import "server-only";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import meta from "../../public/data/hadith.json";

export type Hadith = {
  n: string; // hadith number as sunnah.com prints it
  u: number;
  c: string | null; // chapter number
  cn: string; // chapter name
  t: string;
  g: string | null; // grade
  r: string | null; // who graded it
};

export type CollectionMeta = (typeof meta.collections)[number];

export const PAGE_SIZE = 20;
const DATA = join(process.cwd(), ".hadith-data");

export const collections: CollectionMeta[] = meta.collections;

export function findCollection(name: string): CollectionMeta | undefined {
  return collections.find((collection) => collection.name === name);
}

export function hadithInstalled(): boolean {
  return existsSync(join(DATA, "READY"));
}

// sunnah.com spells the Forty Hadith of al-Nawawi "nawawi40"; every other slug is the same.
export function sunnahUrl(collection: string, number: string): string {
  const slug = collection === "forty" ? "nawawi40" : collection;
  return `https://sunnah.com/${slug}:${encodeURIComponent(number)}`;
}

const bookCache = new Map<string, Hadith[]>();

export function loadBook(collection: string, book: string): Hadith[] | null {
  const meta = findCollection(collection);
  if (!meta || !meta.books.some((entry) => entry.number === book) || !/^[A-Za-z0-9-]+$/.test(book)) return null;
  const key = `${collection}/${book}`;
  const cached = bookCache.get(key);
  if (cached) return cached;
  const path = join(DATA, "books", collection, `${book}.json`);
  if (!existsSync(path)) return null;
  const rows = JSON.parse(readFileSync(path, "utf8")) as Hadith[];
  if (bookCache.size > 40) bookCache.clear();
  bookCache.set(key, rows);
  return rows;
}

export type GradeKind = "sahih" | "hasan" | "daif" | "other" | "none";

export function gradeKind(grade: string | null): GradeKind {
  if (!grade) return "none";
  if (/ضعيف|موضوع|منكر|شاذ|باطل/.test(grade)) return "daif";
  if (/صحيح/.test(grade)) return "sahih";
  if (/حسن/.test(grade)) return "hasan";
  return "other";
}

export function isSahihOrHasan(hadith: Hadith): boolean {
  const kind = gradeKind(hadith.g);
  return kind === "sahih" || kind === "hasan";
}

// ---- search -------------------------------------------------------------------------------

type SearchFile = { collections: string[]; rows: [number, string, number, string, string, number][] };
let searchIndex: SearchFile | null = null;

function loadIndex(): SearchFile | null {
  if (searchIndex) return searchIndex;
  const path = join(DATA, "search.json");
  if (!existsSync(path)) return null;
  searchIndex = JSON.parse(readFileSync(path, "utf8")) as SearchFile;
  return searchIndex;
}

// Same folding as the build script and src/lib/arabic-search.ts: no tashkeel, one alef, one yaa,
// ة as ه, hamza carriers as ء, punctuation as spaces.
const MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF]/g;
export function normalizeArabic(value: string): string {
  return value
    .normalize("NFKC")
    .replace(MARKS, "")
    .replace(/[\u0640\u200C\u200D]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/[ؤئ]/g, "ء")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// The leading "ال" is dropped from longer words so "الصلاة" also finds "صلاة" and "وصلاة".
export function queryTokens(query: string): string[] {
  return normalizeArabic(query)
    .split(" ")
    .filter(Boolean)
    .slice(0, 8)
    .map((token) => (token.length > 4 && token.startsWith("ال") ? token.slice(2) : token));
}

export type SearchHit = { collection: string; book: string; hadith: Hadith; score: number };
export type SearchResult = { total: number; hits: SearchHit[]; ms: number; perCollection: Record<string, number> };

export function search(query: string, options: { collection?: string; sahihOnly?: boolean; page: number }): SearchResult | null {
  const index = loadIndex();
  if (!index) return null;
  const started = performance.now();
  const tokens = queryTokens(query);
  const phrase = normalizeArabic(query);
  const wanted = options.collection ? index.collections.indexOf(options.collection) : -1;
  const perCollection: Record<string, number> = {};
  const matches: [number, number][] = []; // [row, score]
  if (tokens.length) {
    index.rows.forEach((row, at) => {
      const [, , , chapter, text] = row;
      let score = 0;
      for (const token of tokens) {
        const inChapter = chapter.includes(token);
        const inText = text.includes(token);
        if (!inChapter && !inText) return;
        score += (inChapter ? 3 : 0) + (inText ? 1 : 0);
      }
      if (tokens.length > 1) {
        if (chapter.includes(phrase)) score += 6;
        if (text.includes(phrase)) score += 4;
      }
      matches.push([at, score]);
    });
  }
  // Counts per collection come before the collection filter so the chips can show them.
  for (const [at] of matches) {
    const name = index.collections[index.rows[at][0]];
    perCollection[name] = (perCollection[name] ?? 0) + 1;
  }
  const scoped = wanted === -1 ? matches : matches.filter(([at]) => index.rows[at][0] === wanted);
  // Best score first, then the collections in their usual order, then book and hadith order.
  scoped.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const pool = options.sahihOnly ? scoped.filter(([at]) => index.rows[at][5] === 1) : scoped;
  const slice = pool.slice((options.page - 1) * PAGE_SIZE, options.page * PAGE_SIZE);
  const hits: SearchHit[] = [];
  for (const [at, score] of slice) {
    const [ci, book, position] = index.rows[at];
    const collection = index.collections[ci];
    const hadith = loadBook(collection, book)?.[position];
    if (hadith) hits.push({ collection, book, hadith, score });
  }
  return { total: pool.length, hits, ms: Math.round(performance.now() - started), perCollection };
}
