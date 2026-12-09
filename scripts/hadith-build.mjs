// Builds the hadith data the server reads. Runs before `next build` (npm prebuild) and by hand:
//
//   HADITH_DATA_TOKEN=... node scripts/hadith-build.mjs      download from the private data repo
//   HADITH_DUMP=/path/HadithTable.sql node scripts/hadith-build.mjs   use a local copy of the dump
//
// The sunnah.com snapshot is private: it is never committed and never served from /public. This
// script downloads it, checks the pinned size and sha256, and writes `.hadith-data/` (gitignored),
// which only the server routes read. With no token and no dump it prints a note and exits 0, so a
// build without the data still succeeds and the hadith pages say the data is not installed.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { isStrong } from "../src/lib/hadith-grade.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, ".hadith-data");
const OWNER = "AmirMostafa-eng";
const REPO = "saii-hadith-data";
const TAG = process.env.HADITH_DATA_TAG || "v2026-12-07";
const ASSET = "HadithTable.sql.gz";
const SHA256 = "1cbd4665949fe1902d2442f4164c547f646092d287ad65f3223cde879397dcb5";
const SIZE = 19570320;
const FORMAT = "format-2"; // bump when the files or the search index change shape

const COLUMNS = ["collection", "bookNumber", "babID", "englishBabNumber", "arabicBabNumber", "hadithNumber", "ourHadithNumber", "arabicURN", "arabicBabName", "arabicText", "arabicgrade1", "englishURN", "englishBabName", "englishText", "englishgrade1", "last_updated", "xrefs"];
const ESCAPES = { 0: "\0", "'": "'", '"': '"', b: "\b", n: "\n", r: "\r", t: "\t", Z: "\x1a", "\\": "\\" };
const INSERT = "INSERT INTO `HadithTable` VALUES";

function fail(message) {
  console.error("hadith-build: FAILED - " + message);
  process.exit(1);
}

async function download(token) {
  const headers = { Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "saii-hadith-build" };
  const release = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/releases/tags/${TAG}`, { headers: { ...headers, Accept: "application/vnd.github+json" } });
  if (!release.ok) fail(`GitHub answered ${release.status} for release ${TAG}`);
  const asset = (await release.json()).assets?.find((entry) => entry.name === ASSET);
  if (!asset) fail(`release ${TAG} has no ${ASSET}`);
  const redirect = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/releases/assets/${asset.id}`, { headers: { ...headers, Accept: "application/octet-stream" }, redirect: "manual" });
  const location = redirect.headers.get("location");
  if (!location) fail(`no download location for the asset (status ${redirect.status})`);
  // The pre-signed storage URL must not carry the token.
  const file = await fetch(location, { headers: { "User-Agent": "saii-hadith-build" } });
  if (!file.ok) fail(`download answered ${file.status}`);
  return Buffer.from(await file.arrayBuffer());
}

function verify(buffer) {
  const sha = createHash("sha256").update(buffer).digest("hex");
  if (buffer.length !== SIZE) fail(`size ${buffer.length} is not the pinned ${SIZE}`);
  if (sha !== SHA256) fail(`sha256 ${sha} is not the pinned ${SHA256}`);
}

