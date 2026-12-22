import { NextResponse } from "next/server";

// Hands the app a Content Sync access token without putting the client secret in
// the APK. The secret lives here, on the deployment; the device only ever sees a
// short-lived token and the client id, which is what the Content API wants on
// every call (x-auth-token and x-client-id).
//
// Configure the deployment with:
//   QF_TOKEN_URL      the Quran Foundation OAuth2 token endpoint
//   QF_CLIENT_ID      the client id from the Developer Console
//   QF_CLIENT_SECRET  the matching secret
//
// Nothing is served when those are missing: the app then has no Content Sync and
// no offline copy, which is the compliant state rather than a cached guess.

export const dynamic = "force-dynamic";

type Cached = { token: string; expiresAt: number };
let cached: Cached | null = null;

// The app runs from the WebView origin, not from this deployment, so the browser
// asks for the token cross-origin.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type",
};

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: cors });
}

export async function POST() {
  const tokenUrl = process.env.QF_TOKEN_URL;
  const clientId = process.env.QF_CLIENT_ID;
  const clientSecret = process.env.QF_CLIENT_SECRET;
  if (!tokenUrl || !clientId || !clientSecret) {
    return NextResponse.json({ error: "content sync credentials are not configured" }, { status: 503, headers: cors });
  }

  const now = Date.now();
  if (cached && cached.expiresAt > now + 60_000) {
    return NextResponse.json({ access_token: cached.token, client_id: clientId, expires_in: Math.round((cached.expiresAt - now) / 1000) }, { headers: cors });
  }

  // The Quran Foundation client is registered for client_secret_basic: the
  // credentials go in the Authorization header, not in the form body (a body
  // request comes back invalid_client / client_secret_post).
  const basic = Buffer.from(clientId + ":" + clientSecret).toString("base64");
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    scope: "content.sync.read",
  });

  try {
    const response = await fetch(tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", Authorization: "Basic " + basic },
      body,
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    if (!response.ok) {
      return NextResponse.json({ error: "the token endpoint refused the credentials" }, { status: 502, headers: cors });
    }
    const data = (await response.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) {
      return NextResponse.json({ error: "the token endpoint returned no token" }, { status: 502, headers: cors });
    }
    const lifetime = typeof data.expires_in === "number" && data.expires_in > 0 ? data.expires_in : 3600;
    cached = { token: data.access_token, expiresAt: now + lifetime * 1000 };
    return NextResponse.json(
      { access_token: data.access_token, client_id: clientId, expires_in: lifetime },
      { headers: { ...cors, "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "the token endpoint is unreachable" }, { status: 502, headers: cors });
  }
}
