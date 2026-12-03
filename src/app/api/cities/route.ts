import { NextRequest, NextResponse } from "next/server";
import { formatGovernorate } from "@/lib/place-name";

type OpenMeteoResult = {
  id?: number;
  name?: string;
  latitude?: number;
  longitude?: number;
  timezone?: string;
  country?: string;
  country_code?: string;
  admin1?: string;
};

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (query.length < 2 || query.length > 80) return NextResponse.json({ results: [] });

  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.searchParams.set("name", query);
  url.searchParams.set("count", "6");
  url.searchParams.set("language", "ar");
  url.searchParams.set("format", "json");

  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      next: { revalidate: 3_600 },
      signal: AbortSignal.timeout(6_000),
    });
    if (!response.ok) throw new Error(`Geocoding returned ${response.status}`);
    const payload = (await response.json()) as { results?: OpenMeteoResult[] };
    const results = (payload.results ?? [])
      .filter((place) => Number.isFinite(place.latitude) && Number.isFinite(place.longitude) && place.timezone)
      .map((place) => ({
        id: place.id,
        name: place.name ?? "",
        area: formatGovernorate(place.admin1, place.country_code),
        country: place.country ?? "",
        latitude: place.latitude,
        longitude: place.longitude,
        timezone: place.timezone,
      }));
    return NextResponse.json({ results }, {
      headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" },
    });
  } catch {
    return NextResponse.json({ results: [], error: "تعذّر البحث عن المدينة الآن" }, { status: 502 });
  }
}
