"use client";

import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import { compassSample, compassTimeout, COMPASS_SENSOR_TIMEOUT_MS, dialRotation, initialCompassState, type CompassSample, type CompassState } from "@/lib/compass-heading";
import { fetchQibla, formatBearing, formatDistance, localQibla, type QiblaResult } from "@/lib/qibla";
import { defaultSettings, getSettings, updateSettings, type PrayerLocation, type PrayerSettings } from "@/lib/storage";

export function QiblaPage() {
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
          setLocationMessage("لم يُسمح باستخدام البوصلة. يمكنك محاذاة الاتجاه يدوياً.");
        }
      }).catch(() => {
        setCompass({ status: "manual", heading: null });
        setLocationMessage("تعذّر تشغيل البوصلة. استخدم المحاذاة اليدوية.");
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
      setLocationMessage("الموقع الجغرافي غير متاح. تظهر القبلة من المدينة المحفوظة لديك.");
      return;
    }
    setNowLoading(true);
    setLocationMessage("جارٍ تحديد موقعك…");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const location: PrayerLocation = {
          name: "موقعي الحالي",
          latitude: coords.latitude,
          longitude: coords.longitude,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
        };
        updateSettings({ location });
        setSettings((previous) => ({ ...previous, location }));
        setLocationMessage("تم حفظ موقعك على هذا الجهاز.");
        setNowLoading(false);
      },
      () => {
        setLocationMessage("تعذّر الوصول إلى موقعك. تظهر القبلة من المدينة المحفوظة لديك.");
        setNowLoading(false);
      },
      { enableHighAccuracy: false, timeout: 8_000, maximumAge: 60_000 },
    );
  }

  const live = compass.status === "active" && compass.heading !== null;
  const sensorMissing = compass.status === "unavailable" || compass.status === "unsupported";
  const compassBadge = live ? "بوصلة حية" : sensorMissing ? "المستشعر غير متاح" : "الاتجاه الثابت";
  const compassButtonLabel = compass.status === "active" ? "البوصلة مفعّلة" : compass.status === "listening" ? "جارٍ التحقق من المستشعر" : compass.status === "unavailable" ? "إعادة محاولة البوصلة" : "تفعيل البوصلة";
  const compassNote = live
    ? "البوصلة متصلة؛ حرّك الهاتف ببطء للمحاذاة."
    : sensorMissing
      ? "لا يوفّر هذا الجهاز اتجاهاً مطلقاً، فيبقى القرص ثابتاً حتى تحرّك المؤشر يدوياً."
      : compass.status === "listening"
        ? "جارٍ التحقق من مستشعر الاتجاه…"
        : "يمكنك استخدام المحاذاة اليدوية إذا لم تتوفر بوصلة في جهازك.";
  const ordinal = Math.round(qibla.bearing);
  const direction = ordinal >= 45 && ordinal < 135 ? "شمال شرق" : ordinal >= 135 && ordinal < 225 ? "جنوب شرق" : ordinal >= 225 && ordinal < 315 ? "جنوب غرب" : "شمال غرب";

  return (
    <div className="mx-auto max-w-5xl space-y-6 lg:space-y-8">
      <div className="pb-5">
        <p className="mb-1 text-[11px] font-semibold text-gold dark:text-[#E8B04A]">إلى بيت الله الحرام</p>
        <h1 className="font-messiri text-[26px] font-semibold leading-[1.34] text-primary-900 dark:text-ink-night">اتجاه القبلة</h1>
        <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">اتبع الاتجاه نحو مكة المكرمة من موقعك.</p>
      </div>

      <section className="grid items-center gap-6 rounded-[22px] border border-outline bg-surface p-5 shadow-calm dark:border-outline-night dark:bg-surface-night sm:p-6 lg:grid-cols-[1fr_20rem]" aria-labelledby="qibla-direction-title">
        <div className="flex flex-col items-center text-center">
          <p className="text-xs font-semibold text-ink-muted dark:text-ink-night-muted">{settings.location.name}</p>
          <h2 id="qibla-direction-title" className="mt-2 font-messiri text-[20px] font-semibold text-primary-900 dark:text-ink-night">{direction} · <span className="tabular-nums">{formatBearing(qibla.bearing)}°</span></h2>
          <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">المسافة إلى الكعبة {formatDistance(qibla.distanceKm)} كم</p>

          <CompassDial bearing={qibla.bearing} heading={dialHeading} badge={compassBadge} />

          <div className="flex flex-wrap justify-center gap-3">
            <button type="button" onClick={activateCompass} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-primary-700 px-5 text-sm font-bold text-white transition hover:bg-primary-900">
              <Icon name="compass" className="size-4" />{compassButtonLabel}
            </button>
            <button type="button" onClick={useCurrentLocation} disabled={nowLoading} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-outline bg-surface px-5 text-sm font-semibold text-primary-900 transition hover:border-primary-300 disabled:opacity-60 dark:border-outline-night dark:bg-surface-night dark:text-primary-300">
              <Icon name="location" className="size-4" />{nowLoading ? "جارٍ تحديد الموقع" : "استخدم موقعي الحالي"}
            </button>
          </div>

          {compass.status !== "active" && (
            <div className="mt-5 w-full max-w-sm rounded-[16px] border border-outline bg-surface-canvas p-4 text-right dark:border-outline-night dark:bg-surface-night-canvas">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="manual-heading" className="text-xs font-semibold text-ink-muted dark:text-ink-night-muted">المحاذاة اليدوية للبوصلة</label>
                <span className="text-xs tabular-nums text-ink-muted dark:text-ink-night-muted" dir="ltr">{formatBearing(manualHeading)}°</span>
              </div>
              <input id="manual-heading" type="range" min={0} max={359} step={1} value={manualHeading} onChange={(event) => { setManualHeading(Number(event.target.value)); setCompass((current) => ({ ...current, status: "manual" })); }} className="mt-3 h-6 w-full accent-primary-700" />
              <p className="mt-1 text-xs leading-6 text-ink-muted dark:text-ink-night-muted">حرّك المؤشر بحسب اتجاه الشمال في هاتفك، ثم اتبع سهم القبلة.</p>
            </div>
          )}
          <p role="status" className="mt-3 min-h-6 text-xs text-ink-muted dark:text-ink-night-muted">{locationMessage || compassNote}</p>
        </div>

        <aside className="space-y-4 border-t border-outline pt-5 text-right dark:border-outline-night lg:border-r lg:border-t-0 lg:pe-7 lg:pt-0" aria-label="معلومات اتجاه القبلة">
          <div className="rounded-[16px] bg-primary-100 p-4 dark:bg-surface-night-high">
            <p className="text-[11px] font-semibold text-primary-700 dark:text-primary-300">الاتجاه الحقيقي من الشمال</p>
            <p className="mt-1 text-3xl font-bold text-primary-900 dark:text-primary-300">{formatBearing(qibla.bearing)}°</p>
            <p className="mt-1 text-xs text-ink-muted dark:text-ink-night-muted">حُسبت محلياً بواسطة adhan-js</p>
          </div>
          <div className="rounded-[16px] border border-outline p-4 dark:border-outline-night">
            <p className="text-sm font-bold text-primary-900 dark:text-ink-night">دقة البوصلة</p>
            <p className="mt-2 text-xs leading-6 text-ink-muted dark:text-ink-night-muted">قد تختلف قراءة الهاتف بضع درجات بسبب الشمال المغناطيسي والمعادن القريبة. أبعِد الهاتف عن الأغطية المغناطيسية وحرّكه على شكل رقم ٨.</p>
          </div>
          <p className="hidden rounded-[16px] border border-outline px-4 py-3 text-xs leading-6 text-ink-muted dark:border-outline-night dark:text-ink-night-muted lg:block">تظهر هنا بوصلة ثابتة لأن الحاسوب لا يوفّر مستشعر اتجاه. افتح سعي على هاتفك لاستخدام البوصلة الحية.</p>
        </aside>
      </section>
      <p className="text-center text-xs text-ink-muted dark:text-ink-night-muted">اتجاه القبلة محسوب من إحداثيات موقعك إلى الكعبة المشرفة في مكة المكرمة.</p>
    </div>
  );
}

