#!/usr/bin/env node
// Proves the Content Sync path end to end against a real environment.
//
// It mints a token from the Quran Foundation OAuth endpoint, runs a bootstrap
// sync for the Mushaf and canonical text, follows the pages, downloads the
// Mushaf snapshot and reports whether the snapshot is the shape the app's page
// builder expects, and whether pages come out of it.
//
//   QF_CLIENT_SECRET="$(cat /path/to/secret)" \
//   QF_CLIENT_ID=... QF_TOKEN_URL=... QF_API_BASE=... \
//   node scripts/verify-content-sync.mjs
//
// The secret is read from the environment only; nothing here writes it, prints
// it, or puts it in a URL.

const clientId = process.env.QF_CLIENT_ID;
const clientSecret = process.env.QF_CLIENT_SECRET;
const tokenUrl = process.env.QF_TOKEN_URL;
const apiBase = process.env.QF_API_BASE;
const scope = process.env.QF_SCOPE ?? "content.sync.read";
const resources = process.env.QF_RESOURCES ?? "mushafs:1;quran_core:1";

for (const [name, value] of Object.entries({ QF_CLIENT_ID: clientId, QF_CLIENT_SECRET: clientSecret, QF_TOKEN_URL: tokenUrl, QF_API_BASE: apiBase })) {
  if (!value) {
    console.error(`${name} is not set`);
    process.exit(1);
  }
}

async function token() {
  // client_secret_basic: the credentials go in the Authorization header.
  const basic = Buffer.from(clientId + ":" + clientSecret).toString("base64");
  const body = new URLSearchParams({ grant_type: "client_credentials", scope });
  const response = await fetch(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", Authorization: "Basic " + basic },
    body,
    signal: AbortSignal.timeout(20_000),
  });
  const text = await response.text();
  if (!response.ok) {
    console.error(`token request failed (${response.status}): ${text.slice(0, 300)}`);
    process.exit(1);
  }
  const data = JSON.parse(text);
  if (!data.access_token) {
    console.error(`no access_token in the response: ${text.slice(0, 300)}`);
    process.exit(1);
  }
  console.log(`token ok, expires_in ${data.expires_in ?? "?"}, scope "${data.scope ?? "?"}"`);
  return data.access_token;
}

function headers(accessToken) {
  return { "x-auth-token": accessToken, "x-client-id": clientId };
}

function absolute(path) {
  if (path.startsWith("http")) return path;
  const trimmed = path.replace(/^\/api\/v4/, "");
  return `${apiBase}${trimmed.startsWith("/") ? trimmed : `/${trimmed}`}`;
}

const accessToken = await token();

// 1. Bootstrap sync, following the pages the API hands back.
const first = new URL(`${apiBase}/resources/sync`);
first.searchParams.set("resources", resources);
first.searchParams.set("bootstrap", "true");
first.searchParams.set("per_page", "100");

let nextUrl = first.toString();
let pages = 0;
let token2 = null;
const mutations = [];
while (nextUrl) {
  const response = await fetch(nextUrl, { headers: headers(accessToken), signal: AbortSignal.timeout(30_000) });
  const text = await response.text();
  if (!response.ok) {
    console.error(`sync page ${pages + 1} failed (${response.status}): ${text.slice(0, 400)}`);
    process.exit(1);
  }
  const parsed = JSON.parse(text);
  // The API nests the page under "sync".
  const payload = parsed.sync ?? parsed;
  mutations.push(...(payload.mutations ?? []));
  token2 = payload.next_sync_token ?? token2;
  pages += 1;
  nextUrl = payload.has_more && payload.next_page_url ? absolute(payload.next_page_url) : null;
}
console.log(`sync pages ${pages}, mutations ${mutations.length}, next token ${token2 ? "present" : "absent"}`);

const byType = {};
for (const mutation of mutations) {
  const key = `${mutation.type}/${mutation.resource_group ?? "?"}`;
  byType[key] = (byType[key] ?? 0) + 1;
}
console.log("mutations by type/group:", JSON.stringify(byType));

const snapshotUrls = mutations
  .filter((mutation) => mutation.snapshot_url && (mutation.type === "RESOURCE_CREATE" || mutation.type === "RESOURCE_INVALIDATE"))
  .map((mutation) => ({ group: mutation.resource_group, url: mutation.snapshot_url }));
console.log("snapshots:", JSON.stringify(snapshotUrls.map((entry) => entry.group)));

// 2. The Mushaf snapshot: its shape is what the app's page builder reads.
const mushaf = snapshotUrls.find((entry) => entry.group === "mushafs") ?? snapshotUrls[0];
if (!mushaf) {
  console.error("no snapshot in the sync response");
  process.exit(1);
}
const snapshotResponse = await fetch(absolute(mushaf.url), { headers: headers(accessToken), signal: AbortSignal.timeout(120_000) });
const snapshotText = await snapshotResponse.text();
if (!snapshotResponse.ok) {
  console.error(`snapshot failed (${snapshotResponse.status}): ${snapshotText.slice(0, 400)}`);
  process.exit(1);
}
const snapshot = JSON.parse(snapshotText);
const records = snapshot.records ?? [];
console.log(`snapshot ${mushaf.group}: ${records.length} records, ${(snapshotText.length / 1024 / 1024).toFixed(1)} MB`);
if (records.length) {
  const types = {};
  for (const record of records) types[record.record_type ?? "?"] = (types[record.record_type ?? "?"] ?? 0) + 1;
  console.log("record types:", JSON.stringify(types));
  console.log("first record keys:", Object.keys(records[0]).join(", "));
  const word = records.find((record) => typeof record.code_v2 === "string" || typeof record.text_qpc_hafs === "string") ?? records[0];
  console.log("sample word:", JSON.stringify(word).slice(0, 500));
}

// 3. The app's own page builder, on the real snapshot.
const { pagesFromSnapshot } = await import("../src/lib/offline/content-sync.ts").catch(() => ({ pagesFromSnapshot: null }));
if (!pagesFromSnapshot) {
  console.log("(page builder is TypeScript; run this check through tsx or vitest to exercise it)");
} else {
  const built = pagesFromSnapshot(records);
  console.log(`pages built: ${built.size}`);
  const page1 = built.get(1);
  console.log(`page 1 verses: ${page1?.verses?.length ?? 0}, words: ${page1?.verses?.reduce((total, verse) => total + (verse.words?.length ?? 0), 0) ?? 0}`);
}
