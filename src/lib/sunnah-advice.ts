// Time-based sunnah reminders for the home page.
// Every text is the Arabic wording from Sahih al-Bukhari or Sahih Muslim,
// copied from sunnah.com. Only the Prophet's words (or the narrator's
// wording of the Prophet's advice) are shown, with book and hadith number.

// English names for the citation labels, so an English card cites the same book
// and grade without translating the hadith itself.
export const sourceEn: Record<string, string> = {
  "صحيح البخاري": "Sahih al-Bukhari",
  "صحيح مسلم": "Sahih Muslim",
  "جامع الترمذي": "Jami' al-Tirmidhi",
  "سنن أبي داود": "Sunan Abi Dawud",
};

export const gradeEn: Record<string, string> = {
  "حسن (الألباني)": "Hasan (al-Albani)",
  "حسن (دار السلام)": "Hasan (Darussalam)",
  "صحيح (الألباني)": "Sahih (al-Albani)",
  "صحيح (دار السلام)": "Sahih (Darussalam)",
};

export type Advice = {
  id: string;
  title: string;
  when: string;
  text: string;
  narrator?: string;
  source?: string;
  number?: string;
  url?: string;
  grade?: string;
  more?: HadithRef[];
  sacred?: Sacred;
};

export type HadithRef = { text: string; narrator: string; source: string; number: string; url: string; grade?: string };

// Shown inside a card when the day falls in one of the four sacred months.
export type Sacred = { month: string; verse: string; ref: string; url: string };

const SACRED_MONTHS: Record<number, string> = { 1: "المحرم", 7: "رجب", 11: "ذو القعدة", 12: "ذو الحجة" };
const SACRED_VERSE = "إِنَّ عِدَّةَ ٱلشُّهُورِ عِندَ ٱللَّهِ ٱثۡنَا عَشَرَ شَهۡرࣰ ا فِي كِتَٰبِ ٱللَّهِ يَوۡمَ خَلَقَ ٱلسَّمَٰوَٰتِ وَٱلۡأَرۡضَ مِنۡهَآ أَرۡبَعَةٌ حُرُمࣱۚ ذَٰلِكَ ٱلدِّينُ ٱلۡقَيِّمُۚ فَلَا تَظۡلِمُواْ فِيهِنَّ أَنفُسَكُمۡۚ";

