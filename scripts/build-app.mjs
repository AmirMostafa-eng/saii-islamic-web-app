#!/usr/bin/env node
// Builds the static bundle the Android shell ships inside the APK.
//
// A static export cannot contain the route handlers under src/app/api: in the app
// there is no server, and the same content comes from the device (Content Sync)
// or straight from the public sources. So the API directory is moved aside for
// the duration of the build and put back afterwards, whatever happens.
//
//   node scripts/build-app.mjs            -> out/  (static bundle)
//
// The app is told it is offline at build time through NEXT_PUBLIC_SAII_OFFLINE,
// which is what switches the content layer over.

import { execFileSync } from "node:child_process";
import { existsSync, renameSync, rmSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const apiDir = path.join(root, "src", "app", "api");
const parked = path.join(root, ".api-parked");

function restore() {
  if (existsSync(parked)) renameSync(parked, apiDir);
}

if (!existsSync(apiDir)) {
  console.error("src/app/api is missing; nothing to park, refusing to build");
  process.exit(1);
}

// A clean tree: .next carries generated types for the routes that are parked
// for this build, and they would fail the type check.
rmSync(path.join(root, ".next"), { recursive: true, force: true });
renameSync(apiDir, parked);
try {
  execFileSync(process.execPath, [path.join(root, "node_modules", "next", "dist", "bin", "next"), "build"], {
    stdio: "inherit",
    env: {
      ...process.env,
      SAII_STATIC_EXPORT: "1",
      NEXT_PUBLIC_SAII_OFFLINE: "1",
      // Content Sync needs an access token, and the client secret cannot live in
      // the app. The deployment holds the secret; the app asks it for a token.
      NEXT_PUBLIC_SAII_SYNC_TOKEN_URL:
        process.env.SAII_SYNC_TOKEN_URL ?? "https://saii-islamic-web-app.vercel.app/api/content-sync/token",
      NEXT_PUBLIC_SAII_SYNC_BASE: process.env.SAII_SYNC_BASE ?? "https://apis.quran.foundation/content/api/v4",
      NEXT_PUBLIC_SAII_SYNC_RESOURCES: process.env.SAII_SYNC_RESOURCES ?? "mushafs:1;quran_core:1",
    },
  });
} finally {
  restore();
}

if (!existsSync(path.join(root, "out"))) {
  console.error("the export produced no out/ directory");
  process.exit(1);
}
console.log("static bundle written to out/");
