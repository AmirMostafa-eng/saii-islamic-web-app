// Sunnah prayers around each obligatory prayer.
// Counts follow the hadith of Ibn Umar in Sahih al-Bukhari 1180, the hadith
// of Aisha in Sahih al-Bukhari 1182 (four before Dhuhr) and the hadith of
// Umm Habiba in Sahih Muslim 728. Arabic wording is copied from sunnah.com.
// Asr has no sunnah in the two Sahih books, so its tile shows none; the
// section below carries the hasan Abu Dawud report of four before Asr.

export type SunnahHadith = {
  id: string;
  title: string;
  titleEn: string;
  text: string;
  narrator: string;
  narratorEn: string;
  source: string;
  sourceEn: string;
  number: string;
  url: string;
  grade?: string;
  gradeEn?: string;
};

export const sunnahHadiths: SunnahHadith[] = [
  {
    id: "rawatib",
    title: "السنن الرواتب",
    titleEn: "The regular sunnah prayers",
    text: "حَفِظْتُ مِنَ النَّبِيِّ صلى الله عليه وسلم عَشْرَ رَكَعَاتٍ رَكْعَتَيْنِ قَبْلَ الظُّهْرِ، وَرَكْعَتَيْنِ بَعْدَهَا، وَرَكْعَتَيْنِ بَعْدَ الْمَغْرِبِ فِي بَيْتِهِ، وَرَكْعَتَيْنِ بَعْدَ الْعِشَاءِ فِي بَيْتِهِ، وَرَكْعَتَيْنِ قَبْلَ صَلاَةِ الصُّبْحِ",
    narrator: "ابن عمر",
    narratorEn: "Ibn Umar",
    source: "صحيح البخاري",
    sourceEn: "Sahih al-Bukhari",
    number: "1180",
    url: "https://sunnah.com/bukhari:1180",
  },
  {
    id: "dhuhr-four",
    title: "أربع قبل الظهر",
    titleEn: "Four before Dhuhr",
    text: "أَنَّ النَّبِيَّ صلى الله عليه وسلم كَانَ لاَ يَدَعُ أَرْبَعًا قَبْلَ الظُّهْرِ وَرَكْعَتَيْنِ قَبْلَ الْغَدَاةِ",
    narrator: "عائشة",
    narratorEn: "Aisha",
    source: "صحيح البخاري",
    sourceEn: "Sahih al-Bukhari",
    number: "1182",
    url: "https://sunnah.com/bukhari:1182",
  },
  {
    id: "asr-four",
    title: "أربع قبل العصر",
    titleEn: "Four before Asr",
    text: "رَحِمَ اللَّهُ امْرَأً صَلَّى قَبْلَ الْعَصْرِ أَرْبَعًا",
    narrator: "ابن عمر",
    narratorEn: "Ibn Umar",
    source: "سنن أبي داود",
    sourceEn: "Sunan Abi Dawud",
    number: "1271",
    url: "https://sunnah.com/abudawud:1271",
    grade: "حسن (الألباني)",
    gradeEn: "Hasan (al-Albani)",
  },
  {
    id: "twelve",
    title: "بيت في الجنة",
    titleEn: "A house in Paradise",
    text: "مَنْ صَلَّى اثْنَتَىْ عَشْرَةَ رَكْعَةً فِي يَوْمٍ وَلَيْلَةٍ بُنِيَ لَهُ بِهِنَّ بَيْتٌ فِي الْجَنَّةِ",
    narrator: "أم حبيبة",
    narratorEn: "Umm Habiba",
    source: "صحيح مسلم",
    sourceEn: "Sahih Muslim",
    number: "728",
    url: "https://sunnah.com/muslim:728a",
  },
  {
    id: "fajr",
    title: "سنة الفجر",
    titleEn: "The sunnah of Fajr",
    text: "رَكْعَتَا الْفَجْرِ خَيْرٌ مِنَ الدُّنْيَا وَمَا فِيهَا",
    narrator: "عائشة",
    narratorEn: "Aisha",
    source: "صحيح مسلم",
    sourceEn: "Sahih Muslim",
    number: "725",
    url: "https://sunnah.com/muslim:725a",
  },
  {
    id: "duha",
    title: "صلاة الضحى",
    titleEn: "The Duha prayer",
    text: "يُصْبِحُ عَلَى كُلِّ سُلاَمَى مِنْ أَحَدِكُمْ صَدَقَةٌ فَكُلُّ تَسْبِيحَةٍ صَدَقَةٌ وَكُلُّ تَحْمِيدَةٍ صَدَقَةٌ وَكُلُّ تَهْلِيلَةٍ صَدَقَةٌ وَكُلُّ تَكْبِيرَةٍ صَدَقَةٌ وَأَمْرٌ بِالْمَعْرُوفِ صَدَقَةٌ وَنَهْىٌ عَنِ الْمُنْكَرِ صَدَقَةٌ وَيُجْزِئُ مِنْ ذَلِكَ رَكْعَتَانِ يَرْكَعُهُمَا مِنَ الضُّحَى",
    narrator: "أبو ذر الغفاري",
    narratorEn: "Abu Dharr al-Ghifari",
    source: "صحيح مسلم",
    sourceEn: "Sahih Muslim",
    number: "720",
    url: "https://sunnah.com/muslim:720",
  },
  {
    id: "witr",
    title: "الوتر",
    titleEn: "Witr",
    text: "اجْعَلُوا آخِرَ صَلاَتِكُمْ بِاللَّيْلِ وِتْرًا",
    narrator: "ابن عمر",
    narratorEn: "Ibn Umar",
    source: "صحيح البخاري",
    sourceEn: "Sahih al-Bukhari",
    number: "998",
    url: "https://sunnah.com/bukhari:998",
  },
];
