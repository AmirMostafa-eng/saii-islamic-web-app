// The mushaf page font: one QCF v2 face per page, fetched on demand from the app's own font route.
// Shared by the reader, the listen page and the verse share card so all three draw the same glyphs.

export function qcfFamily(page: number) {
  return `QCFPage${page}`;
}

export function ensurePageFont(page: number) {
  if (typeof document === "undefined" || !page) return Promise.resolve();
  const id = `sakina-qcf-page-${page}`;
  if (!document.getElementById(id)) {
    const style = document.createElement("style");
    style.id = id;
    style.textContent = `@font-face{font-family:${qcfFamily(page)};src:url('/api/fonts/qcf-v2/${page}') format('woff2');font-display:block}`;
    document.head.appendChild(style);
  }
  const preloadId = `sakina-qcf-preload-${page}`;
  if (!document.getElementById(preloadId)) {
    const preload = document.createElement("link");
    preload.id = preloadId;
    preload.rel = "preload";
    preload.as = "font";
    preload.type = "font/woff2";
    preload.crossOrigin = "anonymous";
    preload.href = `/api/fonts/qcf-v2/${page}`;
    document.head.appendChild(preload);
  }
  return document.fonts.load(`1em ${qcfFamily(page)}`).then(() => undefined).catch(() => undefined);
}
