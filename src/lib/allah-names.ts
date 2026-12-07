// Words the mushaf reader colours red.
//
// Three kinds of evidence sit in this file, and each block says which one it is.
//
// 1. الله and رب — Quranic Arabic Corpus morphology (v0.4, Kais Dukes, University of Leeds). Every word
//    whose lemma is الله or رب, spelled the way the Uthmani text spells it, with the particles that attach
//    to it in front (والله، فالله، بالله، لله، تالله، وربك، فوربك، بربهم ...). Only this short list of
//    surface forms ships; the corpus itself and its annotation do not, because the corpus is GPL and
//    licensed for non-commercial research use only. A form is listed only when every occurrence of it in
//    the Uthmani text is such a word, so look-alikes stay black: ربا (usury) and يربو (to grow) are absent.
//    2,697 words under الله, 970 under رب.
//
// 2. الرحمن — the same corpus, keeping only the words it tags as a noun (45 of its 57 occurrences), plus
//    55:1, which the app owner colours by his own decision. 46 words.
//
// 3. هو — QurAna, the Quranic Anaphora database (textminingthequran.com), which resolves pronouns to the
//    concept they point at. 291 occurrences of هو resolve to الله and the other 190 point elsewhere, but
//    only 153 of the 291 ship: the QCF page font draws a whole word as one glyph, so a هو fused to the
//    conjunction that precedes it (وَهُوَ، لَهُوَ، فَهُوَ) cannot be coloured without colouring the
//    conjunction with it, and the owner wants the pronoun alone red. Those 138 stay black.
//
// 4. إله and واحد — the lemma comes from the corpus, the selection is the app owner's. إله: the 18 places
//    where the word names Allah — the bare singular إله, plus إلهك in البقرة 133 — and not the negated ones
//    (لا إله إلا، ما من إله), not the ones carrying a possessive (إلهكم، إلهنا), not the ones about other gods. واحد: the 13 places where
//    it is the واحد of إله واحد, البقرة 133 and التوبة 31 among them.
//
// The forms are matched on the whole word. The occurrence lists are matched on surah:ayah:word position
// inside the verse, because الرحمن، هو، إله and واحد cannot be told apart by spelling alone.

const allahForms = [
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
];

const rabForms = [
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
];

const forms = [...allahForms, ...rabForms];

const names = new Set(forms);

/** الرحمن: corpus nouns plus 55:1, the owner's call. */
const rahman = [
  "2:163:8",
  "13:30:17",
  "17:110:6",
  "19:18:4",
  "19:26:13",
  "19:44:8",
  "19:45:8",
  "19:61:5",
  "19:69:9",
  "19:75:8",
  "19:78:6",
  "19:85:5",
  "19:87:8",
  "19:88:3",
  "19:91:3",
  "19:92:3",
  "19:93:9",
  "19:96:8",
  "20:108:9",
  "20:109:9",
  "21:26:3",
  "21:36:15",
  "21:42:7",
  "25:26:4",
  "25:60:5",
  "25:60:8",
  "26:5:6",
  "36:11:7",
  "36:15:9",
  "36:23:7",
  "36:52:10",
  "41:2:3",
  "43:17:6",
  "43:20:4",
  "43:33:10",
  "43:45:11",
  "43:81:4",
  "50:33:3",
  "55:1:1",
  "59:22:12",
  "67:3:10",
  "67:19:11",
  "67:20:10",
  "67:29:3",
  "78:37:6",
  "78:38:12",
];

