import { Coordinates, Qibla } from "adhan";
import type { PrayerLocation } from "@/lib/storage";

const kaaba = { latitude: 21.4225241, longitude: 39.8261818 };

export type QiblaResult = {
  bearing: number;
  distanceKm: number;
  source: "local";
};

export function localQibla(location: PrayerLocation): QiblaResult {
  const bearing = Qibla(new Coordinates(location.latitude, location.longitude));
  const distanceKm = greatCircleDistance(location.latitude, location.longitude, kaaba.latitude, kaaba.longitude);
  return { bearing, distanceKm, source: "local" };
}

// Qibla is a bearing from the coordinates to the Kaaba: no server is needed for it,
// and the app has to answer it with no network, so the local calculation is the only
// path. Kept as an async function so call sites do not change.
export async function fetchQibla(location: PrayerLocation): Promise<QiblaResult> {
  return localQibla(location);
}

function greatCircleDistance(lat1: number, lon1: number, lat2: number, lon2: number) {
  const earthRadiusKm = 6_371.0088;
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const deltaLat = radians(lat2 - lat1);
  const deltaLon = radians(lon2 - lon1);
  const a = Math.sin(deltaLat / 2) ** 2 + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(deltaLon / 2) ** 2;
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatBearing(value: number, locale: "ar" | "en" = "ar") {
  return new Intl.NumberFormat(locale === "en" ? "en-US" : "ar-EG", { maximumFractionDigits: 0 }).format(Math.round(value));
}

export function formatDistance(value: number, locale: "ar" | "en" = "ar") {
  return new Intl.NumberFormat(locale === "en" ? "en-US" : "ar-EG", { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(value);
}
