import { NextRequest, NextResponse } from "next/server";

type ReverseGeocodeResult = {
  city?: string;
  locality?: string;
  principalSubdivision?: string;
  countryName?: string;
};

export async function GET(request: NextRequest) {
  const lat = Number(request.nextUrl.searchParams.get("lat"));
  const lng = Number(request.nextUrl.searchParams.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return NextResponse.json({ name: null }, { status: 400 });
  }

  const url = new URL("https://api.bigdatacloud.net/data/reverse-geocode-client");
  url.searchParams.set("latitude", String(lat));
  url.searchParams.set("longitude", String(lng));
  url.searchParams.set("localityLanguage", "ar");

  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      next: { revalidate: 86_400 },
      signal: AbortSignal.timeout(6_000),
    });
    if (!response.ok) throw new Error(`Reverse geocoding returned ${response.status}`);
    const payload = (await response.json()) as ReverseGeocodeResult;
    const city = (payload.city || payload.locality || "").trim();
    const rawArea = (payload.principalSubdivision || "").trim();
    const bareArea = rawArea.replace(/^محافظة\s+/, "").trim();
    // When the governorate carries the city's own name, keep "محافظة" so the two are told apart.
    const area = bareArea === city ? (bareArea && rawArea !== bareArea ? `محافظة ${bareArea}` : "") : bareArea;
    const country = (payload.countryName || "").trim();
    const name = [city, area, country].filter(Boolean).join("، ");
    if (!name) throw new Error("No place name in the response");
    return NextResponse.json({ name }, {
      headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" },
    });
  } catch {
    return NextResponse.json({ name: null, error: "تعذّر تحديد اسم المدينة" }, { status: 502 });
  }
}
