# ZenoDeck & ZenoTap v1.0.45 Release Notes

**Release Date:** December 10, 2026  
**Build:** Signed Universal & Split-ABI Release APKs + Apple iOS `.mobileconfig` Configuration Profile (`versionName 1.0.45`, `versionCode 10045`)  
**Engine:** Unified Rec. 709 Offscreen ASCII & 2×4 Braille HD Studio, Floyd-Steinberg Dithering, 24-Bit TrueColor Canvas Renderer, Capacitor 8, Next.js 16 / React 19

---

## 🌟 Executive Overview
ZenoDeck & ZenoTap `v1.0.45` delivers a complete overhaul of **ASCII Generator Studio**—replacing the legacy inline Blob worker with a shared off-thread Rec. 709 + 2×4 Braille dot-matrix engine, adding interactive Monochrome Terminal Themes & 24-bit TrueColor RGB rendering, cross-platform `nativeSave` PNG/TXT and ANSI exports, a structured 12-column workstation layout, and aligned ASCII Art Gallery previews.

---

## 🚀 Key Highlights

### 1. 🎨 High-Fidelity ASCII & 2×4 Braille Dot-Matrix Engine
- **Unified Off-Thread Core (`src/lib/ascii/ascii-engine.ts`, `visual-render.worker.ts`, `useOffscreenShader.ts`)**: Replaced duplicate main-thread canvas resizing and the brittle inline Blob worker with a shared pure Rec. 709 computation core, automatic `OffscreenCanvas`-unavailable `<canvas>` fallback (`renderAsciiOnMainThread`), clean worker error rejection, and transparent alpha masking (`alpha < 128`).
- **5 Engines & Floyd-Steinberg Dithering**: Added **Braille HD** (`U+2800..U+28FF` 2×4 sub-pixel sampling), **Detailed** (70-character shading ramp), **Blocks** (`░▒▓█`), **Matrix** (Katakana), and **Standard**, alongside interactive **Columns**, **Contrast**, **Brightness**, **Dither**, **Invert Ink**, and `@imgly/background-removal` cutout controls.

### 2. 🖥️ TrueColor RGB Canvas, Terminal Themes & Balanced Studio Layout
- **Mono Text vs. 24-Bit TrueColor Toggle (`src/components/tools/ascii-generator.tsx`)**: Switch seamlessly between copy-selectable `<pre>` text across 5 instant Terminal Themes (**Champagne Noir**, **Phosphor Green**, **Amber CRT**, **Cyan Matrix**, **Clean Paper**) and a high-DPI 24-bit TrueColor `<canvas>` renderer with O(1) DOM overhead, `S/M/L` zoom, `COPY TEXT`, `COPY ANSI`, `SAVE .TXT`, and `SAVE .PNG` (`nativeSave` + `setClipboardText`).
- **Organized 12-Column Layout & Fixed Gallery Alignment (`src/lib/ascii/data.ts`)**: Centered the studio inside a `max-w-6xl` 12-column grid with a persistent Output Stage & dropzone, switched Gallery cards to a symmetric `grid-cols-2 md:grid-cols-4` grid, and preserved leading ASCII indentation via `lines(...)`.
- **Verification**: Added `scripts/test-ascii-generator.ts` and `scripts/test-v1-0-45-release.ts` to `test:ci` (`0` TypeScript/ESLint errors across all touched files, verified `build` & `build:mobile`).
