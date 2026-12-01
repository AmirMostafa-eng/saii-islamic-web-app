"use client";

import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import { fetchQibla, formatBearing, formatDistance, localQibla, type QiblaResult } from "@/lib/qibla";
import { defaultSettings, getSettings, updateSettings, type PrayerLocation, type PrayerSettings } from "@/lib/storage";

type CompassOrientationEvent = DeviceOrientationEvent & { webkitCompassHeading?: number };

export function QiblaPage() {
  const [settings, setSettings] = useState<PrayerSettings>(defaultSettings);
  const [nowLoading, setNowLoading] = useState(false);
  const [locationMessage, setLocationMessage] = useState("");
  const [compassStatus, setCompassStatus] = useState<"idle" | "active" | "manual" | "unsupported">("idle");
  const [heading, setHeading] = useState<number | null>(null);
  const [manualHeading, setManualHeading] = useState(0);
  const [apiResult, setApiResult] = useState<QiblaResult | null>(null);
  const fallback = useMemo(() => localQibla(settings.location), [settings.location]);
  const qibla = apiResult ?? fallback;
  const dialHeading = heading ?? manualHeading;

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
    if (compassStatus !== "active") return;
    const listener = (event: Event) => {
      const value = event as CompassOrientationEvent;
      const webkitHeading = value.webkitCompassHeading;
      if (typeof webkitHeading === "number" && Number.isFinite(webkitHeading)) {
        setHeading((webkitHeading + 360) % 360);
      } else if (typeof value.alpha === "number" && Number.isFinite(value.alpha)) {
        setHeading((360 - value.alpha + 360) % 360);
      }
    };
    const absoluteSupported = "ondeviceorientationabsolute" in window;
    const eventName = absoluteSupported ? "deviceorientationabsolute" : "deviceorientation";
    window.addEventListener(eventName, listener);
    return () => window.removeEventListener(eventName, listener);
  }, [compassStatus]);

  function activateCompass() {
    const Orientation = window.DeviceOrientationEvent as typeof DeviceOrientationEvent & {
      requestPermission?: () => Promise<"granted" | "denied">;
    };
    if (!Orientation) {
      setCompassStatus("unsupported");
      return;
    }
    if (typeof Orientation.requestPermission === "function") {
      void Orientation.requestPermission().then((permission) => {
        if (permission === "granted") {
          setCompassStatus("active");
          setLocationMessage("");
        } else {
          setCompassStatus("manual");
          setLocationMessage("لم يُسمح باستخدام البوصلة. يمكنك محاذاة الاتجاه يدوياً.");
        }
      }).catch(() => {
        setCompassStatus("manual");
        setLocationMessage("تعذّر تشغيل البوصلة. استخدم المحاذاة اليدوية.");
      });
      return;
    }
    if (!("ondeviceorientationabsolute" in window) && !("ondeviceorientation" in window)) {
      setCompassStatus("unsupported");
      return;
    }
    setCompassStatus("active");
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

  const ordinal = Math.round(qibla.bearing);
  const direction = ordinal >= 45 && ordinal < 135 ? "شمال شرق" : ordinal >= 135 && ordinal < 225 ? "جنوب شرق" : ordinal >= 225 && ordinal < 315 ? "جنوب غرب" : "شمال غرب";

  return (
    <div className="mx-auto max-w-5xl space-y-6 lg:space-y-8">
      <div className="text-center sm:text-right">
        <p className="mb-1 text-sm font-semibold text-gold">إلى بيت الله الحرام</p>
        <h1 className="text-2xl font-bold text-primary-900 dark:text-ink-night sm:text-3xl">اتجاه القبلة</h1>
        <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">اتبع الاتجاه نحو مكة المكرمة من موقعك.</p>
      </div>

      <section className="grid items-center gap-6 rounded-[28px] border border-outline bg-surface p-5 shadow-calm dark:border-outline-night dark:bg-surface-night sm:p-8 lg:grid-cols-[1fr_20rem]" aria-labelledby="qibla-direction-title">
        <div className="flex flex-col items-center text-center">
          <p className="text-xs font-semibold text-ink-muted dark:text-ink-night-muted">{settings.location.name}</p>
          <h2 id="qibla-direction-title" className="mt-2 text-xl font-bold text-primary-900 dark:text-ink-night">{direction} · {formatBearing(qibla.bearing)}°</h2>
          <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">المسافة إلى الكعبة {formatDistance(qibla.distanceKm)} كم</p>

          <CompassDial bearing={qibla.bearing} heading={dialHeading} live={compassStatus === "active"} />

          <div className="flex flex-wrap justify-center gap-3">
            <button type="button" onClick={activateCompass} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary-700 px-5 text-sm font-bold text-white transition hover:bg-primary-900">
              <Icon name="compass" className="size-4" />{compassStatus === "active" ? "البوصلة مفعّلة" : "تفعيل البوصلة"}
            </button>
            <button type="button" onClick={useCurrentLocation} disabled={nowLoading} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-outline px-5 text-sm font-semibold text-primary-900 transition hover:border-primary-300 disabled:opacity-60 dark:border-outline-night dark:text-primary-300">
              <Icon name="location" className="size-4" />{nowLoading ? "جارٍ تحديد الموقع" : "استخدم موقعي الحالي"}
            </button>
          </div>

          {compassStatus !== "active" && (
            <div className="mt-5 w-full max-w-sm rounded-2xl bg-surface-canvas p-4 text-right dark:bg-surface-night-canvas">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="manual-heading" className="text-xs font-semibold text-ink-muted dark:text-ink-night-muted">المحاذاة اليدوية للبوصلة</label>
                <span className="text-xs tabular-nums text-ink-muted dark:text-ink-night-muted" dir="ltr">{formatBearing(manualHeading)}°</span>
              </div>
              <input id="manual-heading" type="range" min={0} max={359} step={1} value={manualHeading} onChange={(event) => { setManualHeading(Number(event.target.value)); setCompassStatus("manual"); }} className="mt-3 h-6 w-full accent-primary-700" />
              <p className="mt-1 text-xs leading-6 text-ink-muted dark:text-ink-night-muted">حرّك المؤشر بحسب اتجاه الشمال في هاتفك، ثم اتبع سهم القبلة.</p>
            </div>
          )}
          <p role="status" className="mt-3 min-h-6 text-xs text-ink-muted dark:text-ink-night-muted">{locationMessage || (compassStatus === "active" ? "البوصلة متصلة؛ حرّك الهاتف ببطء للمحاذاة." : "يمكنك استخدام المحاذاة اليدوية إذا لم تتوفر بوصلة في جهازك.")}</p>
        </div>

        <aside className="space-y-4 border-t border-outline pt-5 text-right dark:border-outline-night lg:border-r lg:border-t-0 lg:pe-7 lg:pt-0" aria-label="معلومات اتجاه القبلة">
          <div className="rounded-2xl bg-primary-100 p-4 dark:bg-surface-night-high">
            <p className="text-xs font-semibold text-primary-700 dark:text-primary-300">الاتجاه الحقيقي من الشمال</p>
            <p className="mt-1 text-3xl font-bold text-primary-900 dark:text-primary-300">{formatBearing(qibla.bearing)}°</p>
            <p className="mt-1 text-xs text-ink-muted dark:text-ink-night-muted">{qibla.source === "ummahapi" ? "النتيجة من UmmahAPI" : "حُسبت محلياً بواسطة adhan-js"}</p>
          </div>
          <div className="rounded-2xl border border-outline p-4 dark:border-outline-night">
            <p className="text-sm font-bold text-primary-900 dark:text-ink-night">دقة البوصلة</p>
            <p className="mt-2 text-xs leading-6 text-ink-muted dark:text-ink-night-muted">قد تختلف قراءة الهاتف بضع درجات بسبب الشمال المغناطيسي والمعادن القريبة. أبعِد الهاتف عن الأغطية المغناطيسية وحرّكه على شكل رقم ٨.</p>
          </div>
          <p className="hidden rounded-2xl border border-outline px-4 py-3 text-xs leading-6 text-ink-muted dark:border-outline-night dark:text-ink-night-muted lg:block">تظهر هنا بوصلة ثابتة لأن الحاسوب لا يوفّر مستشعر اتجاه. افتح سكينة على هاتفك لاستخدام البوصلة الحية.</p>
        </aside>
      </section>
      <p className="text-center text-xs text-ink-muted dark:text-ink-night-muted">اتجاه القبلة محسوب من إحداثيات موقعك إلى الكعبة المشرفة في مكة المكرمة.</p>
    </div>
  );
}

