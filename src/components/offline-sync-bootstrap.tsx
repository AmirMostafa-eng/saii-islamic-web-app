"use client";

import { useEffect, useRef, useState } from "react";
import { OFFLINE_APP } from "@/lib/offline/content";
import { readSyncRecord, runSync, syncDue, SYNC_TOTAL_PAGES, type SyncProgress } from "@/lib/offline/sync";

// Runs the Content Sync on its own when the app starts and the stored copy is
// missing or older than seven days. The reader keeps working meanwhile: it reads
// whatever is already on the device and fills a page it does not have yet.
export function OfflineSyncBootstrap() {
  const [progress, setProgress] = useState<SyncProgress | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (!OFFLINE_APP || started.current) return;
    started.current = true;
    let cancelled = false;
    void (async () => {
      const record = await readSyncRecord();
      if (!syncDue(record)) return;
      setProgress({ phase: "pages", done: 0, total: SYNC_TOTAL_PAGES, failed: 0 });
      try {
        await runSync({
          refresh: Boolean(record.lastSyncAt),
          onProgress: (value) => {
            if (cancelled) return;
            setProgress(value);
            window.dispatchEvent(new CustomEvent("sakina:offline-sync-progress", { detail: value }));
          },
        });
      } catch {
        /* the card in settings reports a failed sync; the app keeps reading what it has */
      } finally {
        if (!cancelled) {
          setProgress(null);
          window.dispatchEvent(new CustomEvent("sakina:offline-sync-progress", { detail: null }));
          window.dispatchEvent(new Event("sakina:offline-sync"));
        }
      }
    })();
    return () => { cancelled = true; };
  }, []);

  if (!progress) return null;
  const percent = progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-50 mx-auto w-full max-w-md px-3 pt-[max(env(safe-area-inset-top),0.5rem)]">
      <div className="rounded-full bg-primary-900/95 px-4 py-2 text-center text-[11px] font-semibold text-white shadow-calm backdrop-blur dark:bg-surface-night-high/95">
        {progress.phase === "index" ? "تجهيز فهرس الآيات…" : `تنزيل المصحف للقراءة دون اتصال… ${progress.done.toLocaleString("ar-EG")} / ${progress.total.toLocaleString("ar-EG")}`}
        <span className="mx-2 inline-block h-1 w-16 overflow-hidden rounded-full bg-white/30 align-middle">
          <span className="block h-full rounded-full bg-primary-300" style={{ width: `${percent}%` }} />
        </span>
      </div>
    </div>
  );
}
