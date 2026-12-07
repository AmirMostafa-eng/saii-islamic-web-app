/**
 * Compass heading helpers for the qibla page.
 *
 * A plain `deviceorientation` event measures alpha from wherever the device
 * happened to start, so it must never be used as a compass reading: the arrow
 * would point anywhere while the badge claimed a live compass. Only an
 * absolute event (`deviceorientationabsolute`, or `absolute === true`) counts.
 * The one exception is iOS, which does not fire absolute events at all but
 * reports `webkitCompassHeading`, a heading already measured from true north.
 */

export type CompassSample = {
  type: string;
  absolute?: boolean;
  alpha?: number | null;
  webkitCompassHeading?: number | null;
};

export type CompassStatus = "idle" | "listening" | "active" | "unavailable" | "manual" | "unsupported";

export type CompassState = { status: CompassStatus; heading: number | null };

export const initialCompassState: CompassState = { status: "idle", heading: null };

/** How long to wait for an absolute reading before calling the sensor unavailable. */
export const COMPASS_SENSOR_TIMEOUT_MS = 1_500;

export function absoluteHeading(sample: CompassSample): number | null {
  const webkit = sample.webkitCompassHeading;
  // iOS: true-north heading, reported even though the event is not absolute.
  // Negative values mean the compass is unavailable or still calibrating.
  if (typeof webkit === "number" && Number.isFinite(webkit) && webkit >= 0) {
    return ((webkit % 360) + 360) % 360;
  }
  const absolute = sample.type === "deviceorientationabsolute" || sample.absolute === true;
  if (!absolute) return null;
  const alpha = sample.alpha;
  if (typeof alpha !== "number" || !Number.isFinite(alpha)) return null;
  return ((360 - alpha) % 360 + 360) % 360;
}

/** Apply one device-orientation event. Relative events leave the state untouched. */
export function compassSample(state: CompassState, sample: CompassSample): CompassState {
  if (state.status !== "listening" && state.status !== "unavailable" && state.status !== "active") return state;
  const heading = absoluteHeading(sample);
  if (heading === null) return state;
  return { status: "active", heading };
}

/** No absolute reading arrived while listening, so the device has no usable sensor. */
export function compassTimeout(state: CompassState): CompassState {
  return state.status === "listening" ? { status: "unavailable", heading: null } : state;
}

/** Degrees to turn the qibla arrow for the current dial heading. */
export function dialRotation(bearing: number, heading: number): number {
  return ((bearing - heading) % 360 + 360) % 360;
}
