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
  const [apiResult, setApiResult] = useState<QiblaResult | null>(null);
  const fallback = useMemo(() => localQibla(settings.location), [settings.location]);
  const qibla = apiResult ?? fallback;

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
          setLocationMessage("لم يُسمح باستخدام البوصلة. يبقى القرص ثابتاً على اتجاه القبلة من الشمال.");
        }
      }).catch(() => {
        setCompass({ status: "manual", heading: null });
        setLocationMessage("تعذّر تشغيل البوصلة. يبقى القرص ثابتاً على اتجاه القبلة من الشمال.");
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
  const compassBadge = live
    ? "بوصلة حية · قراءة حية"
    : sensorMissing
      ? "المستشعر غير متاح"
      : compass.status === "listening"
        ? "جارٍ التحقق من المستشعر"
        : "الاتجاه الثابت";
  const compassButtonLabel = compass.status === "active" ? "البوصلة مفعّلة" : compass.status === "listening" ? "جارٍ التحقق من المستشعر" : compass.status === "unavailable" ? "إعادة محاولة البوصلة" : "تفعيل البوصلة";
  const compassNote = live
    ? "البوصلة متصلة؛ حرّك الهاتف ببطء للمحاذاة."
    : sensorMissing
      ? "لا يوفّر هذا الجهاز اتجاهاً مطلقاً، فيبقى القرص ثابتاً على اتجاه القبلة من الشمال."
      : compass.status === "listening"
        ? "جارٍ التحقق من مستشعر الاتجاه…"
        : "شغّل البوصلة ليدور القرص مع هاتفك.";
  const cityName = settings.location.name.split("،")[0].trim();
  const subtitle = cityName && cityName !== "موقعي الحالي" ? `من موقعك في ${cityName} إلى مكة المكرمة` : "من موقعك الحالي إلى مكة المكرمة";

  return (
    <div className="mx-auto max-w-5xl space-y-6 lg:space-y-8">
      <div className="pb-5">
        <p className="mb-1 text-[11px] font-semibold text-gold dark:text-[#E8B04A]">إلى بيت الله الحرام</p>
        <h1 className="font-messiri text-[26px] font-semibold leading-[1.34] text-primary-900 dark:text-ink-night">اتجاه القبلة</h1>
        <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">{subtitle}</p>
      </div>

      <section className="grid items-start gap-6 lg:grid-cols-[1fr_20rem] lg:gap-8" aria-label="معلومات اتجاه القبلة">
        <div className="flex flex-col items-center text-center">
          <div className="w-full max-w-[360px] rounded-[22px] border border-outline bg-surface px-4 pb-2 pt-1 shadow-calm dark:border-outline-night dark:bg-[#102A33]">
            <CompassDial bearing={qibla.bearing} heading={compass.heading} />
          </div>

          <span className="mt-5 inline-flex items-center rounded-full bg-primary-700 px-4 py-2 text-sm font-bold text-white dark:bg-[#8CC8D4] dark:text-[#071A20]">{compassBadge}</span>
          <p className="mt-4 text-[15px] text-ink-muted dark:text-ink-night-muted">المسافة إلى الكعبة {formatDistance(qibla.distanceKm)} كم</p>

          <div className="mt-5 flex w-full max-w-[360px] gap-3">
            <button type="button" onClick={activateCompass} className="inline-flex min-h-[52px] flex-1 items-center justify-center gap-1.5 rounded-full bg-primary-700 px-3 text-sm font-bold text-white transition hover:bg-primary-900">
              <Icon name="compass" className="size-4" />{compassButtonLabel}
            </button>
            <button type="button" onClick={useCurrentLocation} disabled={nowLoading} className="inline-flex min-h-[52px] flex-1 items-center justify-center gap-1.5 rounded-full border border-outline bg-surface px-3 text-sm font-bold text-primary-900 transition hover:border-primary-300 disabled:opacity-60 dark:border-outline-night dark:bg-surface-night dark:text-primary-300">
              <Icon name="location" className="size-4" />{nowLoading ? "جارٍ تحديد الموقع" : "موقعي الحالي"}
            </button>
          </div>

          <p role="status" className="mt-4 min-h-6 text-xs text-ink-muted dark:text-ink-night-muted">{locationMessage || compassNote}</p>
        </div>

        <aside className="space-y-4 border-t border-outline pt-5 text-right dark:border-outline-night lg:border-r lg:border-t-0 lg:pe-7 lg:pt-0" aria-label="تفاصيل اتجاه القبلة">
          <div className="rounded-[16px] bg-primary-100 p-4 dark:bg-surface-night-high">
            <p className="text-[11px] font-semibold text-primary-700 dark:text-primary-300">الاتجاه الحقيقي من الشمال</p>
            <p className="mt-1 text-3xl font-bold text-primary-900 dark:text-primary-300">{formatBearing(qibla.bearing)}°</p>
            <p className="mt-1 text-xs text-ink-muted dark:text-ink-night-muted">حُسبت محلياً بواسطة adhan-js</p>
          </div>
          <div className="rounded-[16px] border border-outline bg-surface p-4 dark:border-outline-night dark:bg-surface-night">
            <p className="text-sm font-bold text-primary-900 dark:text-ink-night">دقة البوصلة</p>
            <p className="mt-2 text-xs leading-6 text-ink-muted dark:text-ink-night-muted">قد تختلف قراءة الهاتف بضع درجات بسبب الشمال المغناطيسي والمعادن القريبة. أبعِد الهاتف عن الأغطية المغناطيسية وحرّكه على شكل رقم ٨.</p>
          </div>
          <p className="hidden rounded-[16px] border border-outline bg-surface px-4 py-3 text-xs leading-6 text-ink-muted dark:border-outline-night dark:bg-surface-night dark:text-ink-night-muted lg:block">تظهر هنا بوصلة ثابتة لأن الحاسوب لا يوفّر مستشعر اتجاه. افتح سعي على هاتفك لاستخدام البوصلة الحية.</p>
        </aside>
      </section>
      <p className="mx-auto w-fit rounded-full bg-surface-canvas px-4 py-2 text-center text-xs text-ink-muted dark:bg-surface-night-canvas dark:text-ink-night-muted">اتجاه القبلة محسوب من إحداثيات موقعك إلى الكعبة المشرفة في مكة المكرمة.</p>
    </div>
  );
}

const DIAL_GOLD = "#E8B04A";
const DIAL_FACE_LIGHT = "#FBF6E8";
const DIAL_FACE_DARK = "#0F2932";

function CompassDial({ bearing, heading }: { bearing: number; heading: number | null }) {
  const rotation = dialRotation(bearing, heading ?? 0);
  const delta = heading === null ? null : Math.round(Math.abs((((bearing - heading) % 360) + 540) % 360 - 180));
  const kaabaAngle = (rotation * Math.PI) / 180;
  const kaabaX = (126 + 124 * Math.sin(kaabaAngle)).toFixed(2);
  const kaabaY = (126 - 124 * Math.cos(kaabaAngle)).toFixed(2);
  return (
    <svg
      viewBox="-10 -12 272 276"
      role="img"
      aria-label={`اتجاه القبلة ${formatBearing(bearing)} درجة`}
      className="mx-auto block h-auto w-full"
    >
      <circle cx="126" cy="126" r="126" className="fill-surface-paper dark:fill-[#0F2932]" />
      <circle cx="126" cy="126" r="124.4" fill="none" strokeWidth="1.3" className="stroke-outline dark:stroke-[#2A5B68]" />
      <circle cx="126" cy="126" r="105" fill="none" strokeWidth="1.3" className="stroke-outline dark:stroke-[#244E5A]" />
      {Array.from({ length: 12 }, (_, index) => index * 30).filter((angle) => angle !== 0).map((angle) => {
        const major = angle % 90 === 0;
        return (
          <line
            key={angle}
            x1="126"
            y1={major ? 14 : 11}
            x2="126"
            y2={major ? 2 : 3}
            transform={`rotate(${angle} 126 126)`}
            strokeWidth={major ? 3 : 1.5}
            className={major ? "stroke-primary-700 dark:stroke-[#8CC8D4]" : "stroke-outline-strong dark:stroke-[#2F6170]"}
          />
        );
      })}
      <text x="126" y="30" textAnchor="middle" dominantBaseline="central" fontSize="13" fontWeight="700" className="fill-primary-900 font-sans dark:fill-ink-night">ش</text>
      <text x="126" y="222" textAnchor="middle" dominantBaseline="central" fontSize="13" fontWeight="500" className="fill-ink-muted font-sans dark:fill-ink-night-muted">ج</text>
      <text x="30" y="126" textAnchor="middle" dominantBaseline="central" fontSize="13" fontWeight="500" className="fill-ink-muted font-sans dark:fill-ink-night-muted">غ</text>
      <text x="222" y="126" textAnchor="middle" dominantBaseline="central" fontSize="13" fontWeight="500" className="fill-ink-muted font-sans dark:fill-ink-night-muted">ق</text>
      <path d="M126 -3 L130.6 8.5 L127.7 8.5 L127.7 16 L124.3 16 L124.3 8.5 L121.4 8.5 Z" className="fill-primary-700 dark:fill-[#8CC8D4]" />
      <g transform={`rotate(${rotation} 126 126)`}>
        <path d="M126 38 L130.2 118 L121.8 118 Z" fill={DIAL_GOLD} />
      </g>
      <g transform={`translate(${kaabaX} ${kaabaY})`}>
        <rect x="-9.2" y="-9.2" width="18.4" height="18.4" rx="3.4" strokeWidth="2.2" className="fill-primary-900" stroke={DIAL_GOLD} />
        <line x1="-9.2" y1="2.6" x2="9.2" y2="2.6" strokeWidth="2.2" stroke={DIAL_GOLD} />
      </g>
      <circle cx="126" cy="126" r="8.8" strokeWidth="3.6" className="fill-surface-paper dark:fill-[#0F2932]" stroke={DIAL_GOLD} />
      <text x="126" y="172" textAnchor="middle" fontSize="21" fontWeight="700" strokeWidth="3.5" paintOrder="stroke" className="fill-primary-900 stroke-surface-paper font-sans dark:fill-ink-night dark:stroke-[#0F2932]">{formatBearing(bearing)}°</text>
      <text x="126" y="192" textAnchor="middle" fontSize="10.5" fontWeight="500" strokeWidth="3" paintOrder="stroke" className="fill-ink-muted stroke-surface-paper font-sans dark:fill-ink-night-muted dark:stroke-[#0F2932]">{delta === null ? "القبلة" : `القبلة · انحراف ${formatBearing(delta)}°`}</text>
    </svg>
  );
}
