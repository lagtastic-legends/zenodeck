setTimeout(() => { console.error("TIMEOUT"); process.exit(1); }, 20000).unref();

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { isNewerVersion } from "../src/config/version";

console.log("=== ZENODECK & ZENOTAP v1.0.49 RELEASE VERIFICATION ===");

const root = path.resolve(__dirname, "..");

// 1. Version Synchronization
console.log("\n[1/3] Checking v1.0.49 version synchronization...");
const versionTs = fs.readFileSync(path.join(root, "src/config/version.ts"), "utf-8");
assert(!isNewerVersion("1.0.49", versionTs.match(/APP_VERSION = "(\d+\.\d+\.\d+)"/)?.[1] || "0.0.0"), 'src/config/version.ts !isNewerVersion("1.0.49", APP_VERSION)');

const pkgJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf-8"));
assert(!isNewerVersion("1.0.49", pkgJson.version), 'package.json version >= "1.0.49"');
assert(pkgJson.scripts["test:ci"].includes("test-seo-architecture.ts"), "package.json test:ci includes test-seo-architecture.ts");
assert(pkgJson.scripts["test:ci"].includes("test-v1-0-49-release.ts"), "package.json test:ci includes test-v1-0-49-release.ts");

const gradle = fs.readFileSync(path.join(root, "android/app/build.gradle"), "utf-8");
assert(!isNewerVersion("1.0.49", gradle.match(/versionName "(\d+\.\d+\.\d+)"/)?.[1] || "0.0.0"), 'build.gradle versionName >= "1.0.49"');
assert(Number(gradle.match(/versionCode (\d+)/)?.[1] || 0) >= 10049, "build.gradle versionCode >= 10049");

const changelog = fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf-8");
assert(changelog.includes("## [1.0.49] — 2026-12-12"), "CHANGELOG.md documents [1.0.49]");

const releaseNotes = fs.readFileSync(path.join(root, "RELEASE_NOTES_v1.0.49.md"), "utf-8");
assert(releaseNotes.includes("v1.0.49") && releaseNotes.includes("10049"), "RELEASE_NOTES_v1.0.49.md valid");

const readme = fs.readFileSync(path.join(root, "README.md"), "utf-8");
assert(readme.includes("v1.0.49"), "README.md highlights v1.0.49");
assert(
  !isNewerVersion("1.0.49", readme.match(/releases\/download\/v(\d+\.\d+\.\d+)\/zenodeck\.mobileconfig/)?.[1] || "0.0.0"),
  "README.md links .mobileconfig release asset (>= v1.0.49)"
);

const whatsNew = fs.readFileSync(path.join(root, "src/components/shell/whats-new-modal.tsx"), "utf-8");
assert(whatsNew.includes("Search Engine SEO &amp; Direct URLs"), "whats-new-modal.tsx highlights v1.0.49 SEO");
assert(whatsNew.includes("845+ Local Tools &amp; 60 Studios"), "whats-new-modal.tsx preserves v1.0.48 parity");
assert(whatsNew.includes("High-Fidelity ASCII Studio"), "whats-new-modal.tsx preserves v1.0.45 parity");
console.log("✅ Version parity, changelog, release notes, README & What's New verified.");

// 2. SEO Route & IndexNow Modules
console.log("\n[2/3] Checking SEO architecture & test coverage...");
for (const f of [
  "src/config/site.ts",
  "src/lib/seo/json-ld.ts",
  "src/lib/seo/tool-seo-content.ts",
  "src/app/tools/page.tsx",
  "src/app/tools/[slug]/page.tsx",
  "src/app/category/[category]/page.tsx",
  "src/app/opengraph-image.tsx",
  "src/app/api/indexnow/route.ts",
  "public/zenodeck845tools00indexnowkey2026.txt",
  "scripts/submit-indexnow.ts",
  "scripts/test-seo-architecture.ts",
]) {
  assert(fs.existsSync(path.join(root, f)), `${f} exists`);
}
console.log("✅ SEO modules, OpenGraph card & IndexNow scripts verified.");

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

console.log("\n🎉 ALL v1.0.49 RELEASE CHECKS PASSED (100% GREEN)!");
process.exit(0);
