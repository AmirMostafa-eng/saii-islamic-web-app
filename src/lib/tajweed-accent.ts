// One place for the accent colour used to mark the word carrying a rule
// inside the Quran examples. Change TAJWEED_ACCENT to switch versions:
//   "single" — the same colour for every rule
//   "group"  — one colour per rule group
// Contrast is measured against the example panel background
// (surface-canvas #F8F2E2 in light, surface-night-canvas #071A20 in dark).

export const TAJWEED_ACCENT: "single" | "group" = "single";

// gold family from the app palette: gold #8A6212 on light (4.9:1), #E8B04A on dark (9.1:1)
const single = "text-[#8A6212] dark:text-[#E8B04A]";

const byGroup: Record<string, string> = {
  "أحكام النون الساكنة والتنوين": "text-[#8A6212] dark:text-[#E8B04A]", // gold, 4.9 / 9.1
  "أحكام الميم الساكنة": "text-[#1F7488] dark:text-[#7FD1D8]", // teal, 4.8 / 10.2
  "المدود": "text-[#1E40AF] dark:text-[#A9C4FF]", // blue, 7.8 / 10.2
  "أحكام لام أل": "text-[#7A2E8E] dark:text-[#D3B6F5]", // purple, 7.2 / 10.0
  "صفات الحروف": "text-[#8C1D1D] dark:text-[#F5A3A3]", // maroon, 8.1 / 9.0
  "الوقف والابتداء": "text-[#96480A] dark:text-[#F5C48A]", // brown, 5.8 / 11.2
};

export function accentFor(group: string): string {
  return TAJWEED_ACCENT === "single" ? single : (byGroup[group] ?? single);
}