const hadith = {
  monday: {
    text: "ذَاكَ يَوْمٌ وُلِدْتُ فِيهِ وَيَوْمٌ بُعِثْتُ أَوْ أُنْزِلَ عَلَىَّ فِيهِ",
    narrator: "أبو قتادة الأنصاري",
    source: "صحيح مسلم",
    number: "1162",
    url: "https://sunnah.com/muslim:1162b",
  },
  thursday: {
    text: "تُفْتَحُ أَبْوَابُ الْجَنَّةِ يَوْمَ الاِثْنَيْنِ وَيَوْمَ الْخَمِيسِ فَيُغْفَرُ لِكُلِّ عَبْدٍ لاَ يُشْرِكُ بِاللَّهِ شَيْئًا إِلاَّ رَجُلاً كَانَتْ بَيْنَهُ وَبَيْنَ أَخِيهِ شَحْنَاءُ",
    narrator: "أبو هريرة",
    source: "صحيح مسلم",
    number: "2565",
    url: "https://sunnah.com/muslim:2565a",
  },
  white: {
    text: "أَوْصَانِي خَلِيلِي صلى الله عليه وسلم بِثَلاَثٍ صِيَامِ ثَلاَثَةِ أَيَّامٍ مِنْ كُلِّ شَهْرٍ، وَرَكْعَتَىِ الضُّحَى، وَأَنْ أُوتِرَ قَبْلَ أَنْ أَنَامَ",
    narrator: "أبو هريرة",
    source: "صحيح البخاري",
    number: "1981",
    url: "https://sunnah.com/bukhari:1981",
  },
  friday: {
    text: "خَيْرُ يَوْمٍ طَلَعَتْ عَلَيْهِ الشَّمْسُ يَوْمُ الْجُمُعَةِ فِيهِ خُلِقَ آدَمُ وَفِيهِ أُدْخِلَ الْجَنَّةَ وَفِيهِ أُخْرِجَ مِنْهَا",
    narrator: "أبو هريرة",
    source: "صحيح مسلم",
    number: "854",
    url: "https://sunnah.com/muslim:854a",
  },
  muharram9: {
    text: "فَإِذَا كَانَ الْعَامُ الْمُقْبِلُ - إِنْ شَاءَ اللَّهُ - صُمْنَا الْيَوْمَ التَّاسِعَ",
    narrator: "ابن عباس",
    source: "صحيح مسلم",
    number: "1134",
    url: "https://sunnah.com/muslim:1134a",
  },
  fitrEve: {
    text: "فَرَضَ رَسُولُ اللَّهِ صلى الله عليه وسلم زَكَاةَ الْفِطْرِ صَاعًا مِنْ تَمْرٍ، أَوْ صَاعًا مِنْ شَعِيرٍ ... وَأَمَرَ بِهَا أَنْ تُؤَدَّى قَبْلَ خُرُوجِ النَّاسِ إِلَى الصَّلاَةِ",
    narrator: "ابن عمر",
    source: "صحيح البخاري",
    number: "1503",
    url: "https://sunnah.com/bukhari:1503",
  },
  fitrDay: {
    text: "كَانَ رَسُولُ اللَّهِ صلى الله عليه وسلم لاَ يَغْدُو يَوْمَ الْفِطْرِ حَتَّى يَأْكُلَ تَمَرَاتٍ",
    narrator: "أنس بن مالك",
    source: "صحيح البخاري",
    number: "953",
    url: "https://sunnah.com/bukhari:953",
  },
  adhaDay: {
    text: "إِنَّ أَوَّلَ مَا نَبْدَأُ مِنْ يَوْمِنَا هَذَا أَنْ نُصَلِّيَ، ثُمَّ نَرْجِعَ فَنَنْحَرَ، فَمَنْ فَعَلَ فَقَدْ أَصَابَ سُنَّتَنَا",
    narrator: "البراء بن عازب",
    source: "صحيح البخاري",
    number: "951",
    url: "https://sunnah.com/bukhari:951",
  },
  tenDays: {
    text: "مَا الْعَمَلُ فِي أَيَّامِ الْعَشْرِ أَفْضَلَ مِنَ الْعَمَلِ فِي هَذِهِ",
    narrator: "ابن عباس",
    source: "صحيح البخاري",
    number: "969",
    url: "https://sunnah.com/bukhari:969",
  },
  tashreeq: {
    text: "أَيَّامُ التَّشْرِيقِ أَيَّامُ أَكْلٍ وَشُرْبٍ",
    narrator: "نبيشة الهذلي",
    source: "صحيح مسلم",
    number: "1141",
    url: "https://sunnah.com/muslim:1141a",
  },
  ramadanEve: {
    text: "إِذَا دَخَلَ شَهْرُ رَمَضَانَ فُتِّحَتْ أَبْوَابُ السَّمَاءِ، وَغُلِّقَتْ أَبْوَابُ جَهَنَّمَ، وَسُلْسِلَتِ الشَّيَاطِينُ",
    narrator: "أبو هريرة",
    source: "صحيح البخاري",
    number: "1899",
    url: "https://sunnah.com/bukhari:1899",
  },
  ramadan: {
    text: "مَنْ صَامَ رَمَضَانَ إِيمَانًا وَاحْتِسَابًا غُفِرَ لَهُ مَا تَقَدَّمَ مِنْ ذَنْبِهِ",
    narrator: "أبو هريرة",
    source: "صحيح البخاري",
    number: "1901",
    url: "https://sunnah.com/bukhari:1901",
  },
  suhoor: {
    text: "تَسَحَّرُوا فَإِنَّ فِي السَّحُورِ بَرَكَةً",
    narrator: "أنس بن مالك",
    source: "صحيح البخاري",
    number: "1923",
    url: "https://sunnah.com/bukhari:1923",
  },
  iftar: {
    text: "لاَ يَزَالُ النَّاسُ بِخَيْرٍ مَا عَجَّلُوا الْفِطْرَ",
    narrator: "سهل بن سعد",
    source: "صحيح البخاري",
    number: "1957",
    url: "https://sunnah.com/bukhari:1957",
  },
  qadr: {
    text: "تَحَرَّوْا لَيْلَةَ الْقَدْرِ فِي الْوِتْرِ مِنَ الْعَشْرِ الأَوَاخِرِ مِنْ رَمَضَانَ",
    narrator: "عائشة",
    source: "صحيح البخاري",
    number: "2017",
    url: "https://sunnah.com/bukhari:2017",
  },
  shaban: {
    text: "وَمَا رَأَيْتُهُ أَكْثَرَ صِيَامًا مِنْهُ فِي شَعْبَانَ",
    narrator: "عائشة",
    source: "صحيح البخاري",
    number: "1969",
    url: "https://sunnah.com/bukhari:1969",
  },
  sacredMonth: {
    text: "السَّنَةُ اثْنَا عَشَرَ شَهْرًا، مِنْهَا أَرْبَعَةٌ حُرُمٌ، ثَلاَثَةٌ مُتَوَالِيَاتٌ ذُو الْقَعْدَةِ وَذُو الْحِجَّةِ وَالْمُحَرَّمُ، وَرَجَبُ مُضَرَ الَّذِي بَيْنَ جُمَادَى وَشَعْبَانَ",
    narrator: "أبو بكرة",
    source: "صحيح البخاري",
    number: "3197",
    url: "https://sunnah.com/bukhari:3197",
  },
  thursdayFast: {
    text: "تُعْرَضُ الأَعْمَالُ يَوْمَ الاِثْنَيْنِ وَالْخَمِيسِ فَأُحِبُّ أَنْ يُعْرَضَ عَمَلِي وَأَنَا صَائِمٌ",
    narrator: "أبو هريرة",
    source: "جامع الترمذي",
    number: "747",
    url: "https://sunnah.com/tirmidhi:747",
    grade: "حسن (دار السلام)",
  },
  fridaySalawat: {
    text: "إِنَّ مِنْ أَفْضَلِ أَيَّامِكُمْ يَوْمَ الْجُمُعَةِ فِيهِ خُلِقَ آدَمُ وَفِيهِ قُبِضَ وَفِيهِ النَّفْخَةُ وَفِيهِ الصَّعْقَةُ فَأَكْثِرُوا عَلَىَّ مِنَ الصَّلاَةِ فِيهِ فَإِنَّ صَلاَتَكُمْ مَعْرُوضَةٌ عَلَىَّ",
    narrator: "أوس بن أوس",
    source: "سنن أبي داود",
    number: "1047",
    url: "https://sunnah.com/abudawud:1047",
    grade: "صحيح (الألباني)",
  },
  nightClose: {
    text: "أَقْرَبُ مَا يَكُونُ الرَّبُّ مِنَ الْعَبْدِ فِي جَوْفِ اللَّيْلِ الآخِرِ فَإِنِ اسْتَطَعْتَ أَنْ تَكُونَ مِمَّنْ يَذْكُرُ اللَّهَ فِي تِلْكَ السَّاعَةِ فَكُنْ",
    narrator: "عمرو بن عبسة",
    source: "جامع الترمذي",
    number: "3579",
    url: "https://sunnah.com/tirmidhi:3579",
    grade: "صحيح (دار السلام)",
  },
  morningAdhkar: {
    text: "إِذَا أَصْبَحَ أَحَدُكُمْ فَلْيَقُلِ اللَّهُمَّ بِكَ أَصْبَحْنَا وَبِكَ أَمْسَيْنَا وَبِكَ نَحْيَا وَبِكَ نَمُوتُ وَإِلَيْكَ الْمَصِيرُ",
    narrator: "أبو هريرة",
    source: "جامع الترمذي",
    number: "3391",
    url: "https://sunnah.com/tirmidhi:3391",
    grade: "صحيح (دار السلام)",
  },
  eveningAdhkar: {
    text: "وَإِذَا أَمْسَى فَلْيَقُلِ اللَّهُمَّ بِكَ أَمْسَيْنَا وَبِكَ أَصْبَحْنَا وَبِكَ نَحْيَا وَبِكَ نَمُوتُ وَإِلَيْكَ النُّشُورُ",
    narrator: "أبو هريرة",
    source: "جامع الترمذي",
    number: "3391",
    url: "https://sunnah.com/tirmidhi:3391",
    grade: "صحيح (دار السلام)",
  },
  basmala: {
    text: "مَا مِنْ عَبْدٍ يَقُولُ فِي صَبَاحِ كُلِّ يَوْمٍ وَمَسَاءِ كُلِّ لَيْلَةٍ بِسْمِ اللَّهِ الَّذِي لاَ يَضُرُّ مَعَ اسْمِهِ شَيْءٌ فِي الأَرْضِ وَلاَ فِي السَّمَاءِ وَهُوَ السَّمِيعُ الْعَلِيمُ ثَلاَثَ مَرَّاتٍ فَيَضُرُّهُ شَيْءٌ",
    narrator: "عثمان بن عفان",
    source: "جامع الترمذي",
    number: "3388",
    url: "https://sunnah.com/tirmidhi:3388",
    grade: "حسن (دار السلام)",
  },
  qadrDua: {
    text: "قُولِي اللَّهُمَّ إِنَّكَ عَفُوٌّ كَرِيمٌ تُحِبُّ الْعَفْوَ فَاعْفُ عَنِّي",
    narrator: "عائشة",
    source: "جامع الترمذي",
    number: "3513",
    url: "https://sunnah.com/tirmidhi:3513",
    grade: "صحيح (دار السلام)",
  },
  iftarDua: {
    text: "ذَهَبَ الظَّمَأُ وَابْتَلَّتِ الْعُرُوقُ وَثَبَتَ الأَجْرُ إِنْ شَاءَ اللَّهُ",
    narrator: "ابن عمر",
    source: "سنن أبي داود",
    number: "2357",
    url: "https://sunnah.com/abudawud:2357",
    grade: "حسن (الألباني)",
  },
  feeding: {
    text: "مَنْ فَطَّرَ صَائِمًا كَانَ لَهُ مِثْلُ أَجْرِهِ غَيْرَ أَنَّهُ لاَ يَنْقُصُ مِنْ أَجْرِ الصَّائِمِ شَيْئًا",
    narrator: "زيد بن خالد الجهني",
    source: "جامع الترمذي",
    number: "807",
    url: "https://sunnah.com/tirmidhi:807",
    grade: "صحيح (دار السلام)",
  },
  tenDays2: {
    text: "مَا مِنْ أَيَّامٍ الْعَمَلُ الصَّالِحُ فِيهِنَّ أَحَبُّ إِلَى اللَّهِ مِنْ هَذِهِ الأَيَّامِ الْعَشْرِ",
    narrator: "ابن عباس",
    source: "جامع الترمذي",
    number: "757",
    url: "https://sunnah.com/tirmidhi:757",
    grade: "صحيح (دار السلام)",
  },
  whiteDays: {
    text: "إِذَا صُمْتَ مِنَ الشَّهْرِ ثَلاَثَةَ أَيَّامٍ فَصُمْ ثَلاَثَ عَشْرَةَ وَأَرْبَعَ عَشْرَةَ وَخَمْسَ عَشْرَةَ",
    narrator: "أبو ذر",
    source: "جامع الترمذي",
    number: "761",
    url: "https://sunnah.com/tirmidhi:761",
    grade: "حسن (دار السلام)",
  },
  eidEat: {
    text: "كَانَ النَّبِيُّ صلى الله عليه وسلم لاَ يَخْرُجُ يَوْمَ الْفِطْرِ حَتَّى يَطْعَمَ وَلاَ يَطْعَمُ يَوْمَ الأَضْحَى حَتَّى يُصَلِّيَ",
    narrator: "بريدة بن الحصيب",
    source: "جامع الترمذي",
    number: "542",
    url: "https://sunnah.com/tirmidhi:542",
    grade: "حسن (دار السلام)",
  },
  fridayEve: {
    text: "مَنِ اغْتَسَلَ يَوْمَ الْجُمُعَةِ غُسْلَ الْجَنَابَةِ ثُمَّ رَاحَ فَكَأَنَّمَا قَرَّبَ بَدَنَةً",
    narrator: "أبو هريرة",
    source: "صحيح البخاري",
    number: "881",
    url: "https://sunnah.com/bukhari:881",
  },
  arafah: {
    text: "صِيَامُ يَوْمِ عَرَفَةَ أَحْتَسِبُ عَلَى اللَّهِ أَنْ يُكَفِّرَ السَّنَةَ الَّتِي قَبْلَهُ وَالسَّنَةَ الَّتِي بَعْدَهُ",
    narrator: "أبو قتادة الأنصاري",
    source: "صحيح مسلم",
    number: "1162",
    url: "https://sunnah.com/muslim:1162a",
  },
  ashura: {
    text: "صِيَامُ يَوْمِ عَاشُورَاءَ أَحْتَسِبُ عَلَى اللَّهِ أَنْ يُكَفِّرَ السَّنَةَ الَّتِي قَبْلَهُ",
    narrator: "أبو قتادة الأنصاري",
    source: "صحيح مسلم",
    number: "1162",
    url: "https://sunnah.com/muslim:1162a",
  },
  muharram: {
    text: "أَفْضَلُ الصِّيَامِ بَعْدَ رَمَضَانَ شَهْرُ اللَّهِ الْمُحَرَّمُ وَأَفْضَلُ الصَّلاَةِ بَعْدَ الْفَرِيضَةِ صَلاَةُ اللَّيْلِ",
    narrator: "أبو هريرة",
    source: "صحيح مسلم",
    number: "1163",
    url: "https://sunnah.com/muslim:1163a",
  },
  shawwal: {
    text: "مَنْ صَامَ رَمَضَانَ ثُمَّ أَتْبَعَهُ سِتًّا مِنْ شَوَّالٍ كَانَ كَصِيَامِ الدَّهْرِ",
    narrator: "أبو أيوب الأنصاري",
    source: "صحيح مسلم",
    number: "1164",
    url: "https://sunnah.com/muslim:1164a",
  },
  duha: {
    text: "يُصْبِحُ عَلَى كُلِّ سُلاَمَى مِنْ أَحَدِكُمْ صَدَقَةٌ فَكُلُّ تَسْبِيحَةٍ صَدَقَةٌ وَكُلُّ تَحْمِيدَةٍ صَدَقَةٌ وَكُلُّ تَهْلِيلَةٍ صَدَقَةٌ وَكُلُّ تَكْبِيرَةٍ صَدَقَةٌ وَأَمْرٌ بِالْمَعْرُوفِ صَدَقَةٌ وَنَهْىٌ عَنِ الْمُنْكَرِ صَدَقَةٌ وَيُجْزِئُ مِنْ ذَلِكَ رَكْعَتَانِ يَرْكَعُهُمَا مِنَ الضُّحَى",
    narrator: "أبو ذر الغفاري",
    source: "صحيح مسلم",
    number: "720",
    url: "https://sunnah.com/muslim:720",
  },
  night: {
    text: "يَنْزِلُ رَبُّنَا تَبَارَكَ وَتَعَالَى كُلَّ لَيْلَةٍ إِلَى السَّمَاءِ الدُّنْيَا حِينَ يَبْقَى ثُلُثُ اللَّيْلِ الآخِرُ يَقُولُ مَنْ يَدْعُونِي فَأَسْتَجِيبَ لَهُ مَنْ يَسْأَلُنِي فَأُعْطِيَهُ مَنْ يَسْتَغْفِرُنِي فَأَغْفِرَ لَهُ",
    narrator: "أبو هريرة",
    source: "صحيح البخاري",
    number: "1145",
    url: "https://sunnah.com/bukhari:1145",
  },
  kursi: {
    text: "إِذَا أَوَيْتَ إِلَى فِرَاشِكَ فَاقْرَأْ آيَةَ الْكُرْسِيِّ حَتَّى تَخْتِمَ الآيَةَ، فَإِنَّكَ لَنْ يَزَالَ عَلَيْكَ مِنَ اللَّهِ حَافِظٌ وَلاَ يَقْرَبَنَّكَ شَيْطَانٌ حَتَّى تُصْبِحَ",
    narrator: "أبو هريرة",
    source: "صحيح البخاري",
    number: "2311",
    url: "https://sunnah.com/bukhari:2311",
  },
  kursiConfirm: {
    text: "أَمَا إِنَّهُ قَدْ صَدَقَكَ وَهُوَ كَذُوبٌ ... ذَاكَ شَيْطَانٌ",
    narrator: "أبو هريرة",
    source: "صحيح البخاري",
    number: "2311",
    url: "https://sunnah.com/bukhari:2311",
  },
  baqarahEnd: {
    text: "مَنْ قَرَأَ بِالآيَتَيْنِ مِنْ آخِرِ سُورَةِ الْبَقَرَةِ فِي لَيْلَةٍ كَفَتَاهُ",
    narrator: "أبو مسعود الأنصاري",
    source: "صحيح البخاري",
    number: "5009",
    url: "https://sunnah.com/bukhari:5009",
  },
  muawwidhat: {
    text: "أَنَّ النَّبِيَّ صلى الله عليه وسلم كَانَ إِذَا أَوَى إِلَى فِرَاشِهِ كُلَّ لَيْلَةٍ جَمَعَ كَفَّيْهِ ثُمَّ نَفَثَ فِيهِمَا فَقَرَأَ فِيهِمَا {قُلْ هُوَ اللَّهُ أَحَدٌ} وَ{قُلْ أَعُوذُ بِرَبِّ الْفَلَقِ} وَ{قُلْ أَعُوذُ بِرَبِّ النَّاسِ} ثُمَّ يَمْسَحُ بِهِمَا مَا اسْتَطَاعَ مِنْ جَسَدِهِ يَبْدَأُ بِهِمَا عَلَى رَأْسِهِ وَوَجْهِهِ وَمَا أَقْبَلَ مِنْ جَسَدِهِ يَفْعَلُ ذَلِكَ ثَلاَثَ مَرَّاتٍ",
    narrator: "عائشة",
    source: "صحيح البخاري",
    number: "5017",
    url: "https://sunnah.com/bukhari:5017",
  },
  sleepDua: {
    text: "بِاسْمِكَ أَمُوتُ وَأَحْيَا · الْحَمْدُ لِلَّهِ الَّذِي أَحْيَانَا بَعْدَ مَا أَمَاتَنَا وَإِلَيْهِ النُّشُورُ",
    narrator: "حذيفة بن اليمان",
    source: "صحيح البخاري",
    number: "6312",
    url: "https://sunnah.com/bukhari:6312",
  },
  jamaah: {
    text: "مَنْ صَلَّى الْعِشَاءَ فِي جَمَاعَةٍ فَكَأَنَّمَا قَامَ نِصْفَ اللَّيْلِ وَمَنْ صَلَّى الصُّبْحَ فِي جَمَاعَةٍ فَكَأَنَّمَا صَلَّى اللَّيْلَ كُلَّهُ",
    narrator: "عثمان بن عفان",
    source: "صحيح مسلم",
    number: "656",
    url: "https://sunnah.com/muslim:656a",
  },
  fajrTwo: {
    text: "رَكْعَتَا الْفَجْرِ خَيْرٌ مِنَ الدُّنْيَا وَمَا فِيهَا",
    narrator: "عائشة",
    source: "صحيح مسلم",
    number: "725",
    url: "https://sunnah.com/muslim:725a",
  },
  bardayn: {
    text: "مَنْ صَلَّى الْبَرْدَيْنِ دَخَلَ الْجَنَّةَ",
    narrator: "أبو موسى الأشعري",
    source: "صحيح البخاري",
    number: "574",
    url: "https://sunnah.com/bukhari:574",
  },
  angels: {
    text: "مَا مِنْ يَوْمٍ يُصْبِحُ الْعِبَادُ فِيهِ إِلاَّ مَلَكَانِ يَنْزِلاَنِ فَيَقُولُ أَحَدُهُمَا اللَّهُمَّ أَعْطِ مُنْفِقًا خَلَفًا، وَيَقُولُ الآخَرُ اللَّهُمَّ أَعْطِ مُمْسِكًا تَلَفًا",
    narrator: "أبو هريرة",
    source: "صحيح البخاري",
    number: "1442",
    url: "https://sunnah.com/bukhari:1442",
  },
  adhanDua: {
    text: "لاَ يُرَدُّ الدُّعَاءُ بَيْنَ الأَذَانِ وَالإِقَامَةِ",
    narrator: "أنس بن مالك",
    source: "سنن أبي داود",
    number: "521",
    url: "https://sunnah.com/abudawud:521",
    grade: "صحيح (الألباني)",
  },
  adhanDuaT: {
    text: "الدُّعَاءَ لاَ يُرَدُّ بَيْنَ الأَذَانِ وَالإِقَامَةِ",
    narrator: "أنس بن مالك",
    source: "جامع الترمذي",
    number: "212",
    url: "https://sunnah.com/tirmidhi:212",
    grade: "صحيح (دار السلام)",
  },
  eveningHome: {
    text: "إِذَا كَانَ جُنْحُ اللَّيْلِ ـ أَوْ أَمْسَيْتُمْ ـ فَكُفُّوا صِبْيَانَكُمْ، فَإِنَّ الشَّيَاطِينَ تَنْتَشِرُ حِينَئِذٍ، فَإِذَا ذَهَبَ سَاعَةٌ مِنَ اللَّيْلِ فَحُلُّوهُمْ، وَأَغْلِقُوا الأَبْوَابَ، وَاذْكُرُوا اسْمَ اللَّهِ، فَإِنَّ الشَّيْطَانَ لاَ يَفْتَحُ بَابًا مُغْلَقًا",
    narrator: "جابر بن عبد الله",
    source: "صحيح البخاري",
    number: "3304",
    url: "https://sunnah.com/bukhari:3304",
  },
  eveningHomeM: {
    text: "غَطُّوا الإِنَاءَ وَأَوْكُوا السِّقَاءَ وَأَغْلِقُوا الْبَابَ وَأَطْفِئُوا السِّرَاجَ فَإِنَّ الشَّيْطَانَ لاَ يَحُلُّ سِقَاءً وَلاَ يَفْتَحُ بَابًا وَلاَ يَكْشِفُ إِنَاءً.",
    narrator: "جابر بن عبد الله",
    source: "صحيح مسلم",
    number: "2012",
    url: "https://sunnah.com/muslim:2012a",
  },
  fridayHour: {
    text: "ذَكَرَ يَوْمَ الْجُمُعَةِ فَقَالَ فِيهِ سَاعَةٌ لاَ يُوَافِقُهَا عَبْدٌ مُسْلِمٌ، وَهْوَ قَائِمٌ يُصَلِّي، يَسْأَلُ اللَّهَ تَعَالَى شَيْئًا إِلاَّ أَعْطَاهُ إِيَّاهُ",
    narrator: "أبو هريرة",
    source: "صحيح البخاري",
    number: "935",
    url: "https://sunnah.com/bukhari:935",
  },
  fridayHourAD: {
    text: "وَفِيهِ سَاعَةٌ لاَ يُصَادِفُهَا عَبْدٌ مُسْلِمٌ وَهُوَ يُصَلِّي يَسْأَلُ اللَّهَ حَاجَةً إِلاَّ أَعْطَاهُ إِيَّاهَا.",
    narrator: "أبو هريرة",
    source: "سنن أبي داود",
    number: "1046",
    url: "https://sunnah.com/abudawud:1046",
    grade: "صحيح (الألباني)",
  },
  hairNails: {
    text: "إِذَا دَخَلَتِ الْعَشْرُ وَأَرَادَ أَحَدُكُمْ أَنْ يُضَحِّيَ فَلاَ يَمَسَّ مِنْ شَعَرِهِ وَبَشَرِهِ شَيْئًا",
    narrator: "أم سلمة",
    source: "صحيح مسلم",
    number: "1977",
    url: "https://sunnah.com/muslim:1977c",
  },
  hairNails2: {
    text: "إِذَا رَأَيْتُمْ هِلاَلَ ذِي الْحِجَّةِ وَأَرَادَ أَحَدُكُمْ أَنْ يُضَحِّيَ فَلْيُمْسِكْ عَنْ شَعْرِهِ وَأَظْفَارِهِ",
    narrator: "أم سلمة",
    source: "صحيح مسلم",
    number: "1977",
    url: "https://sunnah.com/muslim:1977e",
  },
  lastTen: {
    text: "كَانَ النَّبِيُّ صلى الله عليه وسلم إِذَا دَخَلَ الْعَشْرُ شَدَّ مِئْزَرَهُ، وَأَحْيَا لَيْلَهُ، وَأَيْقَظَ أَهْلَهُ",
    narrator: "عائشة",
    source: "صحيح البخاري",
    number: "2024",
    url: "https://sunnah.com/bukhari:2024",
  },
  fastingShield: {
    text: "الصِّيَامُ جُنَّةٌ، فَلاَ يَرْفُثْ وَلاَ يَجْهَلْ، وَإِنِ امْرُؤٌ قَاتَلَهُ أَوْ شَاتَمَهُ فَلْيَقُلْ إِنِّي صَائِمٌ. مَرَّتَيْنِ",
    narrator: "أبو هريرة",
    source: "صحيح البخاري",
    number: "1894",
    url: "https://sunnah.com/bukhari:1894",
  },} as const;

