import { dateInTimeZone, formatPrayerTime, localPrayerDay, type PrayerEntry } from "./prayer-times";
import { getSettings, type PrayerSettings } from "./storage";

/**
 * Local prayer notifications through the web Notification API.
 *
 * There is no server and no push subscription: while the app is open (a tab,
 * or the installed PWA), timers are armed for today's remaining prayers from
 * the same on-device calculation the prayer page uses, and each one shows a
 * notification at its time. A fully closed browser cannot be woken up this
 * way, so the settings screen says exactly that instead of promising more.
 *
 * Permission is only ever requested from the settings toggle (a user
 * gesture), never on page load.
 */

export type NotificationSupport = "unsupported" | NotificationPermission;

export function notificationSupport(): NotificationSupport {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

/** Asks for permission; call only from a user gesture such as the toggle. */
export async function requestNotificationPermission(): Promise<NotificationSupport> {
  if (notificationSupport() === "unsupported") return "unsupported";
  try {
    return await Notification.requestPermission();
  } catch {
    return notificationSupport();
  }
}

/**
 * Today's prayers still ahead of `now`, in order. Sunrise is not a prayer and
 * is never notified. Pure, so it can be tested without a browser.
 */
export function upcomingPrayers(settings: PrayerSettings, now: number): PrayerEntry[] {
  const today = dateInTimeZone(now, settings.location.timezone);
  return localPrayerDay(settings.location, settings, today).entries.filter(
    (entry) => entry.isPrayer && entry.dateTime.getTime() > now,
  );
}

// A timer that wakes very late (laptop asleep, tab frozen) must not announce
// a prayer long after its time as if it were now.
const MAX_LATE_MS = 5 * 60 * 1000;

const notified = new Set<string>();

async function showPrayerNotification(entry: PrayerEntry, settings: PrayerSettings, date: string) {
  const title = `حان وقت صلاة ${entry.label}`;
  const options: NotificationOptions = {
    body: `${entry.label} ${formatPrayerTime(entry.dateTime, settings.location.timezone)} — ${settings.location.name}`,
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: `saii-prayer-${date}-${entry.key}`,
    lang: "ar",
    dir: "rtl",
    data: { url: "/prayer-times" },
  };
  // Prefer the service worker: on Android Chrome `new Notification` throws,
  // and a worker-shown notification survives the tab being backgrounded.
  try {
    const registration = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (registration) {
      await registration.showNotification(title, options);
      return;
    }
  } catch {
    // Fall through to the page constructor.
  }
  try {
    const notification = new Notification(title, options);
    notification.onclick = () => {
      window.focus();
      // Outside React/router context (a notification click), so a plain
      // navigation is the only route to the prayer page.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/prayer-times");
      notification.close();
    };
  } catch {
    // Permission was revoked between arming and firing; nothing to show.
  }
}

/** Milliseconds until just after midnight in the prayer location's timezone. */
function msUntilNextDay(now: number, timezone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(now);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  const elapsed = ((value("hour") % 24) * 3600 + value("minute") * 60 + value("second")) * 1000;
  // A couple of seconds past midnight so the next day's date has rolled over.
  return 24 * 3600 * 1000 - elapsed + 2000;
}

/**
 * Arms timers for today's remaining prayers when the user opted in and
 * permission is granted, re-arms after midnight and whenever settings change
 * or the app becomes visible again (background timers can be throttled or
 * dropped). Returns a cleanup function that disarms everything.
 */
export function startPrayerNotifications(): () => void {
  let timers: number[] = [];

  const disarm = () => {
    timers.forEach((timer) => window.clearTimeout(timer));
    timers = [];
  };

  const arm = () => {
    disarm();
    const settings = getSettings();
    if (!settings.prayerNotifications || notificationSupport() !== "granted") return;
    const now = Date.now();
    const today = dateInTimeZone(now, settings.location.timezone);
    for (const entry of upcomingPrayers(settings, now)) {
      const key = `${today}:${entry.key}`;
      if (notified.has(key)) continue;
      timers.push(
        window.setTimeout(() => {
          notified.add(key);
          if (Date.now() - entry.dateTime.getTime() <= MAX_LATE_MS) {
            void showPrayerNotification(entry, getSettings(), today);
          }
          arm();
        }, entry.dateTime.getTime() - now),
      );
    }
    // Roll over to the next day's prayers if the app stays open overnight.
    timers.push(window.setTimeout(arm, msUntilNextDay(now, settings.location.timezone)));
  };

  const onVisible = () => {
    if (document.visibilityState === "visible") arm();
  };
  arm();
  window.addEventListener("sakina:settings-updated", arm);
  window.addEventListener("focus", arm);
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    disarm();
    window.removeEventListener("sakina:settings-updated", arm);
    window.removeEventListener("focus", arm);
    document.removeEventListener("visibilitychange", onVisible);
  };
}