/** هو: the standalone هو that QurAna resolves to الله, without a fused conjunction. */
const huwa = [
  "2:29:1",
  "2:37:9",
  "2:54:24",
  "2:163:7",
  "2:255:5",
  "3:2:5",
  "3:6:1",
  "3:6:11",
  "3:7:1",
  "3:18:7",
  "3:18:16",
  "4:87:5",
  "5:17:7",
  "5:72:7",
  "5:76:14",
  "6:2:1",
  "6:17:9",
  "6:19:31",
  "6:59:7",
  "6:65:2",
  "6:102:7",
  "6:106:10",
  "6:117:3",
  "7:158:17",
  "7:187:15",
  "7:189:1",
  "8:62:8",
  "9:31:20",
  "9:33:1",
  "9:51:9",
  "9:61:6",
  "9:104:5",
  "9:104:14",
  "9:118:29",
  "9:129:9",
  "10:5:1",
  "10:22:1",
  "10:56:1",
  "10:65:8",
  "10:67:1",
  "10:68:6",
  "10:107:9",
  "11:14:13",
  "11:34:15",
  "11:56:11",
  "11:61:14",
  "11:66:16",
  "12:34:8",
  "12:83:16",
  "12:98:7",
  "12:100:44",
  "13:12:1",
  "13:30:24",
  "13:33:2",
  "14:52:8",
  "15:25:3",
  "15:86:3",
  "16:51:8",
  "16:125:14",
  "17:1:19",
  "18:38:2",
  "18:44:5",
  "20:8:5",
  "20:98:8",
  "22:6:4",
  "22:62:4",
  "22:62:15",
  "22:78:6",
  "22:78:18",
  "22:78:39",
  "23:116:8",
  "24:25:9",
  "26:79:2",
  "26:220:2",
  "27:26:5",
  "28:16:11",
  "28:70:6",
  "28:88:10",
  "29:26:10",
  "31:26:8",
  "31:30:4",
  "31:30:14",
  "32:25:3",
  "33:43:1",
  "34:27:9",
  "35:3:19",
  "35:15:8",
  "35:39:1",
  "39:4:13",
  "39:5:21",
  "39:6:34",
  "39:53:18",
  "40:3:12",
  "40:13:1",
  "40:20:13",
  "40:56:21",
  "40:62:10",
  "40:65:1",
  "40:65:6",
  "40:67:1",
  "40:68:1",
  "41:15:19",
  "41:36:9",
  "42:5:17",
  "42:9:7",
  "43:64:3",
  "44:6:5",
  "44:8:4",
  "44:42:6",
  "46:8:13",
  "48:4:1",
  "48:28:1",
  "51:30:6",
  "51:58:3",
  "52:28:7",
  "53:30:7",
  "53:32:12",
  "53:32:28",
  "53:43:2",
  "53:44:2",
  "53:48:2",
  "53:49:2",
  "55:29:8",
  "57:3:1",
  "57:4:1",
  "57:9:1",
  "57:24:10",
  "58:7:18",
  "58:7:23",
  "58:7:32",
  "59:2:1",
  "59:22:1",
  "59:22:7",
  "59:22:11",
  "59:23:1",
  "59:23:7",
  "59:24:1",
  "60:6:17",
  "61:9:1",
  "62:2:1",
  "64:2:1",
  "64:13:5",
  "66:4:13",
  "67:15:1",
  "67:23:2",
  "67:24:2",
  "67:29:2",
  "68:7:3",
  "73:9:7",
  "74:31:52",
  "74:56:7",
  "85:13:2",
  "112:1:2",
];

/** إله: the occurrences that name Allah. */
const ilah = [
  "2:133:17",
  "2:133:18",
  "2:133:23",
  "2:163:2",
  "4:171:37",
  "5:73:13",
  "6:19:32",
  "9:31:15",
  "14:52:9",
  "16:22:2",
  "16:51:9",
  "18:110:10",
  "21:108:7",
  "22:34:15",
  "41:6:10",
  "43:84:5",
  "43:84:8",
  "114:3:1",
];

/** واحد: the واحد of إله واحد. */
const wahid = [
  "2:133:24",
  "2:163:3",
  "4:171:38",
  "5:73:14",
  "6:19:33",
  "9:31:16",
  "14:52:10",
  "16:22:3",
  "16:51:10",
  "18:110:11",
  "21:108:8",
  "22:34:16",
  "41:6:11",
];

const positions = new Set([...rahman, ...huwa, ...ilah, ...wahid]);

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

/**
 * True when the word is one of the listed forms (whole word, never a word that merely contains one), or
 * when it sits at one of the listed positions. The position is the word's place inside its verse, which is
 * what separates الرحمن the name from the same spelling used as an adjective, and the هو that points at
 * Allah from the one that points elsewhere.
 */
export function isAllahName(text: string, verseKey?: string, position?: string | number) {
  if (names.has(bareWord(text))) return true;
  if (!verseKey || position === undefined || position === null) return false;
  return positions.has(`${verseKey}:${position}`);
}
