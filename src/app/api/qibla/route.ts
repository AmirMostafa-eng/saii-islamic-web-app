import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const latitude = Number(params.get("lat"));
  const longitude = Number(params.get("lng"));
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    return NextResponse.json({ success: false, error: "Invalid coordinates" }, { status: 400 });
  }

  const query = new URLSearchParams({ lat: String(latitude), lng: String(longitude) });
  try {
    const response = await fetch(`https://ummahapi.com/api/qibla?${query.toString()}`, {
      headers: { Accept: "application/json" },
      next: { revalidate: 86_400 },
      signal: AbortSignal.timeout(7_000),
    });
    if (!response.ok) throw new Error(`Upstream returned ${response.status}`);
    const payload: unknown = await response.json();
    if (!isRecord(payload) || payload.success !== true || !isRecord(payload.data)) {
      throw new Error("Unexpected Qibla response");
    }
    const bearing = payload.data.qibla_direction;
    const distance = payload.data.distance_km;
    if (typeof bearing !== "number" || typeof distance !== "number") throw new Error("Qibla values are missing");
    return NextResponse.json(payload, {
      headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=86400" },
    });
  } catch {
    return NextResponse.json({ success: false, error: "Qibla service is unavailable" }, { status: 502 });
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
