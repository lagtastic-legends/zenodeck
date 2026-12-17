# ZenoDeck & ZenoTap v2.0.0 Release Notes

**Release Date:** December 17, 2026  
**Build:** Signed Universal & Split-ABI Release APKs + Apple iOS `.mobileconfig` Configuration Profile (`versionName 2.0.0`, `versionCode 20000`)  
**Engine:** Full 898-Route / 60-Studio Live Chromium QA Milestone (`845` Local Modes), Sequential FFmpeg Filtergraph Compiler (`Slowed + Reverb` / `Modular FX Rack`), Single-Pass Macro VFS & Codecs, Network-First PWA (`zenodeck-v3.14.0`), Next.js 16 / React 19 / Capacitor 8

---

## 🌟 Executive Overview
ZenoDeck & ZenoTap **`v2.0.0`** marks the full-platform stability milestone following live Chromium verification across all **`898` indexable tool URLs**, all **`60` studios**, and all **`845` offline sub-tool modes**. Every filtergraph wiring issue, container/codec edge case, spreadsheet/archive/imaging bug, and stale PWA cache issue uncovered during interactive testing has been resolved at the root cause, regression-tested in CI, and re-verified end-to-end in live WebAssembly and browser sessions.

---

## 🚀 Key Fixes & Improvements

### 1. 🎧 Audio DSP Filtergraph Compiler, Slowed + Reverb & Modular FX Rack
- **Sequential & Branching Filter Compilation (`compileFFmpegAudioFilterArgs`)**: Wired linear audio chains (`aformat`, `asetrate`, `aresample`) into branching `asplit`/`amix` subgraphs via explicit `[0:a] -> [st_N] -> [outa]` pads, eliminating FFmpeg WASM `Cannot find a matching stream for unlabeled input pad` aborts in **`/tools/slowed-reverb/`** (both Standard & 8D Combined modes) and **`/tools/fx-rack/`** (`Slowed + Reverb (Studio)`, `8D Spatial + Slowed & Reverb`, and `Reset`).
- **Sample-Rate & Channel Safety + Clear Diagnostics**: Normalized `44100 Hz` stereo `fltp` input prior to pitch/tempo scaling, fixed `amix` weight separators (`weights=1 1`), stopped misclassifying filtergraph errors as silent files, rendered inline FX Rack error alerts, and added clean export suffixes (`-fx-rack`, `-vocals-stem`, etc.).

### 2. 🎞️ ZenoMacros Single-Pass Pipeline & Multi-Format Export
- **VFS Mount Parity (`/mnt_0/<name>`)**: Updated `MacroStudioView` to reference `useMediaJob`'s `WORKERSFS` mount point cleanly, eliminating `No such file or directory` errors across **`ZenoTap 1-Tap Reaction GIF`**, **`Social Speed-Clip (1:1 / 1.5x)`**, and **`Cyber 8D Audio Master`**.
- **Container & UI Hardening**: Stripped `-af` audio filters (`-an`) for GIF targets, stripped video filters (`-vn`) with explicit audio codecs (`pcm_s16le` / `libmp3lame`) for WAV/MP3 targets, surfaced `ProcessingStatus` errors reliably, and synchronized ZenoTap sync status strictly to `phase === "done"`.

### 3. 📊 Data, Archives, Lossless WebP (`VP8L`), Text/Security & Mockups
- **Universal `*/*` DropZone & Real `.xlsx` Workbooks**: Rewrote `matchesAccept()` in `drop-zone.tsx` for comma-separated/wildcard accept rules (`archive-file-inspector` Tabs 3–6) and awaited `.toBlob()` on `write-excel-file/universal` (`data-spreadsheet-studio`).
- **Lossless WebP (`VP8L`) WASM & Polish**: Cloned input `Uint8Array` buffers prior to worker Transferable `postMessage()` in `image-compressor` + parsed WebP dims via `parseWebpChunks`, trimmed trailing URL punctuation in `text-writing-workbench`, added 10-digit `[REDACTED_PHONE]` + userinfo URL trap detection in `security-crypto-vault`, and defaulted `Polaroid` framing in `mockup-frame-studio`.

### 4. 🌐 API Status Accuracy & Network-First PWA Service Worker
- **Clean `400`/`422` Media Info Responses**: Classified invalid or unextractable URLs cleanly to HTTP `400` / `422` instead of `500` in `/api/youtube/info` (`/api/media/info`).
- **Network-First Navigation (`public/sw.js` `zenodeck-v3.14.0`)**: Upgraded PWA Service Worker navigation handling to Network-First (with offline fallback) so users always receive fresh build HTML and chunk hashes on update.

---

## 📦 Release Artifacts (`v2.0.0` / `20000`)
- **Signed Android APKs**: `app-universal-release.apk`, `app-arm64-v8a-release.apk`, `app-armeabi-v7a-release.apk`, `app-x86_64-release.apk`, `zenodeck.apk`
- **Apple iPhone / iPad Profile**: `zenodeck.mobileconfig` & `zenodeck-v2.0.0.mobileconfig`