function CompassDial({ bearing, heading, live }: { bearing: number; heading: number; live: boolean }) {
  const rotation = (bearing - heading + 360) % 360;
  return (
    <div className="relative my-7 grid size-64 place-items-center rounded-full border border-outline bg-[radial-gradient(circle_at_center,#fff_0%,#f7faf8_68%,#e8f5ee_100%)] shadow-inner dark:border-outline-night dark:bg-[radial-gradient(circle_at_center,#1a3229_0%,#12231d_70%,#0a1512_100%)] sm:size-72" aria-label={`اتجاه القبلة ${formatBearing(bearing)} درجة`}>
      <div className="absolute inset-3 rounded-full border border-primary-300/60 dark:border-outline-night-strong" />
      <div className="absolute inset-7 rounded-full border border-outline/70 dark:border-outline-night" />
      <div className="absolute top-4 text-xs font-bold text-primary-900 dark:text-primary-300">ش</div>
      <div className="absolute bottom-4 text-xs font-semibold text-ink-muted dark:text-ink-night-muted">ج</div>
      <div className="absolute left-5 text-xs font-semibold text-ink-muted dark:text-ink-night-muted">غ</div>
      <div className="absolute right-5 text-xs font-semibold text-ink-muted dark:text-ink-night-muted">ق</div>
      <div className="grid size-20 place-items-center rounded-full border border-gold/40 bg-gold-light text-gold shadow-calm dark:border-[#F2CF66]/40 dark:bg-surface-night-high dark:text-[#F2CF66]">
        <span className="text-center text-sm font-bold">الكعبة<br /><span className="text-[10px] font-medium">مكة</span></span>
      </div>
      <div className="pointer-events-none absolute inset-0 transition-transform duration-200" style={{ transform: `rotate(${rotation}deg)` }} aria-hidden="true">
        <div className="absolute left-1/2 top-10 h-[calc(50%-3rem)] w-1 -translate-x-1/2 rounded-full bg-gold shadow-[0_0_14px_rgba(143,110,11,0.25)] dark:bg-[#F2CF66]" />
        <div className="absolute left-1/2 top-7 -translate-x-1/2 text-gold dark:text-[#F2CF66]">◆</div>
      </div>
      <span className="absolute bottom-[5.4rem] rounded-full bg-primary-900 px-2.5 py-1 text-[10px] font-bold text-white dark:bg-primary-300 dark:text-surface-night-canvas">{live ? "بوصلة حية" : "الاتجاه الثابت"}</span>
    </div>
  );
}
