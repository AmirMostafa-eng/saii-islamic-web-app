// Share-ayah image: draws one ayah as a PNG on a <canvas>, entirely in code
// (Saii teal gradient + gold eight-point-star lattice, no image assets), so it
// works offline and adds nothing to the bundle beyond this module.
//
// Sizes: "post" 1080x1350 (4:5, the default for feeds) and "story"
// 1080x1920 (9:16). The ayah text auto-fits: the font shrinks until the
// wrapped lines fit the card, so a short ayah renders large and a long one
// (e.g. آية الكرسي) still fits on one image.

export type ShareAyahSizeId = "post" | "story";

export const SHARE_AYAH_SIZES: Record<
  ShareAyahSizeId,
  { width: number; height: number; label: string }
> = {
  post: { width: 1080, height: 1350, label: "منشور ٤:٥" },
  story: { width: 1080, height: 1920, label: "ستوري ٩:١٦" },
};

export type ShareAyahImageOptions = {
  ayahText: string;
  surahName: string;
  surahNumber: number;
  ayahNumber: number;
  size?: ShareAyahSizeId;
  /** Small «سعي» mark at the bottom of the image. Default true. */
  showSaiiMark?: boolean;
};

// Saii palette (tailwind.config.ts / globals.css).
const TEAL_DEEP = "#071A20";
const TEAL_900 = "#0B3C49";
const TEAL_700 = "#135264";
const GOLD = "#E8B04A";
const GOLD_DEEP = "#C98F2E";
const CREAM = "#F6EFDC";

const AYAH_FONT = "Amiri";
const UI_FONT = "Noto Kufi Arabic";
const BRAND_FONT = "Aref Ruqaa";

/** «سورة البقرة · الآية ٢٥٥» — surah names in the data have no «سورة» prefix. */
export function ayahReferenceLabel(surahName: string, ayahNumber: number): string {
  const name = surahName.trim();
  const surah = name.startsWith("سورة") ? name : `سورة ${name}`;
  return `${surah} · الآية ${ayahNumber.toLocaleString("ar-EG")}`;
}

export function shareAyahFileName(
  surahNumber: number,
  ayahNumber: number,
  size: ShareAyahSizeId,
): string {
  return `saii-ayah-${surahNumber}-${ayahNumber}-${size}.png`;
}

/**
 * Greedy word wrap. `measureWidth` measures a string at the caller's current
 * font, which keeps this pure and testable without a canvas.
 */
