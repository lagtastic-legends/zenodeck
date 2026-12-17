setTimeout(() => { console.error("TIMEOUT"); process.exit(1); }, 20000).unref();

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { isNewerVersion } from "../src/config/version";

console.log("=== ZENODECK & ZENOTAP v1.0.43 RELEASE VERIFICATION ===");

const root = path.resolve(__dirname, "..");

// 1. Version Synchronization
console.log("\n[1/3] Checking v1.0.43 version synchronization...");
const versionTs = fs.readFileSync(path.join(root, "src/config/version.ts"), "utf-8");
assert(!isNewerVersion("1.0.43", versionTs.match(/APP_VERSION = "(\d+\.\d+\.\d+)"/)?.[1] || "0.0.0"), 'src/config/version.ts !isNewerVersion("1.0.43", APP_VERSION)');

const pkgJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf-8"));
assert(!isNewerVersion("1.0.43", pkgJson.version), 'package.json version >= "1.0.43"');
assert(pkgJson.scripts["test:ci"].includes("test-security-perf-a11y-hardening.ts"), "package.json test:ci includes test-security-perf-a11y-hardening.ts");
assert(pkgJson.scripts["test:ci"].includes("test-v1-0-43-release.ts"), "package.json test:ci includes test-v1-0-43-release.ts");

const gradle = fs.readFileSync(path.join(root, "android/app/build.gradle"), "utf-8");
assert(!isNewerVersion("1.0.43", gradle.match(/versionName "(\d+\.\d+\.\d+)"/)?.[1] || "0.0.0"), 'build.gradle versionName >= "1.0.43"');
assert(Number(gradle.match(/versionCode (\d+)/)?.[1] || 0) >= 10043, "build.gradle versionCode >= 10043");

const changelog = fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf-8");
assert(changelog.includes("## [1.0.43] — 2026-12-02"), "CHANGELOG.md documents [1.0.43]");

const releaseNotes = fs.readFileSync(path.join(root, "RELEASE_NOTES_v1.0.43.md"), "utf-8");
assert(releaseNotes.includes("v1.0.43") && releaseNotes.includes("10043"), "RELEASE_NOTES_v1.0.43.md valid");

const readme = fs.readFileSync(path.join(root, "README.md"), "utf-8");
assert(readme.includes("v1.0.43"), "README.md highlights v1.0.43");
assert(!isNewerVersion("1.0.43", readme.match(/releases\/download\/v(\d+\.\d+\.\d+)\/zenodeck\.mobileconfig/)?.[1] || "0.0.0"), "README.md links .mobileconfig release asset (>= v1.0.43)");

const whatsNew = fs.readFileSync(path.join(root, "src/components/shell/whats-new-modal.tsx"), "utf-8");
assert(whatsNew.includes("Security, Perf &amp; A11y Hardening"), "whats-new-modal.tsx highlights v1.0.43 hardening");
console.log("✅ Version parity, changelog, release notes, README & What's New verified.");

// 2. Hardening, Lint & CI Coverage
console.log("\n[2/3] Checking CI workflow & hardening script wiring...");
const ciYml = fs.readFileSync(path.join(root, ".github/workflows/ci.yml"), "utf-8");
assert(ciYml.includes("npm run lint"), "ci.yml runs npm run lint");
assert(fs.existsSync(path.join(root, "scripts/test-security-perf-a11y-hardening.ts")), "test-security-perf-a11y-hardening.ts exists");
console.log("✅ CI & verification coverage verified.");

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

console.log("\n🎉 ALL v1.0.43 RELEASE CHECKS PASSED (100% GREEN)!");
process.exit(0);