type Card = Advice;

function more(card: Card, ...keys: Array<keyof typeof hadith>): Card {
  card.more = [...(card.more ?? []), ...keys.map((key) => hadith[key] as HadithRef)];
  return card;
}

function make(id: string, title: string, when: string, key: keyof typeof hadith): Card {
  return { id, title, when, ...hadith[key] };
}

export type AdviceContext = {
  now: number;
  timeZone: string;
  fajr: Date;
  sunrise: Date;
  dhuhr: Date;
  asr: Date;
  maghrib: Date;
  isha: Date;
  previousMaghrib: Date;
};

function parts(now: number, timeZone: string) {
  const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone }).format(now);
  const hijri = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", { day: "numeric", month: "numeric", timeZone }).formatToParts(now);
  return {
    weekday,
    hijriDay: Number(hijri.find((part) => part.type === "day")?.value),
    hijriMonth: Number(hijri.find((part) => part.type === "month")?.value),
  };
}

type DayParts = ReturnType<typeof parts>;

// Voluntary fasts that fall on a given day. Empty on days when fasting is not allowed or already obligatory.
function fastsOn({ weekday, hijriDay, hijriMonth }: DayParts) {
  const noFast = hijriMonth === 9 || (hijriMonth === 12 && hijriDay >= 10 && hijriDay <= 13) || (hijriMonth === 10 && hijriDay === 1);
  if (noFast) return [] as Array<{ id: string; title: string; benefit: string; key: keyof typeof hadith; second?: keyof typeof hadith }>;
  const list: Array<{ id: string; title: string; benefit: string; key: keyof typeof hadith; second?: keyof typeof hadith }> = [];
  if (hijriMonth === 12 && hijriDay === 9) list.push({ id: "arafah", title: "فضل صيام يوم عرفة", benefit: "يُرجى به تكفير السنة التي قبله والسنة التي بعده", key: "arafah" });
  if (hijriMonth === 1 && hijriDay === 10) list.push({ id: "ashura", title: "فضل صيام عاشوراء", benefit: "يُرجى به تكفير السنة التي قبله", key: "ashura" });
  if (hijriMonth === 1 && hijriDay === 9) list.push({ id: "tasua", title: "صيام تاسوعاء، التاسع من المحرم", benefit: "نوى النبي ﷺ صيام التاسع في العام المقبل", key: "muharram9" });
  if (hijriMonth === 1 && hijriDay !== 10 && hijriDay !== 9) list.push({ id: "muharram", title: "فضل الصيام في المحرم", benefit: "أفضل الصيام بعد رمضان شهر الله المحرم", key: "muharram" });
  if (hijriMonth === 10 && hijriDay >= 2) list.push({ id: "shawwal", title: "فضل صيام ست من شوال", benefit: "من صام رمضان ثم أتبعه ستاً من شوال كان كصيام الدهر", key: "shawwal" });
  if (hijriDay >= 13 && hijriDay <= 15) list.push({ id: "white", title: "فضل صيام الأيام البيض", benefit: "أوصى النبي ﷺ بصيام ثلاثة أيام من كل شهر، وهي الثالث عشر والرابع عشر والخامس عشر", key: "white", second: "whiteDays" });
  if (weekday === "Thu") list.push({ id: "thursday-fast", title: "فضل صيام يوم الخميس", benefit: "تُفتح فيه أبواب الجنة وتُعرض فيه الأعمال، وأحبَّ النبي ﷺ أن يُعرض عمله وهو صائم", key: "thursday", second: "thursdayFast" });
  if (weekday === "Mon") list.push({ id: "monday", title: "فضل صيام يوم الاثنين", benefit: "ففيه وُلد النبي ﷺ وأُنزل عليه", key: "monday" });
  return list;
}

