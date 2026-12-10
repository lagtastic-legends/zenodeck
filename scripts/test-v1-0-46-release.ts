setTimeout(() => { console.error("TIMEOUT"); process.exit(1); }, 20000).unref();

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

console.log("=== ZENODECK & ZENOTAP v1.0.46 RELEASE VERIFICATION ===");

const root = path.resolve(__dirname, "..");

// 1. Version Synchronization
console.log("\n[1/3] Checking v1.0.46 version synchronization...");
const versionTs = fs.readFileSync(path.join(root, "src/config/version.ts"), "utf-8");
assert(/APP_VERSION = "1\.0\.(4[6-9]|[5-9]\d|\d{3,})"/.test(versionTs), 'src/config/version.ts APP_VERSION >= "1.0.46"');

const pkgJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf-8"));
assert(/^1\.0\.(4[6-9]|[5-9]\d|\d{3,})$/.test(pkgJson.version), 'package.json version >= "1.0.46"');
assert(
  pkgJson.scripts["test:ci"].includes("test-codebase-hardening-v2.ts"),
  "package.json test:ci includes test-codebase-hardening-v2.ts"
);
assert(
  pkgJson.scripts["test:ci"].includes("test-v1-0-46-release.ts"),
  "package.json test:ci includes test-v1-0-46-release.ts"
);

const gradle = fs.readFileSync(path.join(root, "android/app/build.gradle"), "utf-8");
assert(/versionName "1\.0\.(4[6-9]|[5-9]\d|\d{3,})"/.test(gradle), 'build.gradle versionName >= "1.0.46"');
assert(/versionCode (1004[6-9]|100[5-9]\d|10[1-9]\d\d|1\d{5,})/.test(gradle), "build.gradle versionCode >= 10046");

const changelog = fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf-8");
assert(changelog.includes("## [1.0.46] — 2026-12-10"), "CHANGELOG.md documents [1.0.46]");

const releaseNotes = fs.readFileSync(path.join(root, "RELEASE_NOTES_v1.0.46.md"), "utf-8");
assert(releaseNotes.includes("v1.0.46") && releaseNotes.includes("10046"), "RELEASE_NOTES_v1.0.46.md valid");

const readme = fs.readFileSync(path.join(root, "README.md"), "utf-8");
assert(readme.includes("v1.0.46"), "README.md highlights v1.0.46");
assert(
  /releases\/download\/v1\.0\.(4[6-9]|[5-9]\d|\d{3,})\/zenodeck\.mobileconfig/.test(readme),
  "README.md links .mobileconfig release asset (>= v1.0.46)"
);

const whatsNew = fs.readFileSync(path.join(root, "src/components/shell/whats-new-modal.tsx"), "utf-8");
assert(whatsNew.includes("Codebase Hardening &amp; Hygiene"), "whats-new-modal.tsx highlights v1.0.46 hardening");
assert(whatsNew.includes("iPhone &amp; iPad Profile Config"), "whats-new-modal.tsx preserves v1.0.42 parity");
console.log("✅ Version parity, changelog, release notes, README & What's New verified.");

// 2. Hardening V2 Modules & Tests
console.log("\n[2/3] Checking Hardening V2 helpers & test modules...");
const streamSec = fs.readFileSync(path.join(root, "src/lib/media/stream-security.ts"), "utf-8");
assert(streamSec.includes("fetchSafeMediaStream"), "stream-security.ts exports fetchSafeMediaStream");
assert(
  fs.existsSync(path.join(root, "scripts/test-codebase-hardening-v2.ts")),
  "scripts/test-codebase-hardening-v2.ts exists"
);
console.log("✅ Hardening helpers and test coverage verified.");

// 3. Build Hygiene
console.log("\n[3/3] Checking Android build invariants...");
function hasApkInDir(dir: string): boolean {
  if (!fs.existsSync(dir)) return false;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory() && hasApkInDir(full)) return true;
    if (entry.isFile() && /\.(apk|aab)$/i.test(entry.name)) return true;
  }
  return false;
}
assert(!hasApkInDir(path.join(root, "public")), "public/ contains zero leaked .apk/.aab binaries");
console.log("✅ Build hygiene verified.");

console.log("\n🎉 ALL v1.0.46 RELEASE CHECKS PASSED (100% GREEN)!");
process.exit(0);
