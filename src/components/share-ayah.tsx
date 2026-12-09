"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ensurePageFont, qcfFamily } from "@/lib/qcf-font";

export type ShareWord = { code_v2?: string; text_uthmani: string; char_type_name: string; verse_key?: string };

type Background = { id: string; label: string; src: string; focus: number };

// CC0 originals from Wikimedia Commons, bundled at 2400px on the long edge. focus is where the
// 9:16 card takes its crop from (0 = top, 1 = bottom).
const backgrounds: Background[] = [
  { id: "dunes", label: "كثبان", src: "/share/dunes.jpg", focus: 0.58 },
  { id: "sea", label: "بحر", src: "/share/sea-sunset.jpg", focus: 0.52 },
  { id: "sky", label: "سماء", src: "/share/night-sky.jpg", focus: 0.46 },
];

const CARD_WIDTH = 1080;
const CARD_HEIGHT = 1920;
const SIDE_PADDING = 96;
const MAX_WORDS = 38;
const MAX_TEXT_HEIGHT = CARD_HEIGHT * 0.62;
const TEXT_COLOR = "#FBF6E8";

type Token = { text: string; ellipsis?: boolean };

function buildTokens(words: ShareWord[]): Token[] {
  const end = words.find((word) => word.char_type_name === "end");
  const body = end ? words.filter((word) => word !== end) : words;
  const tokens: Token[] = body.map((word) => ({ text: word.code_v2 || word.text_uthmani }));
  if (body.length > MAX_WORDS) {
    // A long ayah keeps its first words, then an ellipsis, then the mushaf's own rosette for that ayah.
    return [...tokens.slice(0, MAX_WORDS), { text: "…", ellipsis: true }, ...(end ? [{ text: end.code_v2 || end.text_uthmani }] : [])];
  }
  return end ? [...tokens, { text: end.code_v2 || end.text_uthmani }] : tokens;
}

function fontFor(token: Token, size: number, family: string) {
  return token.ellipsis ? `${size}px Amiri, serif` : `${size}px ${family}, serif`;
}

function measure(ctx: CanvasRenderingContext2D, text: string, font: string) {
  ctx.font = font;
  return ctx.measureText(text).width;
}

type Line = { tokens: Token[]; widths: number[]; width: number };

function layoutLines(ctx: CanvasRenderingContext2D, tokens: Token[], size: number, family: string, maxWidth: number) {
  const spaceWidth = measure(ctx, " ", `${size}px ${family}, serif`) || size * 0.24;
  const lines: Line[] = [];
  let current: Token[] = [];
  let widths: number[] = [];
  let currentWidth = 0;
  for (const token of tokens) {
    const width = measure(ctx, token.text, fontFor(token, size, family));
    const added = current.length ? spaceWidth + width : width;
    if (current.length && currentWidth + added > maxWidth) {
      lines.push({ tokens: current, widths, width: currentWidth });
      current = [token];
      widths = [width];
      currentWidth = width;
    } else {
      current.push(token);
      widths.push(width);
      currentWidth += added;
    }
  }
  if (current.length) lines.push({ tokens: current, widths, width: currentWidth });
  return { lines, spaceWidth };
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("background unavailable"));
    image.src = src;
  });
}