// Rows out of the MySQL INSERT statements.
function* rows(sql) {
  let at = 0;
  const length = sql.length;
  while ((at = sql.indexOf(INSERT, at)) !== -1) {
    at += INSERT.length;
    for (;;) {
      while (at < length && " \n\r\t,".includes(sql[at])) at++;
      if (sql[at] !== "(") break;
      at++;
      const values = [];
      for (;;) {
        if (sql[at] === "'") {
          at++;
          let out = "";
          for (;;) {
            const stop = sql.slice(at).search(/['\\]/);
            if (stop === -1) fail("unterminated string in the dump");
            out += sql.slice(at, at + stop);
            at += stop;
            if (sql[at] === "\\") {
              out += ESCAPES[sql[at + 1]] ?? sql[at + 1];
              at += 2;
            } else if (sql[at + 1] === "'") {
              out += "'";
              at += 2;
            } else {
              at++;
              break;
            }
          }
          values.push(out);
        } else {
          const start = at;
          while (sql[at] !== "," && sql[at] !== ")") at++;
          const token = sql.slice(start, at).trim();
          values.push(token.toUpperCase() === "NULL" ? null : token);
        }
        if (sql[at] === ")") {
          at++;
          break;
        }
        if (sql[at] !== ",") fail("expected , or ) in the dump");
        at++;
      }
      if (values.length !== COLUMNS.length) fail(`row has ${values.length} values, expected ${COLUMNS.length}`);
      yield Object.fromEntries(COLUMNS.map((name, index) => [name, values[index]]));
    }
  }
}

const TAGS = /\[\/?[a-zA-Z]+(?:\s+[a-zA-Z_][a-zA-Z0-9_-]*="[^"]*")*\s*\]/g;
const GRADER = /^(.*?)\s*[-–—]\s*(?:رواه|أخرجه|خرجه|علق عليه|عند)\s*(.+)$/s;

function splitGrade(raw) {
  const grade = (raw || "").trim();
  if (!grade) return null;
  const match = GRADER.exec(grade);
  return match ? { grade: match[1].trim(), grader: match[2].trim() } : { grade, grader: null };
}

function gradeOf(row, map) {
  const raw = (row.arabicgrade1 || "").trim();
  if (raw.startsWith("[")) {
    try {
      const entries = JSON.parse(raw);
      if (Array.isArray(entries) && entries.length) {
        const best = entries.reduce((a, b) => ((b.priority || 0) > (a.priority || 0) ? b : a));
        return { grade: (best.grade || "").trim(), grader: (best.graded_by || "").trim() || null };
      }
    } catch {
      return { grade: raw, grader: null };
    }
  }
  if (raw) return splitGrade(raw);
  const mapped = map[(row.englishgrade1 || "").trim()];
  return mapped ? { grade: mapped.grade, grader: mapped.grader ?? null } : null;
}

// Same folding the Quran search uses (src/lib/arabic-search.ts), plus punctuation to spaces.
const MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF]/g;
export function normalizeArabic(value) {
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

function build(sql) {
  const map = JSON.parse(readFileSync(join(ROOT, "scripts", "hadith-grades.json"), "utf8"));
  const books = new Map();
  for (const row of rows(sql)) {
    const key = row.bookNumber.trim();
    const id = `${row.collection}/${key}`;
    if (!books.has(id)) books.set(id, { collection: row.collection, book: key, hadiths: [] });
    const grade = gradeOf(row, map);
    books.get(id).hadiths.push({
      n: row.hadithNumber.trim(),
      u: Number(row.arabicURN),
      c: row.arabicBabNumber?.trim() || null,
      cn: (row.arabicBabName || "").trim(),
      t: (row.arabicText || "").replace(TAGS, "").trim(),
      g: grade?.grade || null,
      r: grade?.grader || null,
    });
  }
  rmSync(OUT, { recursive: true, force: true });
  const collections = [];
  const index = [];
  let total = 0;
  for (const [id, book] of [...books].sort((a, b) => a[0].localeCompare(b[0], "en", { numeric: true }))) {
    let ci = collections.indexOf(book.collection);
    if (ci === -1) ci = collections.push(book.collection) - 1;
    mkdirSync(join(OUT, "books", book.collection), { recursive: true });
    writeFileSync(join(OUT, "books", id + ".json"), JSON.stringify(book.hadiths));
    book.hadiths.forEach((hadith, position) => {
      index.push([ci, book.book, position, normalizeArabic(hadith.cn), normalizeArabic(hadith.t), isStrong(hadith.g) ? 1 : 0]);
    });
    total += book.hadiths.length;
  }
  writeFileSync(join(OUT, "search.json"), JSON.stringify({ collections, rows: index }));
  writeFileSync(join(OUT, "READY"), `${SHA256}\n${FORMAT}\n${total}\n`);
  console.log(`hadith-build: ${total} hadith, ${books.size} books, ${collections.length} collections written to .hadith-data`);
}

const ready = existsSync(join(OUT, "READY")) && readFileSync(join(OUT, "READY"), "utf8").startsWith(`${SHA256}\n${FORMAT}\n`);
if (ready && !process.env.HADITH_FORCE) {
  console.log("hadith-build: .hadith-data is already built from the pinned snapshot");
} else if (process.env.HADITH_DUMP) {
  const file = readFileSync(process.env.HADITH_DUMP);
  const sql = process.env.HADITH_DUMP.endsWith(".gz") ? (verify(file), gunzipSync(file).toString("utf8")) : file.toString("utf8");
  build(sql);
} else if (process.env.HADITH_DATA_TOKEN) {
  const file = await download(process.env.HADITH_DATA_TOKEN);
  verify(file);
  build(gunzipSync(file).toString("utf8"));
} else {
  console.log("hadith-build: no HADITH_DATA_TOKEN and no HADITH_DUMP, so the hadith text is not installed. The hadith pages will say so.");
}
