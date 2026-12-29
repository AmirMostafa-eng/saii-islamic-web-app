# Hadith English

The cards that show a hadith now show the English beside the Arabic in the
English interface, and only then: the Arabic text is never replaced or touched,
and stays `lang="ar" dir="rtl"` in both languages.

## Where the English comes from

The sunnah.com snapshot the hadith branches already read: private repo
`AmirMostafa-eng/saii-hadith-data`, release `v2026-12-07`, asset
`HadithTable.sql.gz` (19,570,320 bytes, sha256
`1cbd4665949fe1902d2442f4164c547f646092d287ad65f3223cde879397dcb5`). The
English is the snapshot's `englishText`, copied word for word — no machine
translation, no paraphrase. Bukhari and Muslim are Dr. Muhsin Khan's
translation, the other collections carry their own published translations.

Every one of the 15 collections carries English in that snapshot:
muslim 7,459 rows (7,458 with English), bukhari 7,277, nasai 5,768, abudawud
5,276, mishkat 5,015, ibnmajah 4,345, tirmidhi 4,053, riyadussalihin 1,896,
ahmad 1,359, adab 1,185, shamail 402, bulugh 378, hisn 268, forty 122,
virtues 93. One muslim row is empty.

## How the map was built

`scripts/hadith-english.mjs` reads the dump and the three places this branch
shows a hadith — the home advice cards (`src/lib/sunnah-advice.ts`), the sunnah
cards on the prayer-times page (`src/lib/sunnah-prayers.ts`) and the
Bukhari/Muslim records in the seerah (`src/data/seerah-sahihayn.json`) — and
writes `src/data/hadith-english.json`, keyed by the card's own reference
(`muslim:1162b`, `bukhari:1981`).

A match is never taken on the number alone. The Arabic the card already
carries has to be found inside the snapshot row's Arabic (folded: no
diacritics, tatweel, punctuation or hamza forms). The lookup widens in this
order, and stops at the first step that finds rows:

1. the same collection and number, with the letter suffix when the card has one;
2. the same collection and number without the suffix;
3. the card's Arabic found anywhere in that collection, trying the opening 90,
   then 60, then 40 characters;
4. the closing 60 characters, for records whose chain opening differs.

If the verified rows carry more than one distinct English text, the record is
left out rather than guessed. Empty English is left out too.

## Result

84 hadith are shown on this branch; 73 are mapped.

- matched: muslim 17, bukhari 41, tirmidhi 10, abudawud 5
- unresolved: 10 — 9 seerah records (bukhari 2175, 1294, 3035, 3356, 3358,
  2403, 1217, 4156, 5112) and 1 home advice card (`bukhari:6312`)
- ambiguous: 1 — the Friday-hour home advice card (`muslim:854a`), whose
  verified rows carry different English
- empty English: 0

34 of the matches were found through the Arabic text rather than the number:
the translation is verified against the Arabic, but the number printed on the
card is the card's own and was not changed. The 9 seerah records that stay
unresolved are the ones whose printed number is al-Bagha edition numbering, not
sunnah.com's; they need their reference corrected by hand before an English
text can be attached, and so does `bukhari:6312` and the ambiguous `muslim:854a`
— 11 references in all.

## Reading it

`src/lib/hadith-english.ts` exports `englishFor(reference)`, which folds a
sunnah.com URL or a `collection:number` string (Arabic-Indic digits included)
to the map's key. A reference with no entry returns `undefined` and the card
renders the Arabic alone.
