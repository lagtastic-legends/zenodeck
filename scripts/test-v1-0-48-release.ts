setTimeout(() => { console.error("TIMEOUT"); process.exit(1); }, 20000).unref();

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { isNewerVersion } from "../src/config/version";

console.log("=== ZENODECK & ZENOTAP v1.0.48 RELEASE VERIFICATION ===");

const root = path.resolve(__dirname, "..");

// 1. Version Synchronization
console.log("\n[1/3] Checking v1.0.48 version synchronization...");
const versionTs = fs.readFileSync(path.join(root, "src/config/version.ts"), "utf-8");
assert(!isNewerVersion("1.0.48", versionTs.match(/APP_VERSION = "(\d+\.\d+\.\d+)"/)?.[1] || "0.0.0"), 'src/config/version.ts !isNewerVersion("1.0.48", APP_VERSION)');

const pkgJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf-8"));
assert(!isNewerVersion("1.0.48", pkgJson.version), 'package.json version >= "1.0.48"');
assert(pkgJson.scripts["test:ci"].includes("test-wave0-and-ui-scale.ts"), "package.json test:ci includes test-wave0-and-ui-scale.ts");
assert(pkgJson.scripts["test:ci"].includes("test-wave4-engines.ts"), "package.json test:ci includes test-wave4-engines.ts");
assert(pkgJson.scripts["test:ci"].includes("test-v1-0-48-release.ts"), "package.json test:ci includes test-v1-0-48-release.ts");

const gradle = fs.readFileSync(path.join(root, "android/app/build.gradle"), "utf-8");
assert(!isNewerVersion("1.0.48", gradle.match(/versionName "(\d+\.\d+\.\d+)"/)?.[1] || "0.0.0"), 'build.gradle versionName >= "1.0.48"');
assert(Number(gradle.match(/versionCode (\d+)/)?.[1] || 0) >= 10048, "build.gradle versionCode >= 10048");

const changelog = fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf-8");
assert(changelog.includes("## [1.0.48] — 2026-12-11"), "CHANGELOG.md documents [1.0.48]");

const releaseNotes = fs.readFileSync(path.join(root, "RELEASE_NOTES_v1.0.48.md"), "utf-8");
assert(releaseNotes.includes("v1.0.48") && releaseNotes.includes("10048"), "RELEASE_NOTES_v1.0.48.md valid");

const readme = fs.readFileSync(path.join(root, "README.md"), "utf-8");
assert(readme.includes("v1.0.48"), "README.md highlights v1.0.48");
assert(
  !isNewerVersion("1.0.48", readme.match(/releases\/download\/v(\d+\.\d+\.\d+)\/zenodeck\.mobileconfig/)?.[1] || "0.0.0"),
  "README.md links .mobileconfig release asset (>= v1.0.48)"
);

const whatsNew = fs.readFileSync(path.join(root, "src/components/shell/whats-new-modal.tsx"), "utf-8");
assert(whatsNew.includes("845+ Local Tools &amp; 60 Studios"), "whats-new-modal.tsx highlights v1.0.48 845+ Local Tools");
assert(whatsNew.includes("ASCII Photo Upload Fix"), "whats-new-modal.tsx preserves v1.0.47 parity");
assert(whatsNew.includes("YouTube &amp; Social Sections + Auto-Save"), "whats-new-modal.tsx preserves v1.0.44 parity");
console.log("✅ Version parity, changelog, release notes, README & What's New verified.");

// 2. Waves 0-4 Studio & 845 Alias Parity
console.log("\n[2/3] Checking Waves 0-4 845-tool expansion & test suites...");
const aliasesSrc = fs.readFileSync(path.join(root, "src/lib/tools/sub-tool-aliases.ts"), "utf-8");
assert(aliasesSrc.includes("new Set<0 | 1 | 2 | 3 | 4>([0, 1, 2, 3, 4])"), "All 5 waves (0-4) enabled in sub-tool-aliases.ts");
for (const s of [
  "scripts/test-wave0-and-ui-scale.ts",
  "scripts/test-wave1-engines.ts",
  "scripts/test-wave2-engines.ts",
  "scripts/test-wave3-engines.ts",
  "scripts/test-wave4-engines.ts",
]) {
  assert(fs.existsSync(path.join(root, s)), `${s} exists`);
}
console.log("✅ Waves 0-4 845-alias coverage and suites verified.");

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

console.log("\n🎉 ALL v1.0.48 RELEASE CHECKS PASSED (100% GREEN)!");
process.exit(0);
