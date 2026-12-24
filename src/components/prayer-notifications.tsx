"use client";

import { useEffect } from "react";
import { startPrayerNotifications } from "@/lib/prayer-notifications";

/**
 * Mounted once in the root layout so notifications are armed on every page,
 * not only while the prayer-times page is open. Renders nothing; arming is a
 * no-op until the user opts in from settings and grants permission.
 */
export function PrayerNotifications() {
  useEffect(() => startPrayerNotifications(), []);
  return null;
}
