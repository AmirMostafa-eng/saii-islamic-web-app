// Time-based sunnah reminders for the home page.
// Every text is the Arabic wording from Sahih al-Bukhari or Sahih Muslim,
// copied from sunnah.com. Only the Prophet's words (or the narrator's
// wording of the Prophet's advice) are shown, with book and hadith number.

export type Advice = {
  id: string;
  title: string;
  when: string;
  text: string;
  narrator: string;
  source: string;
  number: string;
  url: string;
};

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
} as const;

function make(id: string, title: string, when: string, key: keyof typeof hadith): Advice {
  return { id, title, when, ...hadith[key] };
}

export type AdviceContext = {
  now: number;
  timeZone: string;
  fajr: Date;
  sunrise: Date;
  dhuhr: Date;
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

// Advice for the current moment first, then the rest of today's.
export function adviceForNow({ now, timeZone, fajr, sunrise, dhuhr, previousMaghrib }: AdviceContext): Advice[] {
  const { weekday, hijriDay, hijriMonth } = parts(now, timeZone);
  const list: Advice[] = [];

  const nightLength = fajr.getTime() - previousMaghrib.getTime();
  const lastThirdStart = fajr.getTime() - nightLength / 3;
  const duhaStart = sunrise.getTime() + 15 * 60 * 1000;
  const duhaEnd = dhuhr.getTime() - 10 * 60 * 1000;
  const inLastThird = nightLength > 0 && now >= lastThirdStart && now < fajr.getTime();
  const inDuha = now >= duhaStart && now < duhaEnd;

  if (inLastThird) list.push(make("night", "قيام الليل", "الثلث الأخير من الليل", "night"));
  if (inDuha) list.push(make("duha", "صلاة الضحى", "الآن وقت الضحى", "duha"));

  if (hijriMonth === 12 && hijriDay === 9) list.push(make("arafah", "صيام يوم عرفة", "اليوم التاسع من ذي الحجة", "arafah"));
  if (hijriMonth === 1 && hijriDay === 10) list.push(make("ashura", "صيام عاشوراء", "اليوم العاشر من المحرم", "ashura"));
  if (hijriMonth === 1 && hijriDay !== 10) list.push(make("muharram", "الصيام في المحرم", "شهر الله المحرم", "muharram"));
  if (hijriMonth === 10 && hijriDay >= 2) list.push(make("shawwal", "ست من شوال", "شهر شوال", "shawwal"));
  if (hijriDay >= 13 && hijriDay <= 15 && !(hijriMonth === 12 && hijriDay >= 11 && hijriDay <= 13)) {
    list.push(make("white", "صيام الأيام البيض", "الثالث عشر والرابع عشر والخامس عشر من الشهر الهجري", "white"));
  }
  if (weekday === "Mon") list.push(make("monday", "صيام يوم الاثنين", "اليوم الاثنين", "monday"));
  if (weekday === "Thu") list.push(make("thursday", "فضل يوم الخميس", "اليوم الخميس: تُعرض الأعمال وتُفتح أبواب الجنة", "thursday"));
  if (weekday === "Fri") list.push(make("friday", "فضل يوم الجمعة", "اليوم الجمعة", "friday"));

  if (!inDuha) list.push(make("duha-day", "صلاة الضحى", "من بعد الشروق بربع ساعة إلى قبيل الظهر", "duha"));
  if (!inLastThird) list.push(make("night-day", "قيام الليل", "الثلث الأخير من الليل", "night"));
  const noFast = hijriMonth === 9 || (hijriMonth === 12 && hijriDay >= 10 && hijriDay <= 13) || (hijriMonth === 10 && hijriDay === 1);
  const fasting = new Set(["arafah", "ashura", "muharram", "shawwal", "white", "monday", "thursday"]);
  return noFast ? list.filter((item) => !fasting.has(item.id)) : list;
}
