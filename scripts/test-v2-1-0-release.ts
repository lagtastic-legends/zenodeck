setTimeout(() => { console.error("TIMEOUT"); process.exit(1); }, 20000).unref();

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { APP_VERSION, isNewerVersion } from "../src/config/version";

console.log("=== ZENODECK & ZENOTAP v2.1.0 RELEASE VERIFICATION ===");

const root = path.resolve(__dirname, "..");

// 1. Version Synchronization
console.log("\n[1/3] Checking v2.1.0 version synchronization...");
assert(!isNewerVersion("2.1.0", APP_VERSION), `src/config/version.ts APP_VERSION >= "2.1.0" (got ${APP_VERSION})`);

const pkgJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf-8"));
assert(!isNewerVersion("2.1.0", pkgJson.version), `package.json version >= "2.1.0" (got ${pkgJson.version})`);
assert(pkgJson.scripts["test:ci"].includes("test-v2-1-0-release.ts"), "package.json test:ci includes test-v2-1-0-release.ts");
assert(pkgJson.scripts["test:ci"].includes("test-auto-caption-studio.ts"), "package.json test:ci includes test-auto-caption-studio.ts");

const gradle = fs.readFileSync(path.join(root, "android/app/build.gradle"), "utf-8");
const gradleName = gradle.match(/versionName "(\d+\.\d+\.\d+)"/)?.[1] || "0.0.0";
const gradleCode = Number(gradle.match(/versionCode (\d+)/)?.[1] || 0);
assert(!isNewerVersion("2.1.0", gradleName), `build.gradle versionName >= "2.1.0" (got ${gradleName})`);
assert(gradleCode >= 20100, `build.gradle versionCode >= 20100 (got ${gradleCode})`);

const changelog = fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf-8");
assert(changelog.includes("## [2.1.0] — 2026-12-19"), "CHANGELOG.md documents [2.1.0]");

const releaseNotes = fs.readFileSync(path.join(root, "RELEASE_NOTES_v2.1.0.md"), "utf-8");
assert(releaseNotes.includes("v2.1.0") && releaseNotes.includes("20100"), "RELEASE_NOTES_v2.1.0.md valid");

const readme = fs.readFileSync(path.join(root, "README.md"), "utf-8");
assert(readme.includes("v2.1.0"), "README.md highlights v2.1.0");
const readmeDlVer = readme.match(/releases\/download\/v(\d+\.\d+\.\d+)\/zenodeck\.mobileconfig/)?.[1] || "0.0.0";
assert(!isNewerVersion("2.1.0", readmeDlVer), `README.md links .mobileconfig release asset (>= v2.1.0, got ${readmeDlVer})`);

const whatsNew = fs.readFileSync(path.join(root, "src/components/shell/whats-new-modal.tsx"), "utf-8");
assert(whatsNew.includes("Offline AI Auto-Caption Studio"), "whats-new-modal.tsx highlights v2.1.0");
assert(whatsNew.includes("898-Route QA &amp; Engine v2.0"), "whats-new-modal.tsx preserves v2.0.0 parity");
assert(whatsNew.includes("Search Engine SEO &amp; Direct URLs"), "whats-new-modal.tsx preserves v1.0.49 parity");
assert(whatsNew.includes("845+ Local Tools &amp; 60 Studios"), "whats-new-modal.tsx preserves v1.0.48 parity");
assert(whatsNew.includes("ASCII Photo Upload Fix"), "whats-new-modal.tsx preserves v1.0.47 parity");
console.log("✅ Version parity, changelog, release notes, README & What's New verified.");

// 2. Auto-Caption & Whisper Studio Release Invariants
console.log("\n[2/3] Checking v2.1.0 Auto-Caption & Whisper invariants...");
const workerSrc = fs.readFileSync(path.join(root, "src/workers/whisper.worker.ts"), "utf-8");
assert(workerSrc.includes('device: "wasm"') && workerSrc.includes('dtype: "q8"'), "whisper.worker.ts uses deterministic WASM SIMD q8");
assert(!workerSrc.includes('device: "webgpu"'), "whisper.worker.ts does not regress to corrupted WebGPU q8");

const nextConfig = fs.readFileSync(path.join(root, "next.config.ts"), "utf-8");
assert(nextConfig.includes("ort-wasm") && nextConfig.includes("emit: false"), "next.config.ts excludes duplicate ort-wasm binaries");

const studioSrc = fs.readFileSync(path.join(root, "src/components/tools/auto-caption-studio.tsx"), "utf-8");
assert(studioSrc.includes("bottom-14") && studioSrc.includes('shortLabel: "Burn"'), "auto-caption-studio.tsx keeps mobile tabs & video control clearance");
console.log("✅ v2.1.0 Auto-Caption & Whisper invariants verified.");

// 3. Build Hygiene
console.log("\n[3/3] Checking Android build invariants...");
function hasBadBinary(dir: string): boolean {
  if (!fs.existsSync(dir)) return false;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory() && hasBadBinary(full)) return true;
    if (entry.isFile() && /\.(apk|aab|onnx|ttf|otf)$/i.test(entry.name)) return true;
  }
  return false;
}
assert(!hasBadBinary(path.join(root, "public")), "public/ contains zero leaked .apk/.aab/.onnx/.ttf/.otf binaries");
console.log("✅ Build hygiene verified.");

console.log("\n🎉 ALL v2.1.0 RELEASE CHECKS PASSED (100% GREEN)!");
process.exit(0);
