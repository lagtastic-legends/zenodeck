# ZenoDeck & ZenoTap v1.0.41 Release Notes

**Release Date:** November 30, 2026  
**Build:** Signed Universal & Split-ABI Release APKs (`versionName 1.0.41`, `versionCode 10041`)  
**Engine:** On-Device Lossless Image Compressor (`PSNR ∞` / `0` Metadata Loss), Universal Media Downloader, Studio Audio DSP Engine, Zero-Latency Android IME (`com.omnitool.app`), Capacitor 8, Next.js 16 / React 19

---

## 🌟 Executive Overview
ZenoDeck v1.0.41 introduces the **100% On-Device Lossless Image Compressor** (`image-compressor`), shrinking PNG, JPEG, WebP, and screenshot assets directly in a dedicated Web Worker with **zero pixel degradation** (`Max Pixel Δ = 0`) and **zero metadata loss** (`EXIF`, `ICC`, `XMP`, `IPTC`, `DPI`, and PNG text chunks retained intact). This release also rolls out native Android API 24–28 compatibility fixes, security hardening, and zero-error Android Lint compliance across all 8 build variants.

---

## 🚀 Key Features & Upgrades

### 1. 🖼️ 100% On-Device Lossless Image Compressor (`src/components/tools/image-compressor.tsx`)
- **Zero-Quality-Loss Binary PNG Codec (`src/lib/imaging/lossless-png.ts`, `lossless-deflate.ts`)**: Decodes and re-filters raw `IDAT` scanlines directly in native `1/2/4/8/16`-bit depth without `<canvas>` premultiplied-alpha distortion, applies strictly reversible color-type reductions (opaque alpha removal, grayscale collapsing, exact `<=256` `PLTE+tRNS` `1/2/4/8`-bit indexing), and races multi-strategy filters (`Adaptive Min-SAD`, `Paeth`, `Sub`, `None`) with a 32 KB LZ77 + Package-Merge Dynamic Huffman Deflate-9 encoder verified bit-exact.
- **Zero-DCT-Loss Baseline JPEG Optimizer (`src/lib/imaging/lossless-jpeg.ts`)**: Rebuilds frequency-optimal canonical `DHT` Huffman tables on Sequential Baseline (`SOF0`) scans without altering `DQT` quantization matrices or quantized DCT coefficients, guarded by token-by-token round-trip parity verification (`Token Diff = 0`).
- **Zero Data Loss Metadata Lock & Cross-Format Support**: Preserves `iCCP`, `eXIf`, `pHYs`, `sRGB`, `gAMA`, `cHRM`, `tIME`, `tEXt/iTXt` (`tEXt → zTXt` compaction), JPEG `APP0`/`APP1`/`APP2`/`APP13`/`COM`, and WebP `RIFF` `ICCP`/`EXIF`/`XMP ` chunks by default, plus an explicit opt-in Privacy Strip preset, Never-Larger Guard, Split Before/After + `200%` Pixel Loupe, Metadata Audit table, and batch `.ZIP` export (`src/lib/imaging/zip-store.ts`).

### 2. 📱 Native Android Compatibility & Hardening (`android/app/src/main/`)
- **Android 7–9 (`API 24–28`) Pointer Raw Coord Fallback (`ZenoDeckKeyboardService.kt`)**: Added zero-allocation `getPointerRawX`/`getPointerRawY` view-offset fallbacks eliminating `NoSuchMethodError` crashes on pre-API 29 phones.
- **WebView API 26 Guard, Safe Recording Fallback & `0` Lint Errors**: Guarded `RenderProcessGoneDetail` under `Build.VERSION_CODES.O`, hardened share-intent dispatch with `JSONObject.quote(url)` in `MainActivity.java`, guarded `AudioRecord` creation against `SecurityException` in `OmniScreenRecorder.java`, and upgraded IME buttons to `AppCompatImageButton` (`app:tint`).

---

## 🧪 Verification & Release Packaging
- **Lossless Image Suite (`scripts/test-image-compressor-lossless.ts`)**: Passed 35/35 binary round-trip, metadata parity, Never-Larger, ZIP, and wiring checks.
- **Full Codebase & CI Suite**: `npx tsc --noEmit` (0 errors), `npm test` + `npm run test:ci` (all 56 verification scripts), `scripts/test-full-codebase-integrity.ts` (362/362), `scripts/test-zenodeck-full-system.ts` (340/340), and `npm run build` all green.
- **Android Native & 8-Variant APK Audit**: `gradle testDebugUnitTest lintDebug assembleRelease assembleDebug` (`0` Lint errors remaining; `ZenoDeckNativeUnitTest` 5/5 passed) and `scripts/test-all-apk-variants.ts` (276/276 across Universal, `arm64-v8a`, `armeabi-v7a`, and `x86_64` Debug + Release APKs).
