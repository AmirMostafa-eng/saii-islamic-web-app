export const azkarPeriods = {
  morning: {
    label: "أذكار الصباح",
    chapter: "أَذْكَارُ الصَّبَاحِ",
  },
  evening: {
    label: "أذكار المساء",
    chapter: "أَذْكَارُ المَسَاءِ",
  },
  sleep: {
    label: "أذكار النوم",
    chapter: "أَذْكَارُ النَّوْمِ",
  },
  waking: {
    label: "أذكار الاستيقاظ",
    chapter: "أَذْكَارُ الِاسْتِيقَاظِ مِنَ النَّوْمِ",
  },
  afterPrayer: {
    label: "بعد الصلاة",
    chapter: "الأَذْكَارُ بَعْدَ السَّلَامِ مِنَ الصَّلَاةِ",
  },
} as const;

export type AzkarPeriod = keyof typeof azkarPeriods;
