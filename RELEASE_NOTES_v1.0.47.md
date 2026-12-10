# ZenoDeck & ZenoTap v1.0.47 Release Notes

**Release Date:** December 10, 2026  
**Build:** Signed Universal & Split-ABI Release APKs + Apple iOS `.mobileconfig` Configuration Profile (`versionName 1.0.47`, `versionCode 10047`)  
**Engine:** ASCII Photo Upload Fix, Memoized Sensory Hooks, `<img>` + `<canvas>` Decode Fallback, Capacitor 8, Next.js 16 / React 19

---

## 🌟 Executive Overview
ZenoDeck & ZenoTap `v1.0.47` resolves a critical **ASCII Generator photo upload issue**—eliminating an infinite render-cancellation loop triggered during upload progress updates, adding a resilient image decode fallback for non-standard/mobile formats, and surfacing clear inline rendering progress & decode error states inside the Output Stage.

---

## 🚀 Key Highlights

### 1. 🐛 ASCII Photo Upload Infinite Loop Fix
- **Callback & Hook Identity Stabilization (`SensoryProvider.tsx`, `useSensoryFeedback.ts`, `useOffscreenShader.ts`)**: Memoized the sensory feedback context and hook return objects via `useMemo` and stored sensory/capability state inside refs (`sensoryRef`, `isSupportedRef`) so `renderAscii` maintains a stable reference across renders instead of cancelling and discarding in-flight photo uploads on every progress tick.

### 2. 🖼️ Cross-Browser Image Decode Fallback & Studio UX
- **Resilient Image Decode (`useOffscreenShader.ts`)**: Added `decodeDrawableSource` with an `HTMLImageElement` + `URL.createObjectURL` + bounded (`<= 2048px`) `<canvas>` fallback when `createImageBitmap()` fails, handled `worker.onmessageerror`, and ensured `isProcessing` always resets in `finally` / retry error blocks.
- **Upload & Output Stage Polish (`ascii-generator.tsx`)**: Accepted image extensions alongside empty/`application/octet-stream` MIME types, fixed `onDragLeave` child hover flicker, and added inline progress and decode error states inside Output Stage.
- **Verification**: Verified live browser upload (`100 × 50` Detailed & `2×4` Braille HD + TrueColor RGB canvas) alongside updated `scripts/test-ascii-generator.ts` and `scripts/test-v1-0-47-release.ts` in `test:ci`.
