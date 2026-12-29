"use client";

import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { compassSample, compassTimeout, COMPASS_SENSOR_TIMEOUT_MS, dialRotation, initialCompassState, type CompassSample, type CompassState } from "@/lib/compass-heading";
import { fetchQibla, formatBearing, formatDistance, localQibla, type QiblaResult } from "@/lib/qibla";
import { formatMessage } from "@/lib/i18n";
import { defaultSettings, getSettings, updateSettings, type PrayerLocation, type PrayerSettings } from "@/lib/storage";

export function QiblaPage() {
  const { locale, t } = useLanguage();
  const copy = t.pages.qibla;
  const [settings, setSettings] = useState<PrayerSettings>(defaultSettings);
  const [nowLoading, setNowLoading] = useState(false);
  const [locationMessage, setLocationMessage] = useState("");
  const [compass, setCompass] = useState<CompassState>(initialCompassState);
  const [manualHeading, setManualHeading] = useState(0);
  const [apiResult, setApiResult] = useState<QiblaResult | null>(null);
  const fallback = useMemo(() => localQibla(settings.location), [settings.location]);
  const qibla = apiResult ?? fallback;
  const dialHeading = compass.heading ?? manualHeading;

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setSettings(getSettings()));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    let active = true;
    fetchQibla(settings.location).then((result) => {
      if (active) setApiResult(result);
    });
    return () => { active = false; };
  }, [settings.location]);

  useEffect(() => {
    // Listen on both names: the absolute event where the browser fires one, and
    // the plain event for iOS, whose webkitCompassHeading is already absolute.
    // Relative samples are dropped by compassSample, never shown as a heading.
    if (compass.status !== "listening" && compass.status !== "unavailable" && compass.status !== "active") return;
    const listener = (event: Event) => {
      setCompass((current) => compassSample(current, event as unknown as CompassSample));
    };
    const eventNames = ["deviceorientationabsolute", "deviceorientation"] as const;
    eventNames.forEach((name) => window.addEventListener(name, listener));
    const timer = compass.status === "listening"
      ? window.setTimeout(() => setCompass(compassTimeout), COMPASS_SENSOR_TIMEOUT_MS)
      : null;
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      eventNames.forEach((name) => window.removeEventListener(name, listener));
    };
  }, [compass.status]);

  function activateCompass() {
    const Orientation = window.DeviceOrientationEvent as typeof DeviceOrientationEvent & {
      requestPermission?: () => Promise<"granted" | "denied">;
    };
    if (!Orientation) {
      setCompass({ status: "unsupported", heading: null });
      return;
    }
    if (typeof Orientation.requestPermission === "function") {
      void Orientation.requestPermission().then((permission) => {
        if (permission === "granted") {
          setCompass({ status: "listening", heading: null });
          setLocationMessage("");
        } else {
          setCompass({ status: "manual", heading: null });
          setLocationMessage(copy.permissionDenied);
        }
      }).catch(() => {
        setCompass({ status: "manual", heading: null });
        setLocationMessage(copy.compassFailed);
      });
      return;
    }
    if (!("ondeviceorientationabsolute" in window) && !("ondeviceorientation" in window)) {
      setCompass({ status: "unsupported", heading: null });
      return;
    }
    setCompass({ status: "listening", heading: null });
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setLocationMessage(copy.geolocationUnavailable);
      return;
    }
    setNowLoading(true);
    setLocationMessage(copy.locating);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const location: PrayerLocation = {
          name: copy.myLocation,
          latitude: coords.latitude,
          longitude: coords.longitude,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
        };
        updateSettings({ location });
        setSettings((previous) => ({ ...previous, location }));
        setLocationMessage(copy.locationSaved);
        setNowLoading(false);
      },
      () => {
        setLocationMessage(copy.locationFailed);
        setNowLoading(false);
      },
      { enableHighAccuracy: false, timeout: 8_000, maximumAge: 60_000 },
    );
  }

  const live = compass.status === "active" && compass.heading !== null;
  const sensorMissing = compass.status === "unavailable" || compass.status === "unsupported";
  const compassBadge = live ? copy.badgeLive : sensorMissing ? copy.badgeMissing : copy.badgeFixed;
  const compassButtonLabel = compass.status === "active" ? copy.buttonActive : compass.status === "listening" ? copy.buttonChecking : compass.status === "unavailable" ? copy.buttonRetry : copy.buttonActivate;
  const compassNote = live
    ? copy.noteLive
    : sensorMissing
      ? copy.noteMissing
      : compass.status === "listening"
        ? copy.noteChecking
        : copy.noteManual;
  const ordinal = Math.round(qibla.bearing);
  const direction = ordinal >= 45 && ordinal < 135 ? t.compass.ne : ordinal >= 135 && ordinal < 225 ? t.compass.se : ordinal >= 225 && ordinal < 315 ? t.compass.sw : t.compass.nw;

  return (
    <div className="mx-auto max-w-5xl space-y-6 lg:space-y-8">
      <div className="text-center sm:text-end">
        <p className="mb-1 text-sm font-semibold text-gold">{copy.kicker}</p>
        <h1 className="text-2xl font-bold text-primary-900 dark:text-ink-night sm:text-3xl">{copy.title}</h1>
        <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">{copy.subtitle}</p>
      </div>

      <section className="grid items-center gap-6 rounded-[28px] border border-outline bg-surface p-5 shadow-calm dark:border-outline-night dark:bg-surface-night sm:p-8 lg:grid-cols-[1fr_20rem]" aria-labelledby="qibla-direction-title">
        <div className="flex flex-col items-center text-center">
          <p className="text-xs font-semibold text-ink-muted dark:text-ink-night-muted">{settings.location.name}</p>
          <h2 id="qibla-direction-title" className="mt-2 text-xl font-bold text-primary-900 dark:text-ink-night">{direction} · {formatBearing(qibla.bearing, locale)}°</h2>
          <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">{formatMessage(copy.distanceToKaaba, { distance: formatDistance(qibla.distanceKm, locale) })}</p>

          <CompassDial bearing={qibla.bearing} heading={dialHeading} badge={compassBadge} />

          <div className="flex flex-wrap justify-center gap-3">
            <button type="button" onClick={activateCompass} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary-700 px-5 text-sm font-bold text-white transition hover:bg-primary-900">
              <Icon name="compass" className="size-4" />{compassButtonLabel}
            </button>
            <button type="button" onClick={useCurrentLocation} disabled={nowLoading} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-outline px-5 text-sm font-semibold text-primary-900 transition hover:border-primary-300 disabled:opacity-60 dark:border-outline-night dark:text-primary-300">
              <Icon name="location" className="size-4" />{nowLoading ? copy.locatingShort : copy.useCurrentLocation}
            </button>
          </div>

          {compass.status !== "active" && (
            <div className="mt-5 w-full max-w-sm rounded-2xl bg-surface-canvas p-4 text-start dark:bg-surface-night-canvas">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="manual-heading" className="text-xs font-semibold text-ink-muted dark:text-ink-night-muted">{copy.manualLabel}</label>
                <span className="text-xs tabular-nums text-ink-muted dark:text-ink-night-muted" dir="ltr">{formatBearing(manualHeading, locale)}°</span>
              </div>
              <input id="manual-heading" type="range" min={0} max={359} step={1} value={manualHeading} onChange={(event) => { setManualHeading(Number(event.target.value)); setCompass((current) => ({ ...current, status: "manual" })); }} className="mt-3 h-6 w-full accent-primary-700" />
              <p className="mt-1 text-xs leading-6 text-ink-muted dark:text-ink-night-muted">{copy.manualHint}</p>
            </div>
          )}
          <p role="status" className="mt-3 min-h-6 text-xs text-ink-muted dark:text-ink-night-muted">{locationMessage || compassNote}</p>
        </div>

        <aside className="space-y-4 border-t border-outline pt-5 text-start dark:border-outline-night lg:border-e lg:border-t-0 lg:pe-7 lg:pt-0" aria-label={copy.asideAria}>
          <div className="rounded-2xl bg-primary-100 p-4 dark:bg-surface-night-high">
            <p className="text-xs font-semibold text-primary-700 dark:text-primary-300">{copy.trueNorth}</p>
            <p className="mt-1 text-3xl font-bold text-primary-900 dark:text-primary-300">{formatBearing(qibla.bearing, locale)}°</p>
            <p className="mt-1 text-xs text-ink-muted dark:text-ink-night-muted">{copy.computedLocally}</p>
          </div>
          <div className="rounded-2xl border border-outline p-4 dark:border-outline-night">
            <p className="text-sm font-bold text-primary-900 dark:text-ink-night">{copy.accuracyTitle}</p>
            <p className="mt-2 text-xs leading-6 text-ink-muted dark:text-ink-night-muted">{copy.accuracyText}</p>
          </div>
          <p className="hidden rounded-2xl border border-outline px-4 py-3 text-xs leading-6 text-ink-muted dark:border-outline-night dark:text-ink-night-muted lg:block">{copy.desktopNote}</p>
        </aside>
      </section>
      <p className="text-center text-xs text-ink-muted dark:text-ink-night-muted">{copy.footer}</p>
    </div>
  );
}

