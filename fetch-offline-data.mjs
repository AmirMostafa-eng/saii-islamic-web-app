import fs from "node:fs/promises";
const wordFields = ["verse_key","surah_number","ayah_number","code_v2","text_uthmani","line_number","char_type_name","juz_number","hizb_number","sajdah_number"];
const verseFields = ["verse_key","verse_number","page_number","juz_number","hizb_number","sajdah_number"];
const pick = (src, fields) => Object.fromEntries(fields.filter((f) => src[f] !== undefined).map((f) => [f, src[f]]));
const project = (payload) => ({
  verses: (payload.verses ?? []).map((v) => ({ ...pick(v, verseFields), words: (v.words ?? []).map((w) => pick(w, wordFields)) })),
});
async function pool(items, limit, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: limit }, async () => {
    while (queue.length) {
      const item = queue.shift();
      try { await work(item); } catch (error) { console.log("fail", item, String(error).slice(0, 80)); }
    }
  }));
}
const pages = Array.from({ length: 604 }, (_, i) => i + 1);
await fs.mkdir("public/quran-pages", { recursive: true });
await fs.mkdir("public/fonts/qcf-v2", { recursive: true });
await pool(pages, 12, async (n) => {
  const res = await fetch(`https://api.qurancdn.com/api/qdc/verses/by_page/${n}?words=true&word_fields=code_v2%2Ctext_uthmani&per_page=all`);
  if (!res.ok) throw new Error(String(res.status));
  await fs.writeFile(`public/quran-pages/${n}.json`, JSON.stringify({ source: "quran-foundation", ...project(await res.json()) }));
});
await pool(pages, 12, async (n) => {
  const res = await fetch(`https://verses.quran.foundation/fonts/quran/hafs/v2/woff2/p${n}.woff2`);
  if (!res.ok) throw new Error(String(res.status));
  await fs.writeFile(`public/fonts/qcf-v2/p${n}.woff2`, Buffer.from(await res.arrayBuffer()));
});
