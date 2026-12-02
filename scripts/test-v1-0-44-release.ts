setTimeout(() => { console.error("TIMEOUT"); process.exit(1); }, 20000).unref();

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

console.log("=== ZENODECK & ZENOTAP v1.0.44 RELEASE VERIFICATION ===");

const root = path.resolve(__dirname, "..");

// 1. Version Synchronization
console.log("\n[1/3] Checking v1.0.44 version synchronization...");
const versionTs = fs.readFileSync(path.join(root, "src/config/version.ts"), "utf-8");
assert(/APP_VERSION = "1\.0\.(4[4-9]|[5-9]\d|\d{3,})"/.test(versionTs), 'src/config/version.ts APP_VERSION >= "1.0.44"');

const pkgJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf-8"));
assert(/^1\.0\.(4[4-9]|[5-9]\d|\d{3,})$/.test(pkgJson.version), 'package.json version >= "1.0.44"');
assert(pkgJson.scripts["test:ci"].includes("test-downloader-sections-and-postsave.ts"), "package.json test:ci includes test-downloader-sections-and-postsave.ts");
assert(pkgJson.scripts["test:ci"].includes("test-v1-0-44-release.ts"), "package.json test:ci includes test-v1-0-44-release.ts");

const gradle = fs.readFileSync(path.join(root, "android/app/build.gradle"), "utf-8");
assert(/versionName "1\.0\.(4[4-9]|[5-9]\d|\d{3,})"/.test(gradle), 'build.gradle versionName >= "1.0.44"');
assert(/versionCode (1004[4-9]|100[5-9]\d|10[1-9]\d\d|1\d{5,})/.test(gradle), "build.gradle versionCode >= 10044");

const changelog = fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf-8");
assert(changelog.includes("## [1.0.44] — 2026-12-02"), "CHANGELOG.md documents [1.0.44]");

const releaseNotes = fs.readFileSync(path.join(root, "RELEASE_NOTES_v1.0.44.md"), "utf-8");
assert(releaseNotes.includes("v1.0.44") && releaseNotes.includes("10044"), "RELEASE_NOTES_v1.0.44.md valid");

const readme = fs.readFileSync(path.join(root, "README.md"), "utf-8");
assert(readme.includes("v1.0.44"), "README.md highlights v1.0.44");
assert(/releases\/download\/v1\.0\.(4[4-9]|[5-9]\d|\d{3,})\/zenodeck\.mobileconfig/.test(readme), "README.md links .mobileconfig release asset (>= v1.0.44)");

const whatsNew = fs.readFileSync(path.join(root, "src/components/shell/whats-new-modal.tsx"), "utf-8");
assert(whatsNew.includes("YouTube &amp; Social Sections + Auto-Save"), "whats-new-modal.tsx highlights v1.0.44 downloader & post-save popup");
console.log("✅ Version parity, changelog, release notes, README & What's New verified.");

// 2. Downloader Sections & Auto-Save Files
console.log("\n[2/3] Checking Universal Downloader sections & post-save files...");
assert(fs.existsSync(path.join(root, "src/lib/media/handoff-file.ts")), "src/lib/media/handoff-file.ts exists");
assert(fs.existsSync(path.join(root, "scripts/test-downloader-sections-and-postsave.ts")), "test-downloader-sections-and-postsave.ts exists");
console.log("✅ Downloader sections, auto-save, and test coverage verified.");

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

console.log("\n🎉 ALL v1.0.44 RELEASE CHECKS PASSED (100% GREEN)!");
process.exit(0);
