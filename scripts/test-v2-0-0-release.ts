setTimeout(() => { console.error("TIMEOUT"); process.exit(1); }, 20000).unref();

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { APP_VERSION, isNewerVersion } from "../src/config/version";

console.log("=== ZENODECK & ZENOTAP v2.0.0 RELEASE VERIFICATION ===");

const root = path.resolve(__dirname, "..");

// 1. Version Synchronization
console.log("\n[1/3] Checking v2.0.0 version synchronization...");
assert(!isNewerVersion("2.0.0", APP_VERSION), `src/config/version.ts APP_VERSION >= "2.0.0" (got ${APP_VERSION})`);

const pkgJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf-8"));
assert(!isNewerVersion("2.0.0", pkgJson.version), `package.json version >= "2.0.0" (got ${pkgJson.version})`);
assert(pkgJson.scripts["test:ci"].includes("test-v2-0-0-release.ts"), "package.json test:ci includes test-v2-0-0-release.ts");

const gradle = fs.readFileSync(path.join(root, "android/app/build.gradle"), "utf-8");
const gradleName = gradle.match(/versionName "(\d+\.\d+\.\d+)"/)?.[1] || "0.0.0";
const gradleCode = Number(gradle.match(/versionCode (\d+)/)?.[1] || 0);
assert(!isNewerVersion("2.0.0", gradleName), `build.gradle versionName >= "2.0.0" (got ${gradleName})`);
assert(gradleCode >= 20000, `build.gradle versionCode >= 20000 (got ${gradleCode})`);

const changelog = fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf-8");
assert(changelog.includes("## [2.0.0] — 2026-12-17"), "CHANGELOG.md documents [2.0.0]");

const releaseNotes = fs.readFileSync(path.join(root, "RELEASE_NOTES_v2.0.0.md"), "utf-8");
assert(releaseNotes.includes("v2.0.0") && releaseNotes.includes("20000"), "RELEASE_NOTES_v2.0.0.md valid");

const readme = fs.readFileSync(path.join(root, "README.md"), "utf-8");
assert(readme.includes("v2.0.0"), "README.md highlights v2.0.0");
const readmeDlVer = readme.match(/releases\/download\/v(\d+\.\d+\.\d+)\/zenodeck\.mobileconfig/)?.[1] || "0.0.0";
assert(!isNewerVersion("2.0.0", readmeDlVer), `README.md links .mobileconfig release asset (>= v2.0.0, got ${readmeDlVer})`);

const whatsNew = fs.readFileSync(path.join(root, "src/components/shell/whats-new-modal.tsx"), "utf-8");
assert(whatsNew.includes("898-Route QA &amp; Engine v2.0"), "whats-new-modal.tsx highlights v2.0.0");
assert(whatsNew.includes("Search Engine SEO &amp; Direct URLs"), "whats-new-modal.tsx preserves v1.0.49 parity");
assert(whatsNew.includes("845+ Local Tools &amp; 60 Studios"), "whats-new-modal.tsx preserves v1.0.48 parity");
assert(whatsNew.includes("High-Fidelity ASCII Studio"), "whats-new-modal.tsx preserves v1.0.45 parity");
console.log("✅ Version parity, changelog, release notes, README & What's New verified.");

// 2. QA Stability Fixes Verification
console.log("\n[2/3] Checking v2.0.0 browser QA fix invariants...");
const audioDsp = fs.readFileSync(path.join(root, "src/lib/audio-dsp.ts"), "utf-8");
assert(audioDsp.includes("compileFFmpegAudioFilterArgs"), "audio-dsp.ts exports compileFFmpegAudioFilterArgs");

const dropZone = fs.readFileSync(path.join(root, "src/components/media/drop-zone.tsx"), "utf-8");
assert(dropZone.includes("matchesAccept"), "drop-zone.tsx uses matchesAccept wildcard/MIME matcher");

const macroView = fs.readFileSync(path.join(root, "src/components/macros/MacroStudioView.tsx"), "utf-8");
assert(macroView.includes("/mnt_0"), "MacroStudioView.tsx mounts inputs at /mnt_0");

const mediaInfo = fs.readFileSync(path.join(root, "src/app/api/youtube/info/route.ts"), "utf-8");
assert(mediaInfo.includes("classifyResolveErrorStatus"), "youtube/info/route.ts classifies client 400/422 errors");

const sw = fs.readFileSync(path.join(root, "public/sw.js"), "utf-8");
assert(sw.includes("zenodeck-v3.14.0") && sw.includes('event.request.mode === "navigate"'), "sw.js uses Network-First navigation cache");
console.log("✅ v2.0.0 QA fix invariants verified.");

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

console.log("\n🎉 ALL v2.0.0 RELEASE CHECKS PASSED (100% GREEN)!");
process.exit(0);
