// The typed dictionary for the interface. Arabic stays the default and every
// route is unchanged; the locale switches the strings, the direction and the
// date/number formatting.
//
// The shell-level strings live here; each page's strings live in one file under
// src/lib/i18n/ and are composed into `pages` below. Every English object is
// typed as its Arabic one, so a missing or extra key is a compile error.
// Religious content (Quran, hadith, adhkar, the names and their meanings, the
// seerah, tafsir) is not translated: see docs/english-all-pages.md.

import { azkarAr, azkarEn } from "./i18n/azkar";
import { commonAr, commonEn } from "./i18n/common";
import { listenAr, listenEn } from "./i18n/listen";
import { miscAr, miscEn } from "./i18n/misc";
import { namesAr, namesEn } from "./i18n/names";
import { prayerTimesAr, prayerTimesEn } from "./i18n/prayer-times";
import { qiblaAr, qiblaEn } from "./i18n/qibla";
import { quranAr, quranEn } from "./i18n/quran";
import { seerahAr, seerahEn } from "./i18n/seerah";
import { zakatAr, zakatEn } from "./i18n/zakat";

export type Locale = "ar" | "en";

export const defaultLocale: Locale = "ar";

// Stored on its own key, not inside sakina:v1:settings, so existing settings
// sanitising and backup export/import keep working exactly as before. The
// bootstrap script in src/app/layout.tsx reads the same key before first
// paint; keep the two in sync.
export const LANGUAGE_STORAGE_KEY = "sakina:v1:language";

export function isLocale(value: unknown): value is Locale {
  return value === "ar" || value === "en";
}

export function dirForLocale(locale: Locale): "rtl" | "ltr" {
  return locale === "ar" ? "rtl" : "ltr";
}

/** BCP-47 tag for Intl date/number formatting in this locale. */
export function intlLocale(locale: Locale): string {
  return locale === "ar" ? "ar-EG" : "en-US";
}

/** BCP-47 tag for the Umm al-Qura Hijri calendar in this locale. */
export function hijriIntlLocale(locale: Locale): string {
  return locale === "ar" ? "ar-EG-u-ca-islamic-umalqura" : "en-u-ca-islamic-umalqura";
}

export function getStoredLocale(): Locale {
  if (typeof window === "undefined") return defaultLocale;
  try {
    const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isLocale(saved) ? saved : defaultLocale;
  } catch {
    return defaultLocale;
  }
}

export function saveLocale(locale: Locale) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, locale);
  } catch {
    // The choice still applies for this session when storage is unavailable.
  }
}

/** Fills `{name}` placeholders in a dictionary template. */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

const ar = {
  common: commonAr,
  pages: {
    prayerTimes: prayerTimesAr,
    qibla: qiblaAr,
    quran: quranAr,
    azkar: azkarAr,
    listen: listenAr,
    names: namesAr,
    zakat: zakatAr,
    seerah: seerahAr,
    misc: miscAr,
  },
  app: {
    name: "سعي",
    tagline: "رفيقك للعبادة اليومية",
    homeAria: "سعي، الرئيسية",
  },
  nav: {
    main: "التنقل الرئيسي",
    home: "الرئيسية",
    prayerTimes: "مواقيت الصلاة",
    prayerTimesShort: "المواقيت",
    qibla: "القبلة",
    quran: "القرآن الكريم",
    quranShort: "القرآن",
    listen: "الصوتيات",
    azkar: "الأذكار",
    settings: "الإعدادات",
  },
  shell: {
    hijriToday: "التاريخ الهجري اليوم",
    cairoTime: "بتوقيت القاهرة",
    darkMode: "الوضع الداكن",
    lightMode: "الوضع الفاتح",
    enableDark: "تفعيل الوضع الداكن",
    enableLight: "تفعيل الوضع الفاتح",
    // The toggle names the language it switches to, in that language.
    switchLanguage: "English",
    switchLanguageAria: "تغيير اللغة إلى الإنجليزية",
  },
  home: {
    heading: "يومك أقرب إلى السكينة",
    nextPrayer: "الصلاة القادمة",
    remaining: "متبقي",
    todaysTimes: "مواقيت اليوم",
    localCalculation: "حساب محلي",
    lastRead: "آخر قراءة",
    startRecitation: "ابدأ التلاوة",
    noPositionYet: "لم تحدد موضعاً بعد",
    openMushafToContinue: "افتح المصحف لتكمل من حيث توقفت.",
    startFromBeginning: "ابدأ تلاوتك من أول المصحف، واحفظ موضعك لتعود إليه.",
    continueReadingFrom: "تابع القراءة من {title}",
    startReadingFromFatihah: "ابدأ القراءة من سورة الفاتحة",
    startFromFatihah: "ابدأ من سورة الفاتحة",
    surahPageAyah: "سورة {name} · صفحة {page} · الآية {ayah}",
    surahNumber: "رقم {number}",
    dailyShortcuts: "اختصاراتك اليومية",
    listenSub: "الاستماع للقرآن",
    morningAzkar: "أذكار الصباح",
    eveningAzkar: "أذكار المساء",
    dailyWird: "الورد اليومي",
    namesTitle: "أسماء الله الحسنى",
    namesSub: "٩٩ اسمًا",
    zakatTitle: "حساب الزكاة",
    zakatSub: "المال والنصاب",
    seerahTitle: "السيرة النبوية",
    seerahSub: "محطات من حياته ﷺ",
    opportunityNow: "فرصتك الآن",
    narratedBy: "عن {name} رضي الله عنه",
  },
  prayer: {
    fajr: "الفجر",
    sunrise: "الشروق",
    dhuhr: "الظهر",
    asr: "العصر",
    maghrib: "المغرب",
    isha: "العشاء",
  },
  calcMethod: {
    Egyptian: "الهيئة المصرية العامة للمساحة",
    MuslimWorldLeague: "رابطة العالم الإسلامي",
    UmmAlQura: "أم القرى",
    Karachi: "جامعة العلوم الإسلامية بكراتشي",
    NorthAmerica: "الجمعية الإسلامية لأمريكا الشمالية",
  },
  compass: {
    n: "شمال",
    ne: "شمال شرق",
    e: "شرق",
    se: "جنوب شرق",
    s: "جنوب",
    sw: "جنوب غرب",
    w: "غرب",
    nw: "شمال غرب",
  },
};

