# English — every page

Branch: `feature/english-all-pages`, cut from `feature/english-phase1` (which
holds the dictionary, the `LanguageProvider`, the toggle, the saved choice and
the `html lang`/`dir` handling). Arabic is still the default; nothing changes
for an Arabic reader.

## What this branch does

- **Dictionary split by page** — `src/lib/i18n.ts` keeps the shell-level
  strings (app, navigation, shell, home, prayer names, calculation methods,
  compass points) and now composes a `pages` section from one file per page in
  `src/lib/i18n/`: `common`, `prayer-times`, `qibla`, `quran`, `azkar`,
  `listen`, `names`, `zakat`, `seerah`, `misc` (bookmarks, settings, tajweed,
  not-found, error, page metadata). Each file exports the Arabic object, its
  type, and an English object typed as the Arabic one, so a missing or extra
  key is a compile error.
- **Every page reads from the dictionary** — prayer times (hero, location
  card, day grid, sunnah cards, calculation settings, month table), qibla
  (compass states, location messages, dial labels), Quran index and reader
  (chrome, ayah menu, tafsir and reciter modals, empty and error states),
  azkar, listen (surah and reciter pickers, radio, player bar), names, zakat,
  seerah, bookmarks, settings, tajweed, not-found, error and global-error.
- **Locale-aware dates and numbers** — `formatDate` gained a locale argument,
  and every `toLocaleString("ar-EG")` / `Intl.DateTimeFormat("ar-EG")` in the
  pages now uses `intlLocale(locale)` (Arabic-Indic digits in Arabic, Latin
  digits in English). The zakat page's currency follows the language
  (`ج.م` / `EGP`), the month table's month name is formatted per locale, and
  the Hijri date already used `hijriIntlLocale`.
- **Direction** — physical classes that assumed RTL were replaced with logical
  ones (`text-start`, `start-0`, `end-4`, `border-e`, `lg:end-[…]`), the
  previous/next chevrons mirror under `ltr:rotate-180` / `ltr:rotate-0`, and
  the listen page's page-turn origin flips to the left in English. The Mushaf
  itself stays RTL by design in both languages.
- **Metadata** — `LocaleMetadata` (mounted inside the provider) keeps
  `document.title`, the description, the Open Graph and Twitter tags and
  `og:locale` in step with the chosen language on the client. The server
  metadata in `src/app/layout.tsx` is still Arabic; per-language routes were
  out of scope (a product decision, unchanged from phase 1).
- **Global error** — the last boundary cannot use the provider, so it reads the
  saved language straight from storage and renders in that language.

## What stays Arabic, and why

His instruction: the Quran and the hadith stay Arabic. Arabic religious
content is never machine-translated. Every Arabic text below keeps
`lang="ar" dir="rtl"` in both UI languages.

1. **Quran text** — the Mushaf page glyphs, ayah search results, the ayah of
   the names page, the tajweed examples, the basmalah, the surah banners.
2. **Hadith text** — the sunnah cards on the prayer-times page, the home
   advice cards' hadith wording, the seerah's Bukhari/Muslim records. The
   English translation from the sunnah.com snapshot (the same records the
   hadith branches read) is **not** in this branch yet; see "Still open".
3. **Adhkar texts and references** (`public/data/hisn.json`) and the chapter
   headings of Fortress of the Muslim. The chapter headings are the book's own
   headings; the five shortcut labels on the page are translated.
4. **The 99 names and their meanings** — the names are Arabic and the meanings
   are verbatim quotations from al-Bayhaqi, al-Khattabi, al-Ghazali and
   al-Zajjaj with volume and page. No published English translation of those
   exact excerpts could be cited, so they stay Arabic; the page's notice says
   so in English.
5. **The seerah** — Ibn Hisham's passages, their headings, the place names and
   the citation lines (book, volume, page) are the source text; the section
   headings and station titles are part of that structure. Chrome, station
   counts, year chips, source labels and the hadith card's label are
   translated.
6. **Tafsir** — the four editions are Arabic tafsir works; their labels and
   authors are transliterated, the text itself is Arabic.
7. **Tajweed rules** — the rule titles, notes and examples are teaching text in
   Arabic; the page's title, subtitle, letter line, example reference and
   footer are translated.
8. **Stored user data** — a saved location name (e.g. `القاهرة، مصر`) and
   bookmark notes render as stored; the city search results come from the
   location API in Arabic.

## Translation sources

Every translated string in this branch is the app's own interface copy, written
in English by the assistant; no published translation was reused for interface
text, and no religious text was machine-translated. The only external names
used are transliterations that the sources themselves carry: the hadith
collection names (Sahih al-Bukhari, Sahih Muslim, Jami' al-Tirmidhi, Sunan Abi
Dawud) and the tafsir authors' names, both written as the works are cited in
English.

## Still open

- **Hadith English** — the sunnah.com snapshot (`saii-hadith-data`,
  `v2026-12-07`, `HadithTable.sql.gz`) carries `englishText`,
  `englishBabName` and `englishgrade1` per row, so the translations exist; they
  are not wired in yet. The next step is to parse the dump, match the records
  used on this branch by their sunnah.com number (the cards already carry
  `https://sunnah.com/<collection>:<number>`), and add `textEn` beside `text`
  without touching the Arabic.
- **Seerah and azkar English** — needs a citable published translation (Ibn
  Hisham in Guillaume's translation; Fortress of the Muslim in its published
  English edition) before anything is shown in English.
- **Home advice card text** — the cards' short "when"/"benefit" lines are the
  assistant's own Arabic paraphrase of the hadith; they are still Arabic, and
  the card titles too.
- **A language row in Settings** — not added; the toggle in the sidebar and
  both mobile headers is still the only way to switch.
- **Latin UI font** — English still falls back to the system sans inside the
  Arabic font stack.
