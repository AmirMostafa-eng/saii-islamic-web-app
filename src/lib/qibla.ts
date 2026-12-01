import { Coordinates, Qibla } from "adhan";
import type { PrayerLocation } from "@/lib/storage";

const kaaba = { latitude: 21.4225241, longitude: 39.8261818 };

export type QiblaResult = {
  bearing: number;
  distanceKm: number;
  source: "ummahapi" | "local";
};

export function localQibla(location: PrayerLocation): QiblaResult {
  const bearing = Qibla(new Coordinates(location.latitude, location.longitude));
  const distanceKm = greatCircleDistance(location.latitude, location.longitude, kaaba.latitude, kaaba.longitude);
  return { bearing, distanceKm, source: "local" };
}

export async function fetchQibla(location: PrayerLocation): Promise<QiblaResult> {
  const query = new URLSearchParams({ lat: String(location.latitude), lng: String(location.longitude) });
  try {
    const response = await fetch(`/api/qibla?${query.toString()}`, { signal: AbortSignal.timeout(8_000) });
    if (!response.ok) throw new Error("Qibla API response failed");
    const payload = (await response.json()) as {
      success: boolean;
      data?: { qibla_direction?: number; distance_km?: number };
    };
    const bearing = payload.data?.qibla_direction;
    const distanceKm = payload.data?.distance_km;
    if (!payload.success || !Number.isFinite(bearing) || !Number.isFinite(distanceKm)) throw new Error("Qibla values are missing");
    return { bearing: bearing as number, distanceKm: distanceKm as number, source: "ummahapi" };
  } catch {
    return localQibla(location);
  }
}

function greatCircleDistance(lat1: number, lon1: number, lat2: number, lon2: number) {
  const earthRadiusKm = 6_371.0088;
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const deltaLat = radians(lat2 - lat1);
  const deltaLon = radians(lon2 - lon1);
  const a = Math.sin(deltaLat / 2) ** 2 + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(deltaLon / 2) ** 2;
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatBearing(value: number) {
  return new Intl.NumberFormat("ar-EG", { maximumFractionDigits: 0 }).format(Math.round(value));
}

export function formatDistance(value: number) {
  return new Intl.NumberFormat("ar-EG", { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(value);
}