export type Dictionary = typeof ar;

const en: Dictionary = {
  common: commonEn,
  pages: {
    prayerTimes: prayerTimesEn,
    qibla: qiblaEn,
    quran: quranEn,
    azkar: azkarEn,
    listen: listenEn,
    names: namesEn,
    zakat: zakatEn,
    seerah: seerahEn,
    misc: miscEn,
  },
  app: {
    name: "Saii",
    tagline: "Your daily worship companion",
    homeAria: "Saii, home",
  },
  nav: {
    main: "Main navigation",
    home: "Home",
    prayerTimes: "Prayer Times",
    prayerTimesShort: "Times",
    qibla: "Qibla",
    quran: "Quran",
    quranShort: "Quran",
    listen: "Audio",
    azkar: "Adhkar",
    settings: "Settings",
  },
  shell: {
    hijriToday: "Today's Hijri date",
    cairoTime: "Cairo time",
    darkMode: "Dark mode",
    lightMode: "Light mode",
    enableDark: "Enable dark mode",
    enableLight: "Enable light mode",
    switchLanguage: "العربية",
    switchLanguageAria: "Switch language to Arabic",
  },
  home: {
    heading: "Your day, closer to tranquility",
    nextPrayer: "Next prayer",
    remaining: "Remaining",
    todaysTimes: "Today's times",
    localCalculation: "Calculated locally",
    lastRead: "Last read",
    startRecitation: "Start reciting",
    noPositionYet: "No position saved yet",
    openMushafToContinue: "Open the Mushaf to continue where you left off.",
    startFromBeginning: "Start your recitation from the beginning of the Mushaf, and save your place to return to it.",
    continueReadingFrom: "Continue reading from {title}",
    startReadingFromFatihah: "Start reading from Surah Al-Fatihah",
    startFromFatihah: "Start from Surah Al-Fatihah",
    surahPageAyah: "Surah {name} · Page {page} · Ayah {ayah}",
    surahNumber: "No. {number}",
    dailyShortcuts: "Your daily shortcuts",
    listenSub: "Listen to the Quran",
    morningAzkar: "Morning Adhkar",
    eveningAzkar: "Evening Adhkar",
    dailyWird: "Daily wird",
    namesTitle: "Names of Allah",
    namesSub: "99 names",
    zakatTitle: "Zakat Calculator",
    zakatSub: "Wealth and nisab",
    seerahTitle: "The Prophet's Seerah",
    seerahSub: "Milestones from his life ﷺ",
    opportunityNow: "Your opportunity now",
    narratedBy: "Narrated by {name} (may Allah be pleased with him)",
  },
  prayer: {
    fajr: "Fajr",
    sunrise: "Sunrise",
    dhuhr: "Dhuhr",
    asr: "Asr",
    maghrib: "Maghrib",
    isha: "Isha",
  },
  calcMethod: {
    Egyptian: "Egyptian General Authority of Survey",
    MuslimWorldLeague: "Muslim World League",
    UmmAlQura: "Umm Al-Qura",
    Karachi: "University of Islamic Sciences, Karachi",
    NorthAmerica: "Islamic Society of North America",
  },
  compass: {
    n: "North",
    ne: "Northeast",
    e: "East",
    se: "Southeast",
    s: "South",
    sw: "Southwest",
    w: "West",
    nw: "Northwest",
  },
};

export const dictionaries: Record<Locale, Dictionary> = { ar, en };

export function getDictionary(locale: Locale): Dictionary {
  return dictionaries[locale];
}
