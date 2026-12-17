setTimeout(() => { console.error("TIMEOUT"); process.exit(1); }, 20000).unref();

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { isNewerVersion } from "../src/config/version";
import { TOOL_REGISTRY } from "../src/lib/tools/registry";

console.log("=== ZENODECK & ZENOTAP v1.0.41 RELEASE VERIFICATION ===");

const root = path.resolve(__dirname, "..");

// 1. Version Synchronization
console.log("\n[1/4] Checking v1.0.41+ version synchronization...");
const versionTs = fs.readFileSync(path.join(root, "src/config/version.ts"), "utf-8");
assert(!isNewerVersion("1.0.41", versionTs.match(/APP_VERSION = "(\d+\.\d+\.\d+)"/)?.[1] || "0.0.0"), 'src/config/version.ts !isNewerVersion("1.0.41", APP_VERSION)');

const pkgJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf-8"));
assert(!isNewerVersion("1.0.41", pkgJson.version), 'package.json version >= "1.0.41"');
assert(pkgJson.scripts["test:ci"].includes("test-image-compressor-lossless.ts"), "package.json test:ci includes test-image-compressor-lossless.ts");
assert(pkgJson.scripts["test:ci"].includes("test-v1-0-41-release.ts"), "package.json test:ci includes test-v1-0-41-release.ts");

const gradle = fs.readFileSync(path.join(root, "android/app/build.gradle"), "utf-8");
assert(!isNewerVersion("1.0.41", gradle.match(/versionName "(\d+\.\d+\.\d+)"/)?.[1] || "0.0.0"), 'build.gradle versionName >= "1.0.41"');
assert(Number(gradle.match(/versionCode (\d+)/)?.[1] || 0) >= 10041, "build.gradle versionCode >= 10041");

const changelog = fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf-8");
assert(changelog.includes("## [1.0.41] — 2026-11-30"), "CHANGELOG.md documents [1.0.41]");

const releaseNotes = fs.readFileSync(path.join(root, "RELEASE_NOTES_v1.0.41.md"), "utf-8");
assert(releaseNotes.includes("v1.0.41") && releaseNotes.includes("10041"), "RELEASE_NOTES_v1.0.41.md valid");

const readme = fs.readFileSync(path.join(root, "README.md"), "utf-8");
assert(readme.includes("v1.0.41"), "README.md highlights v1.0.41");

const whatsNew = fs.readFileSync(path.join(root, "src/components/shell/whats-new-modal.tsx"), "utf-8");
assert(whatsNew.includes("Lossless Image Compressor"), "whats-new-modal.tsx includes v1.0.41 Lossless Image Compressor card");
assert(whatsNew.includes("YouTube Short-Link &amp; Cloud Fix"), "whats-new-modal.tsx retains v1.0.40 card");
console.log("✅ Version parity, changelog, release notes, README & What's New verified.");

// 2. Lossless Image Compressor Tool & Codecs
console.log("\n[2/4] Checking image-compressor registry & lossless codec files...");
const imageTool = TOOL_REGISTRY.find((t) => t.id === "image-compressor");
assert(Boolean(imageTool) && imageTool!.requiresEngine === false, "TOOL_REGISTRY declares image-compressor with instant launch");

const requiredFiles = [
  "src/lib/imaging/lossless-deflate.ts",
  "src/lib/imaging/lossless-png.ts",
  "src/lib/imaging/lossless-jpeg.ts",
  "src/lib/imaging/lossless-image-compressor.ts",
  "src/lib/imaging/lossless-worker-client.ts",
  "src/lib/imaging/zip-store.ts",
  "src/workers/lossless-image.worker.ts",
  "src/components/tools/image-compressor.tsx",
];
for (const rel of requiredFiles) {
  assert(fs.existsSync(path.join(root, rel)), `${rel} exists`);
}
console.log("✅ All lossless image compressor modules verified.");

// 3. Native Android Compatibility Guards
console.log("\n[3/4] Checking Android API compatibility & test coverage...");
const imeService = fs.readFileSync(path.join(root, "android/app/src/main/java/com/omnitool/app/keyboard/ZenoDeckKeyboardService.kt"), "utf-8");
const mainActivity = fs.readFileSync(path.join(root, "android/app/src/main/java/com/omnitool/app/MainActivity.java"), "utf-8");
assert(imeService.includes("getPointerRawX") && imeService.includes("Build.VERSION_CODES.Q"), "ZenoDeckKeyboardService.kt implements API < 29 raw coordinate fallback");
assert(mainActivity.includes("Build.VERSION_CODES.O") && mainActivity.includes("JSONObject.quote"), "MainActivity.java enforces API 26 WebView guard and safe JSON quoting");
assert(fs.existsSync(path.join(root, "android/app/src/test/java/com/omnitool/app/ZenoDeckNativeUnitTest.kt")), "ZenoDeckNativeUnitTest.kt exists");
console.log("✅ Native Android hardening verified.");

// 4. Android Build Hygiene
console.log("\n[4/4] Checking Android build invariants...");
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
console.log("✅ Android build hygiene verified.");

console.log("\n🎉 ALL v1.0.41 RELEASE CHECKS PASSED (100% GREEN)!");
process.exit(0);
