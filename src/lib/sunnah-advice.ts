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
  maghrib: Date;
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
  if (noFast) return [] as Array<{ id: string; title: string; key: keyof typeof hadith }>;
  const list: Array<{ id: string; title: string; key: keyof typeof hadith }> = [];
  if (hijriMonth === 12 && hijriDay === 9) list.push({ id: "arafah", title: "صيام يوم عرفة", key: "arafah" });
  if (hijriMonth === 1 && hijriDay === 10) list.push({ id: "ashura", title: "صيام عاشوراء", key: "ashura" });
  if (hijriMonth === 1 && hijriDay !== 10) list.push({ id: "muharram", title: "الصيام في المحرم", key: "muharram" });
  if (hijriMonth === 10 && hijriDay >= 2) list.push({ id: "shawwal", title: "صيام ست من شوال", key: "shawwal" });
  if (hijriDay >= 13 && hijriDay <= 15) list.push({ id: "white", title: "صيام الأيام البيض", key: "white" });
  if (weekday === "Mon") list.push({ id: "monday", title: "صيام يوم الاثنين", key: "monday" });
  return list;
}

const DAY = 24 * 60 * 60 * 1000;

// Only what applies at this moment, most relevant first. Nothing is shown outside its time.
//  - last third of the night until Fajr: night prayer
//  - 15 minutes after sunrise until 10 minutes before Dhuhr: Duha
//  - Fajr until Maghrib: Friday virtue and today's fast (if any)
//  - from Maghrib until Fajr: the next day's fast, with a reminder to prepare
//    (after midnight the "next day" is already today)
export function adviceForNow({ now, timeZone, fajr, sunrise, dhuhr, maghrib, previousMaghrib }: AdviceContext): Advice[] {
  const list: Advice[] = [];
  const t = now;

  const nightLength = fajr.getTime() - previousMaghrib.getTime();
  const lastThirdStart = fajr.getTime() - nightLength / 3;
  if (nightLength > 0 && t >= lastThirdStart && t < fajr.getTime()) {
    list.push(make("night", "قيام الليل", "الثلث الأخير من الليل", "night"));
  }
  const duhaStart = sunrise.getTime() + 15 * 60 * 1000;
  const duhaEnd = dhuhr.getTime() - 10 * 60 * 1000;
  if (t >= duhaStart && t < duhaEnd) list.push(make("duha", "صلاة الضحى", "من بعد الشروق بربع ساعة إلى قبيل الظهر", "duha"));

  const today = parts(t, timeZone);
  const beforeFajr = t < fajr.getTime();
  const daytime = t >= fajr.getTime() && t < maghrib.getTime();
  const evening = t >= maghrib.getTime();

  if (daytime && today.weekday === "Fri") list.push(make("friday", "فضل يوم الجمعة", "اليوم الجمعة", "friday"));
  if (daytime && today.weekday === "Thu") list.push(make("thursday", "فضل يوم الخميس", "اليوم الخميس: تُفتح أبواب الجنة", "thursday"));

  // Preparation for Friday: from Thursday Maghrib until Fajr on Friday.
  if (beforeFajr && today.weekday === "Fri") list.push(make("friday-eve", "تجهّز للجمعة", "اليوم الجمعة: اغتسل وبكّر إلى الصلاة", "fridayEve"));
  if (evening && parts(t + DAY, timeZone).weekday === "Fri") list.push(make("friday-eve", "تجهّز للجمعة", "غداً الجمعة: تجهّز بالغسل والتبكير", "fridayEve"));

  if (daytime || beforeFajr) {
    for (const fast of fastsOn(today)) {
      list.push(make(fast.id, `اليوم: ${fast.title}`, beforeFajr ? "اليوم يوم صيام، انوِ الصيام" : "اليوم يوم صيام", fast.key));
    }
  } else if (evening) {
    for (const fast of fastsOn(parts(t + DAY, timeZone))) {
      list.push(make(fast.id, `غداً: ${fast.title}`, "غداً يوم صيام، تجهّز بالنية والسحور", fast.key));
    }
  }
  return list;
}
