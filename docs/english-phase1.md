# English — phase 1 (foundation)

Branch: `feature/english-phase1` (from `main`). Arabic remains the default,
every existing route is unchanged, and nothing about the Arabic experience
changes unless the user taps the language toggle.

## What phase 1 does

- **Dictionary** — `src/lib/i18n.ts` holds a typed `ar`/`en` dictionary for the
  main UI strings (app name/tagline, navigation, shell, home, prayer names,
  calculation methods, compass points). The English object is typed as the
  Arabic one (`Dictionary = typeof ar`), so a missing or extra key is a
  compile error. `{name}`-style placeholders are filled by `formatMessage`.
- **Language toggle** — an `English` / `العربية` button in the desktop sidebar
  and both mobile headers (app shell). It names the language it switches to,
  in that language, so it stays findable in either UI language.
- **Persistence** — the choice is stored in `localStorage` under
  `sakina:v1:language`, deliberately *not* inside `sakina:v1:settings`, so
  settings sanitising and backup export/import are untouched. Open tabs stay
  in step via the `storage` event.
- **Direction** — `LanguageProvider` (`src/components/language-provider.tsx`)
  sets `<html lang>`/`<html dir>` (`ar` → `rtl`, `en` → `ltr`). The bootstrap
  script in `src/app/layout.tsx` applies the saved language before first
  paint, next to the existing theme bootstrap, so English never flashes
  Arabic RTL. Prerendered HTML is still Arabic; the provider syncs from
  storage in a layout effect, mirroring `ThemeProvider`.
- **Applied to** — app-shell navigation (sidebar, mobile bottom bar, headers,
  settings/theme labels, Hijri date, aria labels) and the home page (heading,
  next-prayer hero, prayer rail, last-read card, shortcuts, advice heading).
  Dates, Hijri dates, numbers and prayer times on those surfaces format with
  the active locale (`formatPrayerTime` gained an optional locale argument;
  existing callers keep the Arabic default). The sidebar uses logical
  `start-0`/`border-e` so it sits on the start side in both directions
  (identical placement in Arabic). Quran/advice text on home keeps
  `lang="ar" dir="rtl"` even in the English UI.
- **Surah names** — English names already existed as `name_english` in
  `public/data/surahs.json` (used by the reader/listen pages).
  `surahNamesEn` in `src/lib/surah-names.ts` copies that field for all 114
  surahs so the home last-read card can name a surah without fetching the
  JSON; `test/i18n.test.ts` checks every entry against the JSON, and
  `surahName(number, locale)` picks the right one.

## Remaining scope (not in phase 1)

These still render in Arabic when English is selected:

1. **Page bodies** — prayer times, qibla, Quran reader/index, azkar, listen,
   names, zakat, seerah, bookmarks, settings, tajweed, error/not-found pages.
   Each needs its strings moved into the dictionary (or a per-page section of
   it) and its `ar-EG` date/number formatting switched to the active locale.
2. **Content data** — azkar texts, divine-names meanings, seerah, sunnah
   advice (narrator/grade/source on home), tafsir. Needs English content
   sources and licensing checks, not just UI strings.
3. **Quran translation** — showing an English translation alongside the Arabic
   text in the reader is a separate feature (source, licensing, layout).
4. **Stored/user data** — the saved location name (e.g. `القاهرة، مصر`) and
   bookmark notes render as stored; city search results come from the
   location API in Arabic.
5. **Metadata/SEO** — `<title>`, Open Graph and the PWA manifest stay Arabic;
   per-language metadata needs either locale routes or a client-side update,
   which is a product decision. No `/en` routes were added in phase 1.
6. **RTL/LTR polish per page** — physical classes (`text-right`, `right-0`,
   chevron directions, reader page-turn gestures) outside the app shell/home
   need a page-by-page pass as each page is translated; the mushaf itself
   stays RTL by design.
7. **Settings entry** — a language row in Settings (phase 1 only has the
   shell toggle), and including the language in backup export/import if
   desired.
8. **Fonts** — English currently falls back to the system sans within the
   Arabic font stack; a Latin UI font choice is still open.

## How to extend

Add the key to both dictionaries in `src/lib/i18n.ts` (TypeScript enforces
parity), read it via `useLanguage()` (`const { locale, t } = useLanguage()`),
and format dates/numbers with `intlLocale(locale)` / `hijriIntlLocale(locale)`
instead of a hardcoded `ar-EG`.