function CompassDial({ bearing, heading, badge }: { bearing: number; heading: number; badge: string }) {
  const rotation = dialRotation(bearing, heading);
  return (
    <div className="relative my-7 grid size-64 place-items-center rounded-full border border-outline bg-[radial-gradient(circle_at_center,#fff_0%,#F8F2E2_68%,#E4EFF1_100%)] shadow-inner dark:border-outline-night dark:bg-[radial-gradient(circle_at_center,#15404D_0%,#0E2A33_70%,#071A20_100%)] sm:size-72" aria-label={`اتجاه القبلة ${formatBearing(bearing)} درجة`}>
      <div className="absolute inset-3 rounded-full border border-primary-300/60 dark:border-outline-night-strong" />
      <div className="absolute inset-7 rounded-full border border-outline/70 dark:border-outline-night" />
      <div className="absolute left-1/2 top-[9%] -translate-x-1/2 font-sans text-[12px] font-bold leading-none text-primary-900 sm:text-[13px] dark:text-primary-300">ش</div>
      <div className="absolute bottom-[9%] left-1/2 -translate-x-1/2 font-sans text-[12px] font-medium leading-none text-ink-muted sm:text-[13px] dark:text-ink-night-muted">ج</div>
      <div className="absolute left-[9%] top-1/2 -translate-y-1/2 font-sans text-[12px] font-medium leading-none text-ink-muted sm:text-[13px] dark:text-ink-night-muted">غ</div>
      <div className="absolute right-[9%] top-1/2 -translate-y-1/2 font-sans text-[12px] font-medium leading-none text-ink-muted sm:text-[13px] dark:text-ink-night-muted">ق</div>
      <div className="grid size-20 place-items-center rounded-full border border-gold/40 bg-gold-light text-gold shadow-calm dark:border-[#E8B04A]/40 dark:bg-surface-night-high dark:text-[#E8B04A]">
        <span className="text-center text-sm font-bold">الكعبة<br /><span className="text-[10px] font-medium">مكة</span></span>
      </div>
      <div className="pointer-events-none absolute inset-0 transition-transform duration-200" style={{ transform: `rotate(${rotation}deg)` }} aria-hidden="true">
        <div className="absolute left-1/2 top-10 h-[calc(50%-3rem)] w-1 -translate-x-1/2 rounded-full bg-gold shadow-[0_0_14px_rgba(143,110,11,0.25)] dark:bg-[#E8B04A]" />
      </div>
      <span className="absolute bottom-[5.4rem] rounded-full bg-primary-900 px-2.5 py-1 text-[10px] font-bold text-white dark:bg-primary-300 dark:text-surface-night-canvas">{badge}</span>
    </div>
  );
}
