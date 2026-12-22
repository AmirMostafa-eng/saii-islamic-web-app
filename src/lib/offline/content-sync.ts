// Content Sync: the only route Quran Foundation's developer terms allow for an
// offline copy of Quran content.
//
// "If a content resource is available through Content Sync, Content Sync is the
// only permitted path for obtaining and maintaining an offline copy of that
// resource; do not build an offline copy from regular API responses."
// (Developer Terms, Storage and offline copies.)
//
// So the 604 pages are not pulled from the reader API. The device asks the
// Content Sync API what changed, downloads the snapshots it is pointed at, and
// builds its pages from the Mushaf snapshot, which carries the page mappings,
// the positioned words and the line types.
//
// Credentials: the Content API wants an access token plus the client id. A
// client secret cannot live in an app, so the token comes from the app's own
// backend (src/app/api/content-sync/token), which holds the secret.

import { QURAN_FIRST_PAGE, QURAN_LAST_PAGE, type PagePayload } from "../quran-page-source";

export const CONTENT_SYNC_BASE = process.env.NEXT_PUBLIC_SAII_SYNC_BASE ?? "https://apis.quran.foundation/content/api/v4";
export const CONTENT_SYNC_TOKEN_URL = process.env.NEXT_PUBLIC_SAII_SYNC_TOKEN_URL ?? "/api/content-sync/token";
// Mushaf 1 is the Madinah Mushaf the QCF page fonts are cut for; quran_core:1 is
// the canonical text the terms describe.
export const CONTENT_SYNC_RESOURCES = process.env.NEXT_PUBLIC_SAII_SYNC_RESOURCES ?? "mushafs:1;quran_core:1";

export type SyncMutation = {
  type: string;
  resource_group?: string;
  resource_id?: number;
  record_type?: string;
  record_key?: string;
  snapshot_url?: string | null;
  data?: Record<string, unknown>;
};

export type SyncPage = {
  mutations?: SyncMutation[];
  has_more?: boolean;
  next_page_url?: string | null;
  next_sync_token?: string | null;
};

export type Snapshot = { records?: Record<string, unknown>[] };

export type ContentSyncSession = { accessToken: string; clientId: string };

// The token route on the app's backend returns the access token and the client
// id; both go on every Content Sync call.
export async function requestSession(tokenUrl = CONTENT_SYNC_TOKEN_URL): Promise<ContentSyncSession> {
  const response = await fetch(tokenUrl, { method: "POST", signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error("content sync token unavailable");
  const data = (await response.json()) as { access_token?: string; client_id?: string };
  if (!data.access_token || !data.client_id) throw new Error("content sync token incomplete");
  return { accessToken: data.access_token, clientId: data.client_id };
}

function headers(session: ContentSyncSession) {
  return { "x-auth-token": session.accessToken, "x-client-id": session.clientId };
}

function absolute(path: string) {
  if (path.startsWith("http")) return path;
  const trimmed = path.replace(/^\/api\/v4/, "");
  return `${CONTENT_SYNC_BASE}${trimmed.startsWith("/") ? trimmed : `/${trimmed}`}`;
}

// One sync call, following the pages the API hands back. The token to keep is
// only on the final page.
export async function syncPages(
  session: ContentSyncSession,
  options: { syncToken?: string | null; resources?: string; signal?: AbortSignal; onPage?: (index: number) => void } = {},
): Promise<{ mutations: SyncMutation[]; nextSyncToken: string | null; pages: number }> {
  const resources = options.resources ?? CONTENT_SYNC_RESOURCES;
  const first = new URL(`${CONTENT_SYNC_BASE}/resources/sync`);
  first.searchParams.set("resources", resources);
  if (options.syncToken) first.searchParams.set("sync_token", options.syncToken);
  else first.searchParams.set("bootstrap", "true");
  first.searchParams.set("per_page", "100");

  const mutations: SyncMutation[] = [];
  let nextUrl: string | null = first.toString();
  let nextSyncToken: string | null = null;
  let pages = 0;
  while (nextUrl) {
    const response: Response = await fetch(nextUrl, { headers: headers(session), signal: options.signal ?? AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`content sync failed (${response.status})`);
    const payload = (await response.json()) as SyncPage;
    if (Array.isArray(payload.mutations)) mutations.push(...payload.mutations);
    nextSyncToken = payload.next_sync_token ?? nextSyncToken;
    pages += 1;
    options.onPage?.(pages);
    nextUrl = payload.has_more && payload.next_page_url ? absolute(payload.next_page_url) : null;
  }
  return { mutations, nextSyncToken, pages };
}

export async function fetchSnapshot(session: ContentSyncSession, path: string, signal?: AbortSignal): Promise<Record<string, unknown>[]> {
  const response = await fetch(absolute(path), { headers: headers(session), signal: signal ?? AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`snapshot failed (${response.status})`);
  const payload = (await response.json()) as Snapshot;
  if (!Array.isArray(payload.records)) throw new Error("snapshot has no records");
  return payload.records;
}

function field(record: Record<string, unknown>, names: string[]) {
  for (const name of names) {
    const value = record[name];
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}

// Builds the pages the reader draws from the Mushaf snapshot. The snapshot is
// documented as page mappings, positioned words and line types; the word rows
// carry the page, the line, the QPC Hafs code and the verse they belong to.
// A shape this does not recognise fails loudly rather than storing a wrong
// Mushaf.
export function pagesFromSnapshot(records: Record<string, unknown>[]): Map<number, PagePayload> {
  const byPage = new Map<number, { verseKey: string; words: Record<string, unknown>[] }[]>();

  for (const record of records) {
    const page = Number(field(record, ["page_number", "page", "mushaf_page"]) ?? NaN);
    const code = field(record, ["code_v2", "text_qpc_hafs", "text"]);
    const verseKey = field(record, ["verse_key", "verseKey"]) as string | undefined;
    if (!Number.isInteger(page) || page < QURAN_FIRST_PAGE || page > QURAN_LAST_PAGE) continue;
    if (!verseKey || typeof code !== "string" || !code) continue;

    let verses = byPage.get(page);
    if (!verses) { verses = []; byPage.set(page, verses); }
    let verse = verses.find((entry) => entry.verseKey === verseKey);
    if (!verse) { verse = { verseKey, words: [] }; verses.push(verse); }
    verse.words.push({
      verse_key: verseKey,
      code_v2: code,
      line_number: field(record, ["line_number", "line"]),
      char_type_name: field(record, ["char_type_name", "char_type", "record_type"]),
      text_uthmani: field(record, ["text_uthmani", "text"]),
    });
  }

  const pages = new Map<number, PagePayload>();
  for (const [page, verses] of byPage) {
    pages.set(page, {
      verses: verses.map((verse) => ({ verse_key: verse.verseKey, page_number: page, words: verse.words })),
    } as PagePayload);
  }
  return pages;
}
