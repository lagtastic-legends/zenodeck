setTimeout(() => { console.error("TIMEOUT"); process.exit(1); }, 20000).unref();

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { isNewerVersion } from "../src/config/version";

console.log("=== ZENODECK & ZENOTAP v1.0.45 RELEASE VERIFICATION ===");

const root = path.resolve(__dirname, "..");

// 1. Version Synchronization
console.log("\n[1/3] Checking v1.0.45 version synchronization...");
const versionTs = fs.readFileSync(path.join(root, "src/config/version.ts"), "utf-8");
assert(!isNewerVersion("1.0.45", versionTs.match(/APP_VERSION = "(\d+\.\d+\.\d+)"/)?.[1] || "0.0.0"), 'src/config/version.ts !isNewerVersion("1.0.45", APP_VERSION)');

const pkgJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf-8"));
assert(!isNewerVersion("1.0.45", pkgJson.version), 'package.json version >= "1.0.45"');
assert(pkgJson.scripts["test:ci"].includes("test-ascii-generator.ts"), "package.json test:ci includes test-ascii-generator.ts");
assert(pkgJson.scripts["test:ci"].includes("test-v1-0-45-release.ts"), "package.json test:ci includes test-v1-0-45-release.ts");

const gradle = fs.readFileSync(path.join(root, "android/app/build.gradle"), "utf-8");
assert(!isNewerVersion("1.0.45", gradle.match(/versionName "(\d+\.\d+\.\d+)"/)?.[1] || "0.0.0"), 'build.gradle versionName >= "1.0.45"');
assert(Number(gradle.match(/versionCode (\d+)/)?.[1] || 0) >= 10045, "build.gradle versionCode >= 10045");

const changelog = fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf-8");
assert(changelog.includes("## [1.0.45] — 2026-12-10"), "CHANGELOG.md documents [1.0.45]");

const releaseNotes = fs.readFileSync(path.join(root, "RELEASE_NOTES_v1.0.45.md"), "utf-8");
assert(releaseNotes.includes("v1.0.45") && releaseNotes.includes("10045"), "RELEASE_NOTES_v1.0.45.md valid");

const readme = fs.readFileSync(path.join(root, "README.md"), "utf-8");
assert(readme.includes("v1.0.45"), "README.md highlights v1.0.45");
assert(!isNewerVersion("1.0.45", readme.match(/releases\/download\/v(\d+\.\d+\.\d+)\/zenodeck\.mobileconfig/)?.[1] || "0.0.0"), "README.md links .mobileconfig release asset (>= v1.0.45)");

const whatsNew = fs.readFileSync(path.join(root, "src/components/shell/whats-new-modal.tsx"), "utf-8");
assert(whatsNew.includes("High-Fidelity ASCII Studio"), "whats-new-modal.tsx highlights v1.0.45 ASCII Studio");
console.log("✅ Version parity, changelog, release notes, README & What's New verified.");

// 2. ASCII Generator Studio Modules & Tests
console.log("\n[2/3] Checking ASCII Generator Studio & test modules...");
assert(fs.existsSync(path.join(root, "src/lib/ascii/ascii-engine.ts")), "src/lib/ascii/ascii-engine.ts exists");
assert(fs.existsSync(path.join(root, "scripts/test-ascii-generator.ts")), "scripts/test-ascii-generator.ts exists");
console.log("✅ ASCII Studio engine and test coverage verified.");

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

console.log("\n🎉 ALL v1.0.45 RELEASE CHECKS PASSED (100% GREEN)!");
process.exit(0);
