// A short, simple summary of the main tajweed rules (riwayat Hafs 'an 'Asim).
// Explanations are written for this app. Examples are quoted from the Quran
// text already in the app (Tanzil, Uthmani) with their verse numbers.
// Tajweed is learned by listening to a teacher; this page is a reminder.

export type TajweedRule = {
  id: string;
  group: string;
  title: string;
  letters?: string;
  summary: string;
  example: string;
  verse: string;
};

export const tajweedRules: TajweedRule[] = [
  { id: "izhar", group: "أحكام النون الساكنة والتنوين", title: "الإظهار", letters: "ء ه ع ح غ خ", summary: "إذا جاء بعد النون الساكنة أو التنوين حرف من حروف الحلق، تُنطق النون واضحة من غير غنة.", example: "مَنۡ ءَامَنَ", verse: "2:62" },
  { id: "idgham-ghunna", group: "أحكام النون الساكنة والتنوين", title: "الإدغام بغنة", letters: "ي ن م و", summary: "تدخل النون الساكنة أو التنوين في الحرف الذي بعدها، ويُنطق معه غنة مدتها حركتان.", example: "مَن يَقُولُ", verse: "2:8" },
  { id: "idgham-no-ghunna", group: "أحكام النون الساكنة والتنوين", title: "الإدغام بغير غنة", letters: "ل ر", summary: "تدخل النون الساكنة أو التنوين في اللام أو الراء كاملاً، من غير غنة.", example: "مِّن رَّبِّهِمۡ", verse: "2:5" },
  { id: "iqlab", group: "أحكام النون الساكنة والتنوين", title: "الإقلاب", letters: "ب", summary: "إذا جاء بعد النون الساكنة أو التنوين حرف الباء، تُقلب النون ميماً مخفاة بغنة.", example: "مِنۢ بَعۡدِ", verse: "2:27" },
  { id: "ikhfa", group: "أحكام النون الساكنة والتنوين", title: "الإخفاء", letters: "ت ث ج د ذ ز س ش ص ض ط ظ ف ق ك", summary: "تُنطق النون بين الإظهار والإدغام، مع غنة، عند أحد خمسة عشر حرفاً.", example: "مِن قَبۡلِكَ", verse: "2:4" },
  { id: "ikhfa-shafawi", group: "أحكام الميم الساكنة", title: "الإخفاء الشفوي", letters: "ب", summary: "إذا جاء بعد الميم الساكنة باء، تُخفى الميم مع غنة.", example: "تَرۡمِيهِم بِحِجَارَةࣲ", verse: "105:4" },
  { id: "idgham-mithlayn", group: "أحكام الميم الساكنة", title: "الإدغام الشفوي", letters: "م", summary: "إذا جاء بعد الميم الساكنة ميم متحركة، تُدغم الأولى في الثانية بغنة.", example: "قُلُوبِهِم مَّرَضࣱ", verse: "2:10" },
  { id: "izhar-shafawi", group: "أحكام الميم الساكنة", title: "الإظهار الشفوي", letters: "باقي الحروف", summary: "إذا جاء بعد الميم الساكنة أي حرف غير الباء والميم، تُنطق الميم واضحة.", example: "عَلَيۡهِمۡ", verse: "1:7" },
  { id: "madd-tabii", group: "المدود", title: "المد الطبيعي", summary: "مد حرف المد (الألف أو الواو أو الياء) بمقدار حركتين، ولا يأتي بعده همز ولا سكون.", example: "قَالَ", verse: "2:30" },
  { id: "madd-muttasil", group: "المدود", title: "المد المتصل", summary: "يأتي حرف المد ثم همزة في الكلمة نفسها، ويُمد أربع أو خمس حركات.", example: "ٱلسَّمَآءِ", verse: "2:19" },
  { id: "madd-munfasil", group: "المدود", title: "المد المنفصل", summary: "يأتي حرف المد في آخر كلمة، ثم همزة في أول الكلمة التي بعدها، ويُمد أربع أو خمس حركات.", example: "وَمَآ أُنزِلَ", verse: "2:4" },
  { id: "madd-lazim", group: "المدود", title: "المد اللازم", summary: "يأتي بعد حرف المد سكون أصلي ثابت، ويُمد ست حركات.", example: "ٱلضَّآلِّينَ", verse: "1:7" },
  { id: "qalqala", group: "صفات الحروف", title: "القلقلة", letters: "ق ط ب ج د", summary: "اهتزاز خفيف في الصوت عند النطق بأحد هذه الحروف وهي ساكنة.", example: "ٱلۡفَلَقِ", verse: "113:1" },
  { id: "ghunna", group: "صفات الحروف", title: "الغنة", letters: "ن م", summary: "صوت يخرج من الأنف مدته حركتان، وتظهر أكثر ما تظهر في النون والميم المشددتين.", example: "إِنَّ ٱلَّذِينَ", verse: "2:6" },
];
