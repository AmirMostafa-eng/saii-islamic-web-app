import { NextRequest, NextResponse } from "next/server";

const methodAliases: Record<string, string> = {
  Egyptian: "Egyptian",
  MuslimWorldLeague: "MuslimWorldLeague",
  UmmAlQura: "UmmAlQura",
  Karachi: "Karachi",
  NorthAmerica: "NorthAmerica",
};
const schools = new Set(["Shafi", "Hanafi"]);
const latitudeRules = new Set(["MiddleOfTheNight", "SeventhOfTheNight", "TwilightAngle"]);

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const latitude = Number(params.get("lat"));
  const longitude = Number(params.get("lng"));
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    return NextResponse.json({ success: false, error: "Invalid coordinates" }, { status: 400 });
  }

  const method = methodAliases[params.get("method") ?? "Egyptian"] ?? "Egyptian";
  const school = params.get("madhab") ?? "Shafi";
  const highLatitudeRule = params.get("highLatitudeRule") ?? "MiddleOfTheNight";
  if (!schools.has(school) || !latitudeRules.has(highLatitudeRule)) {
    return NextResponse.json({ success: false, error: "Invalid calculation settings" }, { status: 400 });
  }

  const month = Number(params.get("month"));
  const year = Number(params.get("year"));
  const isMonth = Number.isInteger(month) && month >= 1 && month <= 12 && Number.isInteger(year) && year >= 1900 && year <= 2100;
  const path = isMonth ? "/api/prayer-times/month" : "/api/prayer-times";
  const query = new URLSearchParams({
    lat: String(latitude),
    lng: String(longitude),
    method,
    madhab: school,
    highLatitudeRule,
  });
  const timezone = params.get("timezone");
  if (timezone) query.set("timezone", timezone);
  if (isMonth) {
    query.set("month", String(month));
    query.set("year", String(year));
  } else {
    const date = params.get("date");
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) query.set("date", date);
  }

  try {
    const response = await fetch(`https://ummahapi.com${path}?${query.toString()}`, {
      headers: { Accept: "application/json" },
      next: { revalidate: isMonth ? 86_400 : 300 },
      signal: AbortSignal.timeout(7_000),
    });
    if (!response.ok) throw new Error(`Upstream returned ${response.status}`);
    const payload: unknown = await response.json();
    if (!isRecord(payload) || payload.success !== true || !isRecord(payload.data)) {
      throw new Error("Unexpected prayer-time response");
    }
    return NextResponse.json(payload, {
      headers: { "Cache-Control": isMonth ? "public, s-maxage=86400, stale-while-revalidate=3600" : "public, s-maxage=300, stale-while-revalidate=600" },
    });
  } catch {
    return NextResponse.json({ success: false, error: "Prayer-time service is unavailable" }, { status: 502 });
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
