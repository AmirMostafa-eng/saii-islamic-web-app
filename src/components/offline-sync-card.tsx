"use client";

import { useEffect, useRef, useState } from "react";
import { OFFLINE_APP } from "@/lib/offline/content";
import { readSyncRecord, runSync, syncDue, syncDueAt, SYNC_MAX_AGE_MS, SYNC_TOTAL_PAGES, type SyncProgress, type SyncRecord } from "@/lib/offline/sync";

const arabicDate = (value: number | null) =>
  value === null ? "" : new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "long", year: "numeric" }).format(new Date(value));

const arabicNumber = (value: number) => value.toLocaleString("ar-EG");

// The Quran pages live on the device, so the app has to say what it holds and
// when it last refreshed it: Quran Foundation's terms ask for a refresh at least
// every seven days, and the user should be able to start one by hand.
export function OfflineSyncCard() {
  const [record, setRecord] = useState<SyncRecord | null>(null);
  const [progress, setProgress] = useState<SyncProgress | null>(null);
  const [error, setError] = useState("");
  const running = useRef(false);

  useEffect(() => {
    if (!OFFLINE_APP) return;
    let active = true;
    void readSyncRecord().then((value) => { if (active) setRecord(value); });
    const onChange = () => { void readSyncRecord().then((value) => { if (active) setRecord(value); }); };
    // A sync started elsewhere (the app start) shows its progress here too.
    const onProgress = (event: Event) => {
      const detail = (event as CustomEvent<SyncProgress | null>).detail;
      if (detail === null) { setProgress(null); onChange(); return; }
      running.current = true;
      setProgress(detail);
    };
    window.addEventListener("sakina:offline-sync", onChange);
    window.addEventListener("sakina:offline-sync-progress", onProgress);
    return () => {
      active = false;
      window.removeEventListener("sakina:offline-sync", onChange);
      window.removeEventListener("sakina:offline-sync-progress", onProgress);
    };
  }, []);

  if (!OFFLINE_APP) return null;

  async function start(refresh: boolean) {
    if (running.current) return;
    running.current = true;
    setError("");
    setProgress({ phase: "pages", done: 0, total: SYNC_TOTAL_PAGES, failed: 0 });
    try {
      const next = await runSync({ refresh, onProgress: setProgress });
      setRecord(next);
      if (next.failed > 0) setError(`تعذّر تنزيل ${arabicNumber(next.failed)} صفحة. أعد المحاولة عند توفر اتصال جيد.`);
      window.dispatchEvent(new Event("sakina:offline-sync"));
    } catch {
      setError("تعذّرت المزامنة. تحقق من الاتصال ثم أعد المحاولة.");
    } finally {
      running.current = false;
      setProgress(null);
    }
  }

  const synced = Boolean(record?.lastSyncAt);
  const stale = record ? syncDue(record) : true;
  const nextRefresh = record ? syncDueAt(record) : null;
  const percent = progress && progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0;

  return (
    <section className="rounded-2xl border border-outline bg-surface p-5 dark:border-outline-night dark:bg-surface-night" aria-labelledby="offline-sync-title">
      <h2 id="offline-sync-title" className="text-lg font-bold">المحتوى دون اتصال</h2>
      <p className="mt-2 text-sm leading-7 text-ink-muted dark:text-ink-night-muted">
        تُنزَّل صفحات المصحف إلى هذا الجهاز لتقرأها بلا إنترنت. يُحدَّث المحتوى تلقائياً كل سبعة أيام، ويمكنك تحديثه الآن.
      </p>
      <dl className="mt-4 space-y-1 text-sm">
        <div className="flex flex-wrap justify-between gap-2">
          <dt className="text-ink-muted dark:text-ink-night-muted">آخر مزامنة</dt>
          <dd className="font-semibold">{synced ? arabicDate(record?.lastSyncAt ?? null) : "لم تتم بعد"}</dd>
        </div>
        <div className="flex flex-wrap justify-between gap-2">
          <dt className="text-ink-muted dark:text-ink-night-muted">الصفحات على الجهاز</dt>
          <dd className="font-semibold tabular-nums">{arabicNumber(record?.pages ?? 0)} من {arabicNumber(SYNC_TOTAL_PAGES)}</dd>
        </div>
        <div className="flex flex-wrap justify-between gap-2">
          <dt className="text-ink-muted dark:text-ink-night-muted">التحديث التالي</dt>
          <dd className="font-semibold">{nextRefresh ? arabicDate(nextRefresh) : `كل ${arabicNumber(SYNC_MAX_AGE_MS / 86_400_000)} أيام`}</dd>
        </div>
      </dl>
      {progress && (
        <div className="mt-4">
          <div className="h-2 overflow-hidden rounded-full bg-surface-canvas dark:bg-surface-night-high" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done} aria-label="تقدم تنزيل المحتوى">
            <div className="h-full rounded-full bg-primary-700 transition-[width] dark:bg-primary-300" style={{ width: `${percent}%` }} />
          </div>
          <p className="mt-2 text-xs tabular-nums text-ink-muted dark:text-ink-night-muted">
            {progress.phase === "index" ? "جارٍ تجهيز فهرس الآيات…" : `جارٍ التنزيل… ${arabicNumber(progress.done)} من ${arabicNumber(progress.total)}`}
          </p>
        </div>
      )}
      {error && <p role="status" className="mt-3 text-xs font-semibold text-red-700 dark:text-red-300">{error}</p>}
      {!progress && (
        <button
          type="button"
          onClick={() => void start(!synced || stale)}
          className="mt-4 min-h-11 rounded-xl bg-primary-900 px-4 text-sm font-bold text-white disabled:opacity-60 dark:bg-primary-300 dark:text-primary-900"
          disabled={running.current}
        >
          {synced ? "تحديث المحتوى الآن" : "تنزيل المحتوى الآن"}
        </button>
      )}
    </section>
  );
}
