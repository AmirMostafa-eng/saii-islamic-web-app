// Builds the web bundle that goes inside the Android app: the recitation page only.
// Every other route is moved aside for the build, so no other page is ever exported,
// and anything that is not the page itself is dropped from the export afterwards.
import { execSync } from "node:child_process";
import { mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const app = path.join(root, "src/app");
const aside = path.join(root, ".app-aside");

rmSync(aside, { recursive: true, force: true });
mkdirSync(aside, { recursive: true });
const moved = [];
for (const name of readdirSync(app)) {
  if (!statSync(path.join(app, name)).isDirectory()) continue;
  renameSync(path.join(app, name), path.join(aside, name));
  moved.push(name);
}

try {
  execSync("npm run build", { stdio: "inherit" });
} finally {
  for (const name of moved) renameSync(path.join(aside, name), path.join(app, name));
  rmSync(aside, { recursive: true, force: true });
}

const out = path.join(root, "out");
const drop = /^(404|404\.html|_not-found|.*\.txt)$/;
for (const name of readdirSync(out)) {
  if (drop.test(name)) rmSync(path.join(out, name), { recursive: true, force: true });
}
const left = readdirSync(out).filter((name) => name.endsWith(".html") || statSync(path.join(out, name)).isDirectory());
console.log("kept:", left.join(" "));
