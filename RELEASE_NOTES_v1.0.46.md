# ZenoDeck & ZenoTap v1.0.46 Release Notes

**Release Date:** December 10, 2026  
**Build:** Signed Universal & Split-ABI Release APKs + Apple iOS `.mobileconfig` Configuration Profile (`versionName 1.0.46`, `versionCode 10046`)  
**Engine:** Shared Manual Redirect SSRF Guard, Transactional CSPRNG ZenoTap Pairing, Clean Hook Lifecycles & Hygiene Sweep, Capacitor 8, Next.js 16 / React 19

---

## 🌟 Executive Overview
ZenoDeck & ZenoTap `v1.0.46` is a comprehensive **Codebase Hardening & Hygiene** release—eliminating HTTP redirect SSRF bypass paths in media streaming endpoints, wrapping ZenoTap device pairing in atomic SQLite transactions with CSPRNG IDs, enforcing strict pre-consumption upload bounds and confined cleanup paths, removing synthetic MP4 mock-chunk and legacy mock-user fallbacks, and resolving all hook-dependency, useless-escape, and `prefer-const` lint warnings across the codebase.

---

## 🚀 Key Highlights

### 1. 🛡️ SSRF Redirect Blocking, Transactional Pairing & Bounded Uploads
- **Shared Safe Stream Fetch (`src/lib/media/stream-security.ts`, `/api/media/download`, `/api/youtube/stream`)**: Extracted `fetchSafeMediaStream()` with manual up-to-4-hop `3xx` redirect handling, per-hop `isAllowedStreamHost()` checks before following any `Location` target, redirect body stream cancellation, external `AbortSignal` forwarding, and guaranteed `finally` timer cleanup.
- **ZenoTap SQLite & Gateway Hardening (`src/lib/zenotap/db.ts`, `/api/zenotap/v1/deck/*`)**: Wrapped `createPairCode()` inside SQLite `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK` transactions using `crypto.randomUUID()` and `crypto.randomBytes(16)`; enforced `MAX_HARD_UPLOAD_BYTES` (`50 MB`) prior to consuming upload tickets plus `buffer.length <= ticketPayload.maxSizeBytes` verification post-buffer; and confined file deletion inside `uploadRoot + path.sep` via `path.basename`.

### 2. 🧹 Hook Lifecycle Fixes, Fail-Fast Demuxing & Lint Hygiene
- **Zero Hook Dependency Warnings**: Resolved all `14` `react-hooks/exhaustive-deps` stale closures and unmount cleanup issues (including `use-media-job.ts` unmount cleanup refs, `StemMixerConsole.tsx` WebAudio stability, `AskOmni.tsx`, `UnifiedAudioStudio.tsx`, and `youtube-downloader.tsx`).
- **Cleaner Runtime & Source (`demuxer.ts`, `auth-context.tsx`, top 15 UI components)**: Removed synthetic Annex-B fallback chunk generation from `WasmMP4Demuxer.extractChunks()`, removed dead `STORAGE_MOCK_USER` session logic, eliminated all `3` `no-useless-escape` regex warnings and all `13` `prefer-const` warnings, and pruned dead imports/variables across flagship studios (`280` -> `105` total ESLint warnings, `0` errors).
- **Verification**: Added `scripts/test-codebase-hardening-v2.ts` and `scripts/test-v1-0-46-release.ts` to `test:ci` (`0` TypeScript errors, `0` ESLint errors, full `test:ci`, `build`, and `build:mobile` passing).
