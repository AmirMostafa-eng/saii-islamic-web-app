// What the reader asks for, wherever it comes from.
//
// In the deployed web app the page, the font and the tafsir come from the route
// handlers under /api. In the Android app there is no server: the same functions
// read the page from the device (filled by Content Sync), the font from the
// bundle and the tafsir from its own cache, and only reach the network when a
// page has not been synced yet. The build flag decides which of the two runs.

import { fetchPageUpstream, type PagePayload } from "../quran-page-source";
import { tafsirSlug, TAFSIR_SOURCE } from "../tafsir-editions";
import { getRecord, putRecord, STORE_PAGES, STORE_TAFSIR, STORE_VERSES } from "./store";

export const OFFLINE_APP = process.env.NEXT_PUBLIC_SAII_OFFLINE === "1";

export type LocateResult = { verses?: { page_number?: number }[]; verse?: { page_number?: number } };

// Bundled fonts in the app, the font route on the web. The app ships every QCF
// page font in www/fonts/qcf-v2, which the terms allow.
export function qcfFontUrl(page: number) {
  return OFFLINE_APP ? `/fonts/qcf-v2/p${page}.woff2` : `/api/fonts/qcf-v2/${page}`;
}

export async function loadPage(page: number): Promise<PagePayload> {
  const stored = await getRecord<PagePayload>(STORE_PAGES, page);
  if (stored) return stored;
  if (OFFLINE_APP) {
    // Not synced yet: fetch the page itself and keep it, so reading before the
    // first sync still works while there is a network.
    const fresh = await fetchPageUpstream(page);
    await putRecord(STORE_PAGES, page, fresh);
    return fresh;
  }
  const response = await fetch(`/api/quran/page/${page}`, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error("network");
  return (await response.json()) as PagePayload;
}

export async function locateVerse(verseKey: string): Promise<LocateResult | null> {
  const local = await getRecord<number>(STORE_VERSES, verseKey);
  if (typeof local === "number") return { verses: [{ page_number: local }] };
  if (OFFLINE_APP) return null;
  const response = await fetch(`/api/quran/locate/${encodeURIComponent(verseKey)}`).catch(() => null);
  if (!response?.ok) return null;
  return (await response.json().catch(() => null)) as LocateResult | null;
}

export async function loadTafsir(edition: string, surah: number, ayah: number): Promise<{ text?: string; error?: string }> {
  const key = `${edition}:${surah}:${ayah}`;
  const cached = await getRecord<{ text?: string; error?: string }>(STORE_TAFSIR, key);
  if (cached) return cached;
  const slug = tafsirSlug(edition);
  if (!slug) throw new Error("unknown edition");
  const url = OFFLINE_APP ? `${TAFSIR_SOURCE}/${slug}/${surah}/${ayah}.json` : `/api/tafsir/${edition}/${surah}/${ayah}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
  const data = (await response.json()) as { text?: string; error?: string };
  if (!response.ok) throw new Error(data?.error ?? "tafsir unavailable");
  // Tafsir is opened a few ayahs at a time; keeping what was opened is enough to
  // make a second visit work with no network, without syncing tens of megabytes.
  await putRecord(STORE_TAFSIR, key, data);
  return data;
}
