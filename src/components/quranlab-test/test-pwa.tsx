"use client";

import { useEffect } from "react";

/**
 * Registers the test page's own worker, scoped to this route only, so the page can
 * be installed on the home screen without taking over the rest of the app.
 */
export function TestPagePwa() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/quranlab-test-sw.js", { scope: "/quranlab-test" }).catch(() => undefined);
  }, []);
  return null;
}
