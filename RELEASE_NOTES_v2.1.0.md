# ZenoDeck & ZenoTap v2.1.0 Release Notes

**Release Date:** December 19, 2026  
**Build:** Signed Universal & Split-ABI Release APKs + Apple iOS `.mobileconfig` Configuration Profile (`versionName 2.1.0`, `versionCode 20100`)  
**Engine:** Offline AI Auto-Caption & Whisper Studio (`61` Studios · `845` Local Modes · `915` Sitemap URLs), Transformers.js v3.8.1 (WASM SIMD `q8`), FFmpeg WASM `libass` Burn-In, Next.js 16 / React 19 / Capacitor 8

---

## 🌟 Executive Overview
ZenoDeck & ZenoTap **`v2.1.0`** introduces the **Offline AI Auto-Caption & Whisper Studio** (`/tools/auto-caption-studio/`): a **100% on-device** speech-to-text transcription workspace, timestamped caption editor, multi-format subtitle exporter (`.SRT`, `.VTT`, `.ASS`, `.TXT`), and single-pass FFmpeg `libass` video burn-in studio. Audio and video never leave the user's device, and neither model weights nor fonts are bundled into the Android APK or `public/`.

---

## 🚀 Key Features & Hardening

### 1. 🎙️ Offline AI Auto-Caption & Whisper Studio (`/tools/auto-caption-studio/`)
- **Three On-Demand Whisper Models (`@huggingface/transformers@3.8.1`, Browser `CacheStorage`)**:
  - **Whisper Tiny EN** (`~40 MB`, fast English transcription)
  - **Whisper Tiny Multilingual** (`~40 MB`, 99 languages, `Auto-detect` + `Translate → English`)
  - **Whisper Base Multilingual** (`~77 MB`, higher accuracy across 99 languages)
- **Two-Tier 16 kHz Mono Audio Extraction**: Uses WebAudio fast-path decoding (`< 150 MB`) with automatic fallback to shared FFmpeg WASM `s16le` extraction for oversized or unsupported containers.
- **Lazy Worker Lifecycle**: Spawns off the main thread on demand, streams partial text updates, supports immediate hard-cancel termination, and exposes a one-click **Clear Cache** action.

### 2. 📝 Live Transcript Editor, Exports & Post-Save Handoffs
- Synchronized `<video>` / `<audio>` preview with clickable timestamps, inline text editing, `±100ms` / global timing shift, Find & Replace All, Split / Merge / Delete cue actions, and `Standard` vs `Reels / Shorts` short-line chunking.
- One-click **`.SRT`**, **`.VTT`**, **`.ASS`**, **`.TXT`** import/export, Copy Text, Vault save, and **Auto-Caption (Whisper)** handoff tiles inside `SaveResultModal` for saved video and audio files.

### 3. 🎞️ Styled Single-Pass `libass` Video Burn-In
- Includes **`Classic Subtitle`**, **`TikTok Bold`**, **`Cyber Neon`**, and **`Minimal Pill`** `.ass` presets, font/outline/position controls, uppercase toggle, and optional `{\k}` karaoke word sweeps.
- Downloads and caches `DejaVuSans-Bold.ttf` in IndexedDB on first burn-in (`on-demand-pack-loader.ts`), auto-transcodes audio to AAC for non-MP4/MOV containers, clears native video scrubber controls (`bottom-14`), and fits all 3 compact mode tabs (`Transcribe`, `Edit`, `Burn`) cleanly at `390px` mobile width.

### 4. 🛠️ Live Whisper QA Fixes & Lean Mobile Bundles
- **Deterministic WASM SIMD `q8` Runtime**: Eliminated WebGPU `q8` merged-decoder logit corruption and infinite repetition loops observed in live Chromium QA; caps `numThreads = 1` whenever `!crossOriginIsolated` for Android WebView compatibility.
  - Verified live in Chromium (`en-US` clips, `WASM · 4 Threads`, `0` console errors / ONNX warnings): `whisper-tiny.en` (`5.9–11.1s`), `whisper-tiny` (`9.35s`), `whisper-base` (`13.64s`).
- **ASS Glyph Safety & Zero Duplicate WASM Bloat**: Replaced fullwidth brace/backslash escapes with ASCII `( ) /` to eliminate `DejaVuSans-Bold` missing-glyph warnings (`0xFF5B`/`0xFF5D`), and added webpack client rule `generator: { emit: false }` for `/ort-wasm.*\.wasm$/` (removing **45.5 MB** of duplicate ONNX Runtime WASM binaries from `out/` and `.next/static/`).

---

## 📦 Release Artifacts (`v2.1.0` / `20100`)
- **Signed Android APKs**: `app-universal-release.apk`, `app-arm64-v8a-release.apk`, `app-armeabi-v7a-release.apk`, `app-x86_64-release.apk`, `zenodeck.apk`
- **Apple iPhone / iPad Profile**: `zenodeck.mobileconfig` & `zenodeck-v2.1.0.mobileconfig`
