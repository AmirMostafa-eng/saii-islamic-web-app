"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  SHARE_AYAH_SIZES,
  ayahReferenceLabel,
  renderShareAyahImage,
  shareAyahFileName,
  shareAyahImageBlob,
  type ShareAyahSizeId,
} from "@/lib/share-ayah-image";

export type ShareAyahTarget = {
  ayahText: string;
  surahName: string;
  surahNumber: number;
  ayahNumber: number;
};

/**
 * «مشاركة الآية كصورة» dialog: live canvas preview, post/story size, optional
 * Saii mark, PNG download and Web Share (with the image file) where the
 * device supports it. Render nothing when `target` is null.
 */
export function ShareAyahImageDialog({
  target,
  onClose,
}: {
  target: ShareAyahTarget | null;
  onClose: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<ShareAyahSizeId>("post");
  const [showSaiiMark, setShowSaiiMark] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  // Web Share with files is a browser capability, not app state: read it as
  // an external store so SSR renders without the share button and the client
  // adds it when supported.
  const canShareFiles = useSyncExternalStore(
    () => () => undefined,
    () =>
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function",
    () => false,
  );
  const [statusTarget, setStatusTarget] = useState<ShareAyahTarget | null>(null);
  if (target !== statusTarget) {
    setStatusTarget(target);
    setStatus("");
  }

  useEffect(() => {
    if (!target) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    renderShareAyahImage(canvas, { ...target, size, showSaiiMark }).catch(() => {
      if (!cancelled) setStatus("تعذر إنشاء الصورة على هذا الجهاز.");
    });
    return () => {
      cancelled = true;
    };
  }, [target, size, showSaiiMark]);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [target, onClose]);

  if (!target) return null;

  const reference = ayahReferenceLabel(target.surahName, target.ayahNumber);

  async function buildFile(): Promise<File> {
    const canvas = canvasRef.current;
    if (!canvas || !target) throw new Error("no canvas");
    // Re-render at export time so the file always matches the chosen options,
    // even if the preview render is still in flight.
    await renderShareAyahImage(canvas, { ...target, size, showSaiiMark });
    const blob = await shareAyahImageBlob(canvas);
    return new File(
      [blob],
      shareAyahFileName(target.surahNumber, target.ayahNumber, size),
      { type: "image/png" },
    );
  }

  function downloadFile(file: File) {
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function handleDownload() {
    setBusy(true);
    setStatus("");
    try {
      downloadFile(await buildFile());
      setStatus("تم تنزيل الصورة.");
    } catch {
      setStatus("تعذر تنزيل الصورة، حاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  }

  async function handleShare() {
    setBusy(true);
    setStatus("");
    try {
      const file = await buildFile();
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: reference,
          text: `${target?.ayahText ?? ""}\n${reference}`,
        });
      } else {
        // No file sharing on this device/browser: fall back to the download.
        downloadFile(file);
        setStatus("المشاركة المباشرة غير متاحة هنا، تم تنزيل الصورة بدلًا من ذلك.");
      }
    } catch (error) {
      // The user closing the share sheet is not an error worth reporting.
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setStatus("تعذرت المشاركة، جرّب تنزيل الصورة.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-5"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-ayah-title"
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-[1.75rem] border border-outline bg-surface p-5 dark:border-outline-night dark:bg-surface-night sm:rounded-[1.75rem]"
      >
        <div className="flex items-center justify-between">
          <h2 id="share-ayah-title" className="text-xl font-bold">
            مشاركة الآية كصورة
          </h2>
          <button
            aria-label="إغلاق"
            onClick={onClose}
            className="grid size-11 place-items-center rounded-full hover:bg-surface-canvas dark:hover:bg-surface-night-high"
          >
            ×
          </button>
        </div>
        <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">{reference}</p>

        <canvas
          ref={canvasRef}
          width={SHARE_AYAH_SIZES[size].width}
          height={SHARE_AYAH_SIZES[size].height}
          role="img"
          aria-label={`صورة الآية: ${target.ayahText} — ${reference}`}
          className="mx-auto mt-4 block h-auto w-full max-w-[20rem] rounded-2xl border border-outline shadow-sm dark:border-outline-night"
        />

        <div className="mt-4 grid grid-cols-2 gap-2" role="group" aria-label="مقاس الصورة">
          {(Object.keys(SHARE_AYAH_SIZES) as ShareAyahSizeId[]).map((id) => (
            <button
              key={id}
              onClick={() => setSize(id)}
              aria-pressed={size === id}
              className={`min-h-11 rounded-xl px-4 text-sm font-semibold ${
                size === id
                  ? "bg-primary-900 text-white"
                  : "bg-surface-canvas dark:bg-surface-night-high"
              }`}
            >
              {SHARE_AYAH_SIZES[id].label}
              <span className="mt-0.5 block text-xs font-normal opacity-80" dir="ltr">
                {SHARE_AYAH_SIZES[id].width}×{SHARE_AYAH_SIZES[id].height}
              </span>
            </button>
          ))}
        </div>

        <label className="mt-3 flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl bg-surface-canvas px-4 text-sm font-semibold dark:bg-surface-night-high">
          علامة «سعي» الصغيرة أسفل الصورة
          <input
            type="checkbox"
            checked={showSaiiMark}
            onChange={(event) => setShowSaiiMark(event.target.checked)}
            className="size-5 accent-[#0B3C49]"
          />
        </label>

        <div className="mt-4 flex gap-2">
          {canShareFiles && (
            <button
              onClick={() => void handleShare()}
              disabled={busy}
              className="min-h-12 flex-1 rounded-xl bg-primary-900 px-4 text-sm font-bold text-white disabled:opacity-50"
            >
              مشاركة
            </button>
          )}
          <button
            onClick={() => void handleDownload()}
            disabled={busy}
            className={`min-h-12 flex-1 rounded-xl px-4 text-sm font-bold disabled:opacity-50 ${
              canShareFiles
                ? "border border-outline dark:border-outline-night"
                : "bg-primary-900 text-white"
            }`}
          >
            تنزيل PNG
          </button>
        </div>

        {status && (
          <p role="status" className="mt-3 text-center text-sm text-ink-muted dark:text-ink-night-muted">
            {status}
          </p>
        )}
      </section>
    </div>
  );
}