const DAY = 24 * 60 * 60 * 1000;

// Only what applies at this moment, most relevant first. Nothing is shown outside its time.
//  - last third of the night until Fajr: night prayer
//  - after Isha until Fajr: the sleep sunnahs and the two prayers in congregation
//  - Fajr until sunrise, and Asr until Maghrib: al-Bardan
//  - Fajr until Dhuhr: the two angels
//  - 20 minutes after each adhan: the dua between adhan and iqama
//  - Maghrib until Isha: closing up the house
//  - Friday: the hour of acceptance
//  - 1-10 Dhul Hijjah: abstaining from hair and nails for the one sacrificing
//  - last ten nights of Ramadan: the Prophet's effort and waking his family
//  - fasting hours on a fast day: fasting is a shield
//  - 15 minutes after sunrise until 10 minutes before Dhuhr: Duha
//  - Fajr until Maghrib: Friday virtue and today's fast (if any)
//  - from Maghrib until Fajr: the next day's fast, with a reminder to prepare
//    (after midnight the "next day" is already today)
export function adviceForNow({ now, timeZone, fajr, sunrise, dhuhr, asr, maghrib, isha, previousMaghrib }: AdviceContext): Advice[] {
  const list: Card[] = [];
  const t = now;
  const today = parts(t, timeZone);
  const tomorrow = parts(t + DAY, timeZone);
  const beforeFajr = t < fajr.getTime();
  const daytime = t >= fajr.getTime() && t < maghrib.getTime();
  const evening = t >= maghrib.getTime();
  const beforeDhuhr = daytime && t < dhuhr.getTime();
  // The coming day, while it is still being prepared for: after Maghrib it is tomorrow, after midnight it is today.
  const coming = evening ? tomorrow : beforeFajr ? today : null;
  const comingWord = evening ? "غداً" : "اليوم";
  const mh = (p: DayParts, month: number, from: number, to = from) => p.hijriMonth === month && p.hijriDay >= from && p.hijriDay <= to;

  const nightLength = fajr.getTime() - previousMaghrib.getTime();
  const lastThirdStart = fajr.getTime() - nightLength / 3;
  const inLastThird = nightLength > 0 && t >= lastThirdStart && t < fajr.getTime();
  if (inLastThird) list.push(more(make("night", "فضل قيام الليل", "في الثلث الأخير من الليل ينزل ربنا إلى السماء الدنيا", "night"), "nightClose"));
  if (inLastThird && today.hijriMonth === 9) list.push(make("suhoor", "فضل السحور", "تسحّروا، ففي السحور بركة", "suhoor"));

  // Night, after Isha until Fajr: the sleep sunnahs and the two prayers in congregation.
  const night = t >= isha.getTime() || t < fajr.getTime();
  if (night) {
    list.push(more(make("kursi", "آية الكرسي قبل النوم", "من قرأها عند نومه لم يزل عليه من الله حافظ، ولم يقربه شيطان حتى يصبح", "kursi"), "kursiConfirm"));
    list.push(make("baqarah-end", "آخر آيتين من سورة البقرة", "من قرأهما في ليلة كفتاه", "baqarahEnd"));
    list.push(make("muawwidhat", "المعوذات قبل النوم", "يجمع كفيه وينفث فيهما ويقرأ الإخلاص والفلق والناس ثم يمسح بهما جسده، ثلاث مرات", "muawwidhat"));
    list.push(make("sleep-dua", "دعاء النوم والاستيقاظ", "يقوله إذا أوى إلى فراشه، ويقول إذا قام: الحمد لله الذي أحيانا", "sleepDua"));
  }
  if (t >= maghrib.getTime() || t < fajr.getTime()) list.push(make("jamaah", "العشاء والفجر في جماعة", "من صلى العشاء في جماعة فكأنما قام نصف الليل، ومن صلى الفجر في جماعة فكأنما قام الليل كله", "jamaah"));

  // Fajr until sunrise, and again from Asr until Maghrib: al-Bardan.
  const afterFajr = t >= fajr.getTime() && t < sunrise.getTime();
  const afterAsr = t >= asr.getTime() && t < maghrib.getTime();
  if (afterFajr) list.push(make("fajr-two", "ركعتا الفجر", "ركعتا سنة الفجر خير من الدنيا وما فيها", "fajrTwo"));
  if (afterFajr || afterAsr) list.push(make("bardayn", "البردان: الفجر والعصر", "من صلى البردين دخل الجنة، وهما الفجر والعصر", "bardayn"));

  // Morning: the two angels who call for the spender and against the miser.
  if (t >= fajr.getTime() && t < dhuhr.getTime()) list.push(make("angels", "الملَكان كل يوم", "مَلَكان ينزلان كل يوم: أحدهما يدعو للمنفق بالخلف، والآخر على الممسك بالتلف", "angels"));

  // Twenty minutes after each adhan: the dua between adhan and iqama.
  const iqamaWindow = 20 * 60 * 1000;
  const afterAdhan = (at: Date) => t >= at.getTime() && t < at.getTime() + iqamaWindow;
  if ([fajr, dhuhr, asr, maghrib, isha].some(afterAdhan)) list.push(more(make("adhan-dua", "الدعاء بين الأذان والإقامة", "الدعاء بين الأذان والإقامة لا يُرد", "adhanDua"), "adhanDuaT"));

  // From Maghrib until Isha: closing up the house.
  if (t >= maghrib.getTime() && t < isha.getTime()) list.push(more(make("evening-home", "إغلاق الأبواب وتغطية الآنية", "إذا أمسيت: اكفف صبيانك، وأغلق الباب واذكر اسم الله، وغطِّ الإناء وأطفئ السراج", "eveningHome"), "eveningHomeM"));

  const duhaStart = sunrise.getTime() + 15 * 60 * 1000;
  const duhaEnd = dhuhr.getTime() - 10 * 60 * 1000;
  if (t >= duhaStart && t < duhaEnd) list.push(make("duha", "فضل صلاة الضحى", "تُجزئ ركعتان من الضحى عن صدقة كل مفصل", "duha"));

  if (t >= fajr.getTime() && t < dhuhr.getTime()) list.push(more(make("adhkar-morning", "فضل أذكار الصباح", "علّم النبي ﷺ أصحابه ما يقولونه إذا أصبحوا", "morningAdhkar"), "basmala"));
  if (t >= asr.getTime() && t < maghrib.getTime()) list.push(more(make("adhkar-evening", "فضل أذكار المساء", "علّم النبي ﷺ أصحابه ما يقولونه إذا أمسوا", "eveningAdhkar"), "basmala"));

  if (daytime && today.weekday === "Fri") list.push(more(make("friday", "فضل يوم الجمعة", "اليوم الجمعة خير يوم طلعت عليه الشمس، فأكثِر من الصلاة على النبي ﷺ", "friday"), "fridaySalawat"));
  if (daytime && today.weekday === "Fri") list.push(more(make("friday-hour", "ساعة الإجابة يوم الجمعة", "فيها ساعة لا يوافقها عبد مسلم يسأل الله شيئاً إلا أعطاه، وأرجى ما تكون آخر ساعة قبل المغرب", "fridayHour"), "fridayHourAD"));
  if (daytime && today.weekday === "Thu") list.push(make("thursday", "فضل يوم الخميس", "تُفتح فيه أبواب الجنة", "thursday"));

  // Preparation for Friday: from Thursday Maghrib until Fajr on Friday.
  if (coming && coming.weekday === "Fri") list.push(make("friday-eve", "تجهّز للجمعة", evening ? "غداً الجمعة: اغتسل وبكّر، فمن راح في الساعة الأولى فكأنما قرّب بدنة" : "اليوم الجمعة: اغتسل وبكّر، فمن راح في الساعة الأولى فكأنما قرّب بدنة", "fridayEve"));

  // Ramadan
  if (coming && mh(coming, 9, 1)) list.push(make("ramadan-eve", `${comingWord} أول أيام رمضان`, "تُفتح فيه أبواب السماء وتُغلق أبواب جهنم", "ramadanEve"));
  if (daytime && today.hijriMonth === 9) list.push(more(make("ramadan", "فضل صيام رمضان", "من صامه إيماناً واحتساباً غُفر له ما تقدم من ذنبه، ومن فطّر صائماً فله مثل أجره", "ramadan"), "feeding"));
  if (daytime && today.hijriMonth === 9 && t >= maghrib.getTime() - 60 * 60 * 1000) list.push(more(make("iftar", "فضل تعجيل الفطر", "لا يزال الناس بخير ما عجّلوا الفطر، وكان النبي ﷺ يقول عند الإفطار دعاءً", "iftar"), "iftarDua"));
  const oddNight = (p: DayParts) => p.hijriMonth === 9 && [21, 23, 25, 27, 29].includes(p.hijriDay);
  if (coming && oddNight(coming)) list.push(more(make("qadr", "تحرَّ ليلة القدر", evening ? "الليلة ليلة وتر من العشر الأواخر، فادعُ بدعاء العفو" : "هذه الليلة ليلة وتر من العشر الأواخر، فادعُ بدعاء العفو", "qadr"), "qadrDua"));
  if (night && today.hijriMonth === 9 && today.hijriDay >= 21) list.push(make("last-ten", "اجتهاد النبي ﷺ في العشر الأواخر", "كان إذا دخل العشر شد مئزره وأحيا ليله وأيقظ أهله", "lastTen"));
  if (daytime && mh(today, 8, 1, 27)) list.push(make("shaban", "فضل الصيام في شعبان", "قالت عائشة: ما رأيته أكثر صياماً منه في شعبان", "shaban"));

  // Eid and Dhul Hijjah
  if (coming && mh(coming, 10, 1)) list.push(make("fitr-eve", `${comingWord} عيد الفطر`, "أدِّ زكاة الفطر قبل خروج الناس إلى صلاة العيد", "fitrEve"));
  if (beforeDhuhr && mh(today, 10, 1)) list.push(more(make("fitr-day", "سنة صباح عيد الفطر", "كُل تمرات قبل الخروج إلى الصلاة", "fitrDay"), "eidEat"));
  if (beforeDhuhr && mh(today, 12, 10)) list.push(more(make("adha-day", "سنة صباح عيد الأضحى", "ابدأ بالصلاة ثم الأضحية، ولا تأكل قبل الصلاة", "adhaDay"), "eidEat"));
  if (mh(today, 12, 1, 9) || (evening && mh(tomorrow, 12, 1))) list.push(more(make("ten-days", "فضل العشر الأوائل من ذي الحجة", "ما العمل في أيام العشر أفضل من العمل في هذه، فأكثِر من العمل الصالح", "tenDays"), "tenDays2"));
  if (mh(today, 12, 1, 10)) list.push(more(make("hair-nails", "الإمساك عن الشعر والأظفار لمن أراد الأضحية", "من أول ذي الحجة لا يأخذ من شعره ولا من أظفاره حتى يضحي", "hairNails"), "hairNails2"));
  if (daytime && mh(today, 12, 11, 13)) list.push(make("tashreeq", "أيام التشريق", "أيام أكل وشرب", "tashreeq"));

  // Fasting: today's fast until Maghrib, tomorrow's fast from Maghrib.
  const fastDay = daytime || beforeFajr ? today : tomorrow;
  const fastsTitle = daytime || beforeFajr ? "اليوم" : "غداً";
  for (const fast of fastsOn(fastDay)) {
    const prep = beforeFajr ? " · انوِ الصيام" : daytime ? "" : " · تجهّز بالنية والسحور";
    const card = make(fast.id, `${fastsTitle}: ${fast.title}`, `${fast.benefit}${prep}`, fast.key);
    if (fast.second) more(card, fast.second);
    list.push(card);
  }

  // On a fast day, the fasting itself is the reminder.
  if (daytime && (today.hijriMonth === 9 || fastsOn(today).length > 0)) list.push(make("fasting-shield", "الصيام جُنّة", "الصائم لا يرفث ولا يجهل، وإن شاتمه أحد قال: إني صائم", "fastingShield"));
  // On a Thursday fast the virtue hadith is inside the fasting card, so the separate virtue card goes.
  if (list.some((c) => c.id === "thursday-fast")) {
    const i = list.findIndex((c) => c.id === "thursday");
    if (i >= 0) list.splice(i, 1);
  }

  // One card for the whole of a sacred month: Quran 9:36 and the hadith that names the four sacred months.
  const sacredName = SACRED_MONTHS[today.hijriMonth];
  if (sacredName) {
    const card = make("sacred-month", `شهر ${sacredName}: من الأشهر الحرم`, "أحد الأشهر الحرم الأربعة، فاغتنمه بالعمل الصالح واجتناب الظلم", "sacredMonth");
    card.sacred = { month: sacredName, verse: SACRED_VERSE, ref: "سورة التوبة · الآية ٣٦", url: "https://quran.com/9/36" };
    list.push(card);
  }
  return list;
}
