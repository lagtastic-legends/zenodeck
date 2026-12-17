setTimeout(() => { console.error("TIMEOUT"); process.exit(1); }, 20000).unref();

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { isNewerVersion } from "../src/config/version";

console.log("=== ZENODECK & ZENOTAP v1.0.42 RELEASE VERIFICATION ===");

const root = path.resolve(__dirname, "..");

// 1. Version Synchronization
console.log("\n[1/4] Checking v1.0.42 version synchronization...");
const versionTs = fs.readFileSync(path.join(root, "src/config/version.ts"), "utf-8");
assert(!isNewerVersion("1.0.42", versionTs.match(/APP_VERSION = "(\d+\.\d+\.\d+)"/)?.[1] || "0.0.0"), 'src/config/version.ts !isNewerVersion("1.0.42", APP_VERSION)');

const pkgJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf-8"));
assert(!isNewerVersion("1.0.42", pkgJson.version), 'package.json version >= "1.0.42"');
assert(pkgJson.scripts["test:ci"].includes("test-ios-profile-config.ts"), "package.json test:ci includes test-ios-profile-config.ts");
assert(pkgJson.scripts["test:ci"].includes("test-v1-0-42-release.ts"), "package.json test:ci includes test-v1-0-42-release.ts");

const gradle = fs.readFileSync(path.join(root, "android/app/build.gradle"), "utf-8");
assert(!isNewerVersion("1.0.42", gradle.match(/versionName "(\d+\.\d+\.\d+)"/)?.[1] || "0.0.0"), 'build.gradle versionName >= "1.0.42"');
assert(Number(gradle.match(/versionCode (\d+)/)?.[1] || 0) >= 10042, "build.gradle versionCode >= 10042");

const changelog = fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf-8");
assert(changelog.includes("## [1.0.42] — 2026-12-01"), "CHANGELOG.md documents [1.0.42]");

const releaseNotes = fs.readFileSync(path.join(root, "RELEASE_NOTES_v1.0.42.md"), "utf-8");
assert(releaseNotes.includes("v1.0.42") && releaseNotes.includes("10042"), "RELEASE_NOTES_v1.0.42.md valid");

const readme = fs.readFileSync(path.join(root, "README.md"), "utf-8");
assert(readme.includes("v1.0.42"), "README.md highlights v1.0.42");
assert(!isNewerVersion("1.0.42", readme.match(/releases\/download\/v(\d+\.\d+\.\d+)\/zenodeck\.mobileconfig/)?.[1] || "0.0.0"), "README.md links GitHub Release .mobileconfig asset");

const whatsNew = fs.readFileSync(path.join(root, "src/components/shell/whats-new-modal.tsx"), "utf-8");
assert(whatsNew.includes("iPhone &amp; iPad Profile Config"), "whats-new-modal.tsx highlights iPhone & iPad Profile Config");
console.log("✅ Version parity, changelog, release notes, README & What's New verified.");

// 2. GitHub Release Workflow & iPhone Configuration Files
console.log("\n[2/4] Checking GitHub Release .mobileconfig staging...");
const releaseYml = fs.readFileSync(path.join(root, ".github/workflows/release.yml"), "utf-8");
assert(releaseYml.includes("public/zenodeck.mobileconfig"), "release.yml copies public/zenodeck.mobileconfig into dist/");
assert(releaseYml.includes("dist/*.mobileconfig"), "release.yml attaches dist/*.mobileconfig to GitHub Release");

const staticMobileconfig = fs.readFileSync(path.join(root, "public/zenodeck.mobileconfig"), "utf-8");
assert(staticMobileconfig.includes("<key>IgnoreManifestScope</key>"), "public/zenodeck.mobileconfig declares IgnoreManifestScope");
assert(fs.existsSync(path.join(root, "src/lib/ios/mobileconfig.ts")), "src/lib/ios/mobileconfig.ts exists");
assert(fs.existsSync(path.join(root, "src/components/dialogs/ios-profile-card.tsx")), "src/components/dialogs/ios-profile-card.tsx exists");
console.log("✅ GitHub Release .mobileconfig packaging verified.");

// 3. Build Hygiene
console.log("\n[3/4] Checking Android build invariants...");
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

console.log("\n🎉 ALL v1.0.42 RELEASE CHECKS PASSED (100% GREEN)!");
process.exit(0);