function CompassDial({ bearing, heading, badge }: { bearing: number; heading: number; badge: string }) {
  const { locale, t } = useLanguage();
  const copy = t.pages.qibla;
  const rotation = dialRotation(bearing, heading);
  return (
    <div className="relative my-7 grid size-64 place-items-center rounded-full border border-outline bg-[radial-gradient(circle_at_center,#fff_0%,#F8F2E2_68%,#E4EFF1_100%)] shadow-inner dark:border-outline-night dark:bg-[radial-gradient(circle_at_center,#15404D_0%,#0E2A33_70%,#071A20_100%)] sm:size-72" aria-label={formatMessage(copy.dialAria, { bearing: formatBearing(bearing, locale) })}>
      <div className="absolute inset-3 rounded-full border border-primary-300/60 dark:border-outline-night-strong" />
      <div className="absolute inset-7 rounded-full border border-outline/70 dark:border-outline-night" />
      <div className="absolute top-4 text-xs font-bold text-primary-900 dark:text-primary-300">{copy.northShort}</div>
      <div className="absolute bottom-4 text-xs font-semibold text-ink-muted dark:text-ink-night-muted">{copy.southShort}</div>
      <div className="absolute left-5 text-xs font-semibold text-ink-muted dark:text-ink-night-muted">{copy.westShort}</div>
      <div className="absolute right-5 text-xs font-semibold text-ink-muted dark:text-ink-night-muted">{copy.eastShort}</div>
      <div className="grid size-20 place-items-center rounded-full border border-gold/40 bg-gold-light text-gold shadow-calm dark:border-[#E8B04A]/40 dark:bg-surface-night-high dark:text-[#E8B04A]">
        <span className="text-center text-sm font-bold">{copy.kaaba}<br /><span className="text-[10px] font-medium">{copy.makkah}</span></span>
      </div>
      <div className="pointer-events-none absolute inset-0 transition-transform duration-200" style={{ transform: `rotate(${rotation}deg)` }} aria-hidden="true">
        <div className="absolute left-1/2 top-10 h-[calc(50%-3rem)] w-1 -translate-x-1/2 rounded-full bg-gold shadow-[0_0_14px_rgba(143,110,11,0.25)] dark:bg-[#E8B04A]" />
        <div className="absolute left-1/2 top-7 -translate-x-1/2 text-gold dark:text-[#E8B04A]">◆</div>
      </div>
      <span className="absolute bottom-[5.4rem] rounded-full bg-primary-900 px-2.5 py-1 text-[10px] font-bold text-white dark:bg-primary-300 dark:text-surface-night-canvas">{badge}</span>
    </div>
  );
}
