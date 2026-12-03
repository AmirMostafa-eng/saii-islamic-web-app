const EGYPT = "EG";

// Some sources spell a governorate without the hamza or split it in two; normalise to the standard spelling.
const GOVERNORATE_ALIASES: Record<string, string> = {
  "الاسكندرية": "الإسكندرية",
  "الاسماعيلية": "الإسماعيلية",
  "اسوان": "أسوان",
  "اسيوط": "أسيوط",
  "الاقصر": "الأقصر",
  "بور سعيد": "بورسعيد",
};

export function formatGovernorate(area: string | null | undefined, countryCode: string | null | undefined) {
  const bare = (area ?? "").replace(/^محافظة\s+/, "").trim();
  if (!bare) return "";
  if ((countryCode ?? "").toUpperCase() !== EGYPT) return bare;
  return `محافظة ${GOVERNORATE_ALIASES[bare] ?? bare}`;
}

export function formatPlaceName(
  city: string | null | undefined,
  area: string | null | undefined,
  country: string | null | undefined,
  countryCode: string | null | undefined,
) {
  return [(city ?? "").trim(), formatGovernorate(area, countryCode), (country ?? "").trim()].filter(Boolean).join("، ");
}