export function wrapAyahText(
  text: string,
  maxWidth: number,
  measureWidth: (value: string) => number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && measureWidth(candidate) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Largest font size (within [minSize, maxSize]) whose wrapped text fits
 * `maxHeight`. `measureWidthAt` measures text rendered at a given size.
 */
export function fitAyahFontSize(
  text: string,
  maxWidth: number,
  maxHeight: number,
  measureWidthAt: (value: string, fontSize: number) => number,
  { maxSize = 68, minSize = 22, lineHeightRatio = 2 }: {
    maxSize?: number;
    minSize?: number;
    lineHeightRatio?: number;
  } = {},
): { fontSize: number; lines: string[] } {
  for (let fontSize = maxSize; fontSize > minSize; fontSize -= 2) {
    const lines = wrapAyahText(text, maxWidth, (value) => measureWidthAt(value, fontSize));
    if (lines.length * fontSize * lineHeightRatio <= maxHeight) {
      return { fontSize, lines };
    }
  }
  const lines = wrapAyahText(text, maxWidth, (value) => measureWidthAt(value, minSize));
  return { fontSize: minSize, lines };
}

/** Eight-pointed star (two squares, one rotated 45°) centred on cx, cy. */
function drawEightPointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
) {
  for (const rotation of [0, Math.PI / 4]) {
    ctx.beginPath();
    for (let corner = 0; corner < 4; corner += 1) {
      const angle = rotation + (corner * Math.PI) / 2 + Math.PI / 4;
      const x = cx + radius * Math.cos(angle);
      const y = cy + radius * Math.sin(angle);
      if (corner === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }
}

/** Faint gold star lattice over the whole card, drawn in code. */
function drawGeometricPattern(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
) {
  const step = 168;
  const radius = 58;
  ctx.save();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.6;
  let row = 0;
  for (let y = -step / 2; y < height + step; y += step, row += 1) {
    const offset = row % 2 === 0 ? 0 : step / 2;
    for (let x = -step / 2 + offset; x < width + step; x += step) {
      ctx.globalAlpha = 0.07;
      drawEightPointStar(ctx, x, y, radius);
      ctx.globalAlpha = 0.05;
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/** Wait for the bundled fonts so the PNG never falls back to a system serif. */
async function ensureFontsLoaded() {
  if (typeof document === "undefined" || !document.fonts) return;
  try {
    await Promise.all([
      document.fonts.load(`700 64px "${AYAH_FONT}"`),
      document.fonts.load(`400 64px "${AYAH_FONT}"`),
      document.fonts.load(`500 36px "${UI_FONT}"`),
      document.fonts.load(`700 44px "${BRAND_FONT}"`),
    ]);
  } catch {
    // A font that fails to load still leaves a readable fallback rendering.
  }
}

/**
 * Render the share image into `canvas` (resized to the chosen size).
 * The same canvas can be shown as the preview and exported as the PNG.
 */
export async function renderShareAyahImage(
  canvas: HTMLCanvasElement,
  options: ShareAyahImageOptions,
): Promise<void> {
  const size = SHARE_AYAH_SIZES[options.size ?? "post"];
  const showSaiiMark = options.showSaiiMark ?? true;
  const { width, height } = size;

  await ensureFontsLoaded();

  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("تعذر إنشاء الصورة على هذا الجهاز");

  // Saii gradient: deep night teal into the brand teal, gold glow top corner
  // (echoing public/logo.svg).
  const gradient = ctx.createLinearGradient(0, 0, width * 0.35, height);
  gradient.addColorStop(0, TEAL_900);
  gradient.addColorStop(0.55, TEAL_700);
  gradient.addColorStop(1, TEAL_DEEP);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(
    width * 0.82, height * 0.1, 0,
    width * 0.82, height * 0.1, width * 0.75,
  );
  glow.addColorStop(0, "rgba(232, 176, 74, 0.34)");
  glow.addColorStop(0.55, "rgba(232, 176, 74, 0.12)");
  glow.addColorStop(1, "rgba(232, 176, 74, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  drawGeometricPattern(ctx, width, height);

  // Double gold frame.
  ctx.strokeStyle = "rgba(232, 176, 74, 0.55)";
  ctx.lineWidth = 2.5;
  roundedRectPath(ctx, 44, 44, width - 88, height - 88, 36);
  ctx.stroke();
  ctx.strokeStyle = "rgba(232, 176, 74, 0.28)";
  ctx.lineWidth = 1.5;
  roundedRectPath(ctx, 60, 60, width - 120, height - 120, 28);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.direction = "rtl";

  // Top ornament: one gold star with a rule either side.
  const ornamentY = 168;
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2.4;
  ctx.globalAlpha = 0.9;
  drawEightPointStar(ctx, width / 2, ornamentY, 30);
  ctx.globalAlpha = 1;
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.arc(width / 2, ornamentY, 5, 0, Math.PI * 2);
  ctx.fill();
  const rule = ctx.createLinearGradient(width / 2 - 240, 0, width / 2 + 240, 0);
  rule.addColorStop(0, "rgba(232, 176, 74, 0)");
  rule.addColorStop(0.5, "rgba(232, 176, 74, 0.65)");
  rule.addColorStop(1, "rgba(232, 176, 74, 0)");
  ctx.fillStyle = rule;
  ctx.fillRect(width / 2 - 240, ornamentY - 1, 480, 2);

  // Ayah text, auto-fitted between the ornament and the reference line.
  const textMaxWidth = width - 220;
  const referenceY = height - (showSaiiMark ? 238 : 168);
  const textTop = ornamentY + 84;
  const textMaxHeight = referenceY - 96 - textTop;
  const measureWidthAt = (value: string, fontSize: number) => {
    ctx.font = `400 ${fontSize}px "${AYAH_FONT}", serif`;
    return ctx.measureText(value).width;
  };
  const { fontSize, lines } = fitAyahFontSize(
    options.ayahText,
    textMaxWidth,
    textMaxHeight,
    measureWidthAt,
    { maxSize: options.size === "story" ? 72 : 68 },
  );
  const lineHeight = fontSize * 2;
  const textBlockHeight = lines.length * lineHeight;
  const firstBaseline =
    textTop + (textMaxHeight - textBlockHeight) / 2 + fontSize * 1.35;

  ctx.font = `400 ${fontSize}px "${AYAH_FONT}", serif`;
  ctx.fillStyle = CREAM;
  ctx.textBaseline = "alphabetic";
  lines.forEach((line, index) => {
    ctx.fillText(line, width / 2, firstBaseline + index * lineHeight);
  });

  // Reference: «سورة البقرة · الآية ٢٥٥» with a short gold bar above it.
  const barGradient = ctx.createLinearGradient(width / 2 - 90, 0, width / 2 + 90, 0);
  barGradient.addColorStop(0, GOLD_DEEP);
  barGradient.addColorStop(1, GOLD);
  ctx.fillStyle = barGradient;
  roundedRectPath(ctx, width / 2 - 90, referenceY - 64, 180, 5, 2.5);
  ctx.fill();

  ctx.font = `500 38px "${UI_FONT}", sans-serif`;
  ctx.fillStyle = GOLD;
  ctx.fillText(
    ayahReferenceLabel(options.surahName, options.ayahNumber),
    width / 2,
    referenceY,
  );

  // Optional small Saii mark: gold star + «سعي» in the brand font.
  if (showSaiiMark) {
    const markY = height - 138;
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.85;
    drawEightPointStar(ctx, width / 2 + 74, markY - 16, 17);
    ctx.globalAlpha = 1;
    ctx.font = `700 46px "${BRAND_FONT}", serif`;
    ctx.fillStyle = "rgba(246, 239, 220, 0.92)";
    ctx.textAlign = "right";
    ctx.fillText("سعي", width / 2 + 38, markY);
    ctx.textAlign = "center";
  }
}

/** Export a rendered canvas as a PNG blob. */
export function shareAyahImageBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("تعذر إنشاء ملف الصورة"))),
      "image/png",
    );
  });
}
