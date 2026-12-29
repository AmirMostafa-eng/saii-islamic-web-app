// Builds src/data/hadith-english.json: the English translation of every hadith
// this branch shows, matched against the sunnah.com snapshot and verified by the
// Arabic text. Run with the dump on disk:
//
//   DUMP=/path/HadithTable.sql node scripts/hadith-english.mjs
//
// See docs/hadith-english.md for the sources and the matching rules.
import { readFileSync, writeFileSync } from "node:fs";

const ROOT = process.env.REPO || process.cwd();
const COLUMNS = ["collection","bookNumber","babID","englishBabNumber","arabicBabNumber","hadithNumber","ourHadithNumber","arabicURN","arabicBabName","arabicText","arabicgrade1","englishURN","englishBabName","englishText","englishgrade1","last_updated","xrefs"];
const ESCAPES = { 0: "\0", "'": "'", '"': '"', b: "\b", n: "\n", r: "\r", t: "\t", Z: "\x1a", "\\": "\\" };
const INSERT = "INSERT INTO `HadithTable` VALUES";
const sql = readFileSync(process.env.DUMP || "/tmp/hadith.sql", "utf8");

function* rows() {
  let at = 0;
  while ((at = sql.indexOf(INSERT, at)) !== -1) {
    at += INSERT.length;
    for (;;) {
      while (at < sql.length && " \n\r\t,".includes(sql[at])) at++;
      if (sql[at] !== "(") break;
      at++;
      const values = [];
      for (;;) {
        if (sql[at] === "'") {
          at++;
          let out = "";
          for (;;) {
            const stop = sql.slice(at).search(/['\\]/);
            if (stop === -1) throw new Error("unterminated");
            out += sql.slice(at, at + stop);
            at += stop;
            if (sql[at] === "\\") { out += ESCAPES[sql[at + 1]] ?? sql[at + 1]; at += 2; }
            else if (sql[at + 1] === "'") { out += "'"; at += 2; }
            else { at++; break; }
          }
          values.push(out);
        } else {
          const start = at;
          while (sql[at] !== "," && sql[at] !== ")") at++;
          const token = sql.slice(start, at).trim();
          values.push(token.toUpperCase() === "NULL" ? null : token);
        }
        if (sql[at] === ")") { at++; break; }
        if (sql[at] !== ",") throw new Error("expected , or )");
        at++;
      }
      yield Object.fromEntries(COLUMNS.map((n, i) => [n, values[i]]));
    }
  }
}

// our Arabic, folded: no diacritics, no tatweel, no punctuation, single spaces
const fold = (value) =>
  (value || "")
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u06DE\u06E9]/g, "")
    .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
    .replace(/[^\u0621-\u064A0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const stripHtml = (value) => (value || "")
  .replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/\s+/g, " ")
  .trim();

const digits = (value) => (value || "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));

// our seerah records open with the printed number ("٢٥٠٢ - حدثنا…"); the dump's
// arabicText starts at the chain, so the number is dropped before comparing
const withoutNumber = (value) => (value || "").replace(/^\s*[٠-٩0-9]+\s*[-–—:]?\s*/, "");

// Every hadith the branch shows, with the Arabic we already carry.
const wanted = new Map(); // key -> { collection, number, suffix, arabic, sources:Set }
function want(collection, number, arabic, source) {
  const match = String(number).trim().match(/^(\d+)([a-z]*)$/i);
  if (!match) return;
  const key = `${collection}:${match[1]}${match[2] ? match[2].toLowerCase() : ""}`;
  const entry = wanted.get(key) ?? { collection, number: match[1], suffix: (match[2] || "").toLowerCase(), arabic: [], sources: new Set() };
  entry.arabic.push(fold(withoutNumber(arabic)));
  entry.sources.add(source);
  wanted.set(key, entry);
}

const advice = readFileSync(`${ROOT}/src/lib/sunnah-advice.ts`, "utf8");
for (const block of advice.matchAll(/text:\s*"([^"]+)"[\s\S]{0,400}?url:\s*"https:\/\/sunnah\.com\/([a-z]+):([0-9a-z]+)"/g)) {
  want(block[2], block[3], block[1], "sunnah-advice");
}
const prayers = readFileSync(`${ROOT}/src/lib/sunnah-prayers.ts`, "utf8");
for (const block of prayers.matchAll(/text:\s*"([^"]+)"[\s\S]{0,400}?url:\s*"https:\/\/sunnah\.com\/([a-z]+):([0-9a-z]+)"/g)) {
  want(block[2], block[3], block[1], "sunnah-prayers");
}
const seerah = JSON.parse(readFileSync(`${ROOT}/src/data/seerah-sahihayn.json`, "utf8"));
for (const record of seerah) {
  want(record.collection_key, digits(record.number), record.text, "seerah-sahihayn");
}

