// Words the mushaf reader colours red: every word the Quranic Arabic Corpus marks as referring to Allah.
//
// The forms below come from the corpus morphology annotation (v0.4, Kais Dukes, University of Leeds):
// each word whose lemma is الله or رب or الرحمن, spelled the way the Uthmani text spells it, with the
// particles that attach to it in front (والله، فالله، بالله، لله، تالله، وربك، فوربك، بربهم ...). Only this
// short list of surface forms is shipped; the corpus itself and its annotation are not, because the corpus
// is GPL and licensed for non-commercial research use only.
//
// A form is listed only when every occurrence of it in the Uthmani text is such a word, so look-alikes stay
// black: ربا (usury) and يربو (to grow) are deliberately absent. Add or drop a line here and the reader follows.
const forms = [
  // الله and the particles attached to it
  "الله",
  "والله",
  "بالله",
  "لله",
  "ولله",
  "تالله",
  "فالله",
  "فلله",
  "ابالله",
  "وتالله",
  // رب and the particles and possessives attached to it
  "ربك",
  "رب",
  "ربهم",
  "ربنا",
  "ربكم",
  "ربي",
  "ربه",
  "ربكما",
  "وربك",
  "وربكم",
  "بربهم",
  "برب",
  "ورب",
  "ربها",
  "بربك",
  "بربكم",
  "لربهم",
  "بربي",
  "لرب",
  "ربهما",
  "وربنا",
  "وربي",
  "بربنا",
  "فوربك",
  "لربك",
  "لربه",
  "لربها",
  "يرب",
  "الربك",
  "بربه",
  "فربكم",
  "فورب",
  "لربكم",
  "ولربك",
  // الرحمن
  "الرحمن",
  "للرحمن",
  "بالرحمن",
];

const names = new Set(forms);

// Harakat, tanween, shadda, sukun, the superscript alef, tatweel and the small waqf marks.
const marks = /[\u0610-\u061A\u064B-\u065F\u0670\u0640\u06D6-\u06ED]/g;

/** The word without its diacritics, with the alef forms folded to a bare alef and the alef maqsura to ya. */
export function bareWord(text: string) {
  return text
    .replace(marks, "")
    .replace(/[\u0622\u0623\u0625\u0671]/g, "\u0627")
    .replace(/\u0649/g, "\u064A")
    .replace(/[^\u0621-\u064A]/g, "");
}

/** True only when the whole word is one of the listed forms, never when it merely contains one. */
export function isAllahName(text: string) {
  return names.has(bareWord(text));
}
