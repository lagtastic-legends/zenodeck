setTimeout(() => { console.error("TIMEOUT"); process.exit(1); }, 20000).unref();

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

console.log("=== ZENODECK & ZENOTAP v1.0.47 RELEASE VERIFICATION ===");

const root = path.resolve(__dirname, "..");

// 1. Version Synchronization
console.log("\n[1/3] Checking v1.0.47 version synchronization...");
const versionTs = fs.readFileSync(path.join(root, "src/config/version.ts"), "utf-8");
assert(/APP_VERSION = "1\.0\.(4[7-9]|[5-9]\d|\d{3,})"/.test(versionTs), 'src/config/version.ts APP_VERSION >= "1.0.47"');

const pkgJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf-8"));
assert(/^1\.0\.(4[7-9]|[5-9]\d|\d{3,})$/.test(pkgJson.version), 'package.json version >= "1.0.47"');
assert(
  pkgJson.scripts["test:ci"].includes("test-ascii-generator.ts"),
  "package.json test:ci includes test-ascii-generator.ts"
);
assert(
  pkgJson.scripts["test:ci"].includes("test-v1-0-47-release.ts"),
  "package.json test:ci includes test-v1-0-47-release.ts"
);

const gradle = fs.readFileSync(path.join(root, "android/app/build.gradle"), "utf-8");
assert(/versionName "1\.0\.(4[7-9]|[5-9]\d|\d{3,})"/.test(gradle), 'build.gradle versionName >= "1.0.47"');
assert(/versionCode (1004[7-9]|100[5-9]\d|10[1-9]\d\d|1\d{5,})/.test(gradle), "build.gradle versionCode >= 10047");

const changelog = fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf-8");
assert(changelog.includes("## [1.0.47] — 2026-12-10"), "CHANGELOG.md documents [1.0.47]");

const releaseNotes = fs.readFileSync(path.join(root, "RELEASE_NOTES_v1.0.47.md"), "utf-8");
assert(releaseNotes.includes("v1.0.47") && releaseNotes.includes("10047"), "RELEASE_NOTES_v1.0.47.md valid");

const readme = fs.readFileSync(path.join(root, "README.md"), "utf-8");
assert(readme.includes("v1.0.47"), "README.md highlights v1.0.47");
assert(
  /releases\/download\/v1\.0\.(4[7-9]|[5-9]\d|\d{3,})\/zenodeck\.mobileconfig/.test(readme),
  "README.md links .mobileconfig release asset (>= v1.0.47)"
);

const whatsNew = fs.readFileSync(path.join(root, "src/components/shell/whats-new-modal.tsx"), "utf-8");
assert(whatsNew.includes("ASCII Photo Upload Fix"), "whats-new-modal.tsx highlights v1.0.47 ASCII Photo Upload Fix");
assert(
  whatsNew.includes("Security, Perf &amp; A11y Hardening"),
  "whats-new-modal.tsx preserves v1.0.43 parity"
);
console.log("✅ Version parity, changelog, release notes, README & What's New verified.");

// 2. ASCII Upload Fix & Hook Memoization Verification
console.log("\n[2/3] Checking ASCII upload loop fix & decode fallback invariants...");
const sensoryProviderSrc = fs.readFileSync(path.join(root, "src/components/sensory/SensoryProvider.tsx"), "utf-8");
const sensoryHookSrc = fs.readFileSync(path.join(root, "src/hooks/useSensoryFeedback.ts"), "utf-8");
const offscreenSrc = fs.readFileSync(path.join(root, "src/hooks/useOffscreenShader.ts"), "utf-8");
const asciiSrc = fs.readFileSync(path.join(root, "src/components/tools/ascii-generator.tsx"), "utf-8");
assert(sensoryProviderSrc.includes("useMemo(") && sensoryHookSrc.includes("useMemo("), "Sensory provider and hook memoized");
assert(
  offscreenSrc.includes("sensoryRef") && offscreenSrc.includes("decodeDrawableSource"),
  "useOffscreenShader stabilizes callbacks and includes Image decode fallback"
);
assert(asciiSrc.includes("renderError"), "ascii-generator.tsx includes renderError state");
assert(fs.existsSync(path.join(root, "scripts/test-ascii-generator.ts")), "scripts/test-ascii-generator.ts exists");
console.log("✅ ASCII upload regression protections verified.");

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

console.log("\n🎉 ALL v1.0.47 RELEASE CHECKS PASSED (100% GREEN)!");
process.exit(0);