function drawBackground(ctx: CanvasRenderingContext2D, image: HTMLImageElement, focus: number) {
  const scale = Math.max(CARD_WIDTH / image.naturalWidth, CARD_HEIGHT / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  ctx.drawImage(image, (CARD_WIDTH - width) / 2, (CARD_HEIGHT - height) * focus, width, height);
}

// A gentle overall dim, then a wide soft wash centred on the text: the glyphs stay legible and the photo
// keeps its own edges, with nothing on the card reading as a drawn shape.
function drawScrim(ctx: CanvasRenderingContext2D, centerY: number, blockHeight: number) {
  const dim = ctx.createLinearGradient(0, 0, 0, CARD_HEIGHT);
  dim.addColorStop(0, "rgba(4, 14, 18, 0.08)");
  dim.addColorStop(0.22, "rgba(4, 14, 18, 0.18)");
  dim.addColorStop(0.5, "rgba(4, 14, 18, 0.24)");
  dim.addColorStop(0.78, "rgba(4, 14, 18, 0.18)");
  dim.addColorStop(1, "rgba(4, 14, 18, 0.08)");
  ctx.fillStyle = dim;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  const radiusX = CARD_WIDTH * 0.95;
  const radiusY = blockHeight / 2 + 320;
  ctx.save();
  ctx.translate(CARD_WIDTH / 2, centerY);
  ctx.scale(1, radiusY / radiusX);
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, radiusX);
  gradient.addColorStop(0, "rgba(4, 14, 18, 0.46)");
  gradient.addColorStop(0.6, "rgba(4, 14, 18, 0.26)");
  gradient.addColorStop(1, "rgba(4, 14, 18, 0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(-radiusX, -radiusX, radiusX * 2, radiusX * 2);
  ctx.restore();
}

async function drawCard(
  canvas: HTMLCanvasElement,
  options: { tokens: Token[]; family: string; background: Background; footer: string },
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");
  const { tokens, family, background, footer } = options;
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  ctx.clearRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  const image = await loadImage(background.src);
  drawBackground(ctx, image, background.focus);

  const maxWidth = CARD_WIDTH - SIDE_PADDING * 2;
  let size = 104;
  let layout = layoutLines(ctx, tokens, size, family, maxWidth);
  while (size > 44 && layout.lines.length * size * 1.95 > MAX_TEXT_HEIGHT) {
    size -= 4;
    layout = layoutLines(ctx, tokens, size, family, maxWidth);
  }
  const lineHeight = size * 1.95;
  const blockHeight = layout.lines.length * lineHeight;
  const blockCenter = CARD_HEIGHT * 0.47;

  drawScrim(ctx, blockCenter, blockHeight);

  ctx.save();
  ctx.fillStyle = TEXT_COLOR;
  ctx.direction = "rtl";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
  ctx.shadowBlur = Math.max(10, size * 0.14);
  const firstBaseline = blockCenter - blockHeight / 2 + size * 0.82;
  layout.lines.forEach((line, index) => {
    const baseline = firstBaseline + index * lineHeight;
    let right = (CARD_WIDTH - line.width) / 2 + line.width;
    line.tokens.forEach((token, tokenIndex) => {
      const width = line.widths[tokenIndex] ?? 0;
      right -= width;
      ctx.font = fontFor(token, size, family);
      ctx.fillText(token.text, right + width / 2, baseline);
      right -= layout.spaceWidth;
    });
  });

  ctx.shadowBlur = 8;
  ctx.fillStyle = "rgba(251, 246, 232, 0.92)";
  ctx.font = '500 34px "Noto Kufi Arabic", sans-serif';
  ctx.fillText(footer, CARD_WIDTH / 2, CARD_HEIGHT - 128);
  ctx.restore();
}

export function ShareAyahSheet({
  verseKey,
  page,
  surahName,
  words,
  onClose,
}: {
  verseKey: string;
  page: number;
  surahName: string;
  words: ShareWord[];
  onClose: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const initialWords = useRef(words);
  const [verseWords, setVerseWords] = useState<ShareWord[]>(words);
  const [background, setBackground] = useState(backgrounds[0].id);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [notice, setNotice] = useState("");
  const ayahNumber = Number(verseKey.split(":")[1]) || 0;
  const footer = `${surahName ? `${surahName} ` : ""}${ayahNumber.toLocaleString("ar-EG")}`;

  // The reader hands over the words of the verse as they sit on the open page; a long ayah can run
  // onto the next page, so pull the rest of it before drawing.
  useEffect(() => {
    let cancelled = false;
    const start = initialWords.current;
    void (async () => {
      let collected = start.slice();
      for (let offset = 1; offset <= 2 && !collected.some((word) => word.char_type_name === "end"); offset += 1) {
        const next = page + offset;
        if (next > 604) break;
        try {
          const response = await fetch(`/api/quran/page/${next}`);
          if (!response.ok) break;
          const payload = (await response.json()) as { verses?: Array<{ verse_key?: string; words?: ShareWord[] }> };
          const extra: ShareWord[] = [];
          for (const verse of payload.verses ?? []) {
            for (const word of verse.words ?? []) if ((word.verse_key ?? verse.verse_key) === verseKey) extra.push({ ...word, verse_key: verseKey });
          }
          if (!extra.length) break;
          collected = [...collected, ...extra];
        } catch {
          break;
        }
      }
      if (!cancelled) setVerseWords(collected);
    })();
    return () => {
      cancelled = true;
    };
  }, [page, verseKey]);

  const render = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const tokens = buildTokens(verseWords);
    if (!tokens.length) {
      setStatus("error");
      return;
    }
    const chosen = backgrounds.find((item) => item.id === background) ?? backgrounds[0];
    setStatus("loading");
    try {
      await ensurePageFont(page);
      await Promise.all([document.fonts.load(`1em ${qcfFamily(page)}`), document.fonts.load('500 34px "Noto Kufi Arabic"', "سعي ٠١٢٣٤٥٦٧٨٩")]);
      await drawCard(canvas, { tokens, family: qcfFamily(page), background: chosen, footer: `سعي · ${footer}` });
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, [background, footer, page, verseWords]);

  useEffect(() => {
    void render();
  }, [render]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const save = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `saii-${verseKey.replace(":", "-")}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      setNotice("حُفظت الصورة في تنزيلات جهازك.");
    }, "image/png");
  }, [verseKey]);

  const share = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) return;
    const file = new File([blob], `saii-${verseKey.replace(":", "-")}.png`, { type: "image/png" });
    const shareTarget = navigator as Navigator & { canShare?: (data: { files: File[] }) => boolean };
    if (shareTarget.share && shareTarget.canShare?.({ files: [file] })) {
      try {
        await shareTarget.share({ files: [file] } as ShareData);
        setNotice("");
      } catch {
        // the share sheet was dismissed
      }
      return;
    }
    save();
    setNotice("هذا الجهاز لا يفتح قائمة المشاركة، فحُفظت الصورة لترسلها من معرض الصور.");
  }, [save, verseKey]);

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-5"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-ayah-title"
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-[1.75rem] border border-outline bg-surface p-4 pb-6 dark:border-outline-night dark:bg-surface-night sm:rounded-[1.75rem]"
      >
        <div className="flex items-center justify-between">
          <h2 id="share-ayah-title" className="text-lg font-bold">مشاركة الآية كصورة</h2>
          <button type="button" aria-label="إغلاق" onClick={onClose} className="grid size-11 place-items-center rounded-full hover:bg-surface-canvas dark:hover:bg-surface-night-high">×</button>
        </div>

        <div className="relative mx-auto mt-3 w-full max-w-[13rem] overflow-hidden rounded-2xl border border-outline dark:border-outline-night sm:max-w-[17rem]">
          <canvas ref={canvasRef} width={CARD_WIDTH} height={CARD_HEIGHT} role="img" aria-label={`صورة الآية ${ayahNumber.toLocaleString("ar-EG")} من ${surahName}`} className="block h-auto w-full" />
          {status !== "ready" && (
            <p role="status" className="absolute inset-0 grid place-items-center bg-surface/85 px-4 text-center text-sm font-semibold dark:bg-surface-night/85">
              {status === "loading" ? "جارٍ تجهيز الصورة…" : "تعذّر تجهيز الصورة. أغلق النافذة وحاول مرة أخرى."}
            </p>
          )}
        </div>

        <div className="mt-4">
          <p className="text-xs font-semibold text-ink-muted dark:text-ink-night-muted">الخلفية</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {backgrounds.map((item) => {
              const active = item.id === background;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setBackground(item.id)}
                  className={`overflow-hidden rounded-xl border-2 text-xs font-semibold ${active ? "border-gold dark:border-primary-300" : "border-transparent"}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.src} alt="" aria-hidden="true" className="h-14 w-full object-cover" />
                  <span className="block py-1.5">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" onClick={save} disabled={status !== "ready"} className="min-h-12 rounded-xl bg-primary-900 text-sm font-bold text-white disabled:opacity-50">حفظ</button>
          <button type="button" onClick={() => void share()} disabled={status !== "ready"} className="min-h-12 rounded-xl border border-outline text-sm font-bold dark:border-outline-night disabled:opacity-50">مشاركة</button>
        </div>
        <p className="mt-3 text-[0.7rem] leading-5 text-ink-muted dark:text-ink-night-muted">{notice || "تُرسم الصورة على جهازك من صفحة المصحف نفسها، ولا تُرسل إلى أي خدمة."}</p>
      </section>
    </div>,
    document.body,
  );
}