const byNumber = new Map();
for (const row of rows()) {
  const suffix = (row.ourHadithNumber || "").toLowerCase();
  const key = `${row.collection}:${row.hadithNumber}${/^[a-z]$/.test(suffix) ? suffix : ""}`;
  const list = byNumber.get(key) ?? [];
  list.push(row);
  byNumber.set(key, list);
}

const out = {};
const report = { matched: 0, empty: 0, unresolved: 0, ambiguous: 0, perCollection: {} };
const note = (collection, field) => {
  const entry = report.perCollection[collection] ?? { matched: 0, empty: 0, unresolved: 0, ambiguous: 0 };
  entry[field] += 1;
  report.perCollection[collection] = entry;
};

const byCollection = new Map();
for (const row of rows()) {
  const list = byCollection.get(row.collection) ?? [];
  list.push({ number: row.hadithNumber, suffix: (row.ourHadithNumber || "").toLowerCase(), arabic: fold(row.arabicText), english: stripHtml(row.englishText) });
  byCollection.set(row.collection, list);
}

const matches = (entry, row, length = 90) =>
  entry.arabic.some((needle) => needle.length > 20 && row.arabic.includes(needle.slice(0, length)));

const pick = (entry) => {
  const rows = byCollection.get(entry.collection) ?? [];
  // 1. the same number, suffix included when we have one, then the number alone
  const sameNumber = rows.filter((row) => row.number === entry.number && (!entry.suffix || row.suffix === entry.suffix));
  const wider = sameNumber.length ? sameNumber : rows.filter((row) => row.number === entry.number);
  let verified = wider.filter((row) => matches(entry, row));
  // 2. nothing at that number: look for the Arabic itself in the whole
  //    collection, shortening the opening words only when the long run misses
  let how = "number";
  if (verified.length === 0) {
    how = "arabic";
    for (const length of [90, 60, 40]) {
      verified = rows.filter((row) => matches(entry, row, length));
      if (verified.length) break;
    }
    // some records differ at the opening of the chain but agree on the wording
    // at the end, so the tail is tried last
    if (verified.length === 0) verified = rows.filter((row) => entry.arabic.some((needle) => needle.length > 60 && row.arabic.includes(needle.slice(-60))));
  }
  if (verified.length === 0) return { status: "unresolved" };
  const english = [...new Set(verified.map((row) => row.english).filter(Boolean))];
  if (english.length === 0) return { status: "empty" };
  if (english.length > 1) return { status: "ambiguous" };
  return { status: "matched", english: english[0], how };
};

for (const [key, entry] of wanted) {
  const result = pick(entry);
  if (result.status === "matched") {
    out[key] = result.english;
    report.matched += 1;
    note(entry.collection, "matched");
    if (result.how === "arabic") report.byArabic = (report.byArabic ?? 0) + 1;
  } else {
    report[result.status] += 1;
    note(entry.collection, result.status);
  }
}

writeFileSync(`${ROOT}/src/data/hadith-english.json`, JSON.stringify(out, null, 2) + "\n");
console.log("wanted", wanted.size, JSON.stringify(report, null, 1));
for (const [key, entry] of wanted) { const status = pick(entry).status; if (status !== "matched") console.log(status.toUpperCase(), key, [...entry.sources].join(",")); }
console.log("unmatched keys", [...wanted.keys()].filter((k) => !(k in out)).join(" "));
