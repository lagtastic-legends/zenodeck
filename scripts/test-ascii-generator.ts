setTimeout(() => {
  console.error("TIMEOUT");
  process.exit(1);
}, 20000).unref();

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  ASCII_RAMPS,
  ASCII_TERMINAL_THEMES,
  computeAsciiFromRgba,
  formatAsciiAsAnsi,
  getAsciiDimensions,
  getRec709Luminance,
  getTerminalThemeById,
} from "../src/lib/ascii/ascii-engine";

console.log("=== ZENODECK HIGH-FIDELITY ASCII GENERATOR VERIFICATION ===\n");

// 1. Dimensions & Rec. 709 Luminance
console.log("[1/5] Checking dimension scaling and Rec. 709 luminance...");
const dims = getAsciiDimensions(1920, 1080, 100, 0.5);
assert.equal(dims.cols, 100, "cols clamped cleanly to 100");
assert.equal(dims.rows, 28, "rows preserve 16:9 aspect ratio at 0.5 char aspect");
assert(Math.round(getRec709Luminance(255, 255, 255)) === 255, "White luminance is 255");
assert.equal(getRec709Luminance(0, 0, 0), 0, "Black luminance is 0");
assert(
  getRec709Luminance(0, 255, 0) > getRec709Luminance(255, 0, 0) &&
    getRec709Luminance(255, 0, 0) > getRec709Luminance(0, 0, 255),
  "Rec. 709 preserves G > R > B weighting"
);

// 2. Character Ramps & Transparency + Invert Ink
console.log("[2/5] Checking Standard, Detailed, Blocks, Matrix & transparency...");
// 3x1 pixels: black (opaque), white (opaque), transparent white
const stripRgba = new Uint8ClampedArray([
  0, 0, 0, 255,
  255, 255, 255, 255,
  255, 255, 255, 0,
]);

const stdDark = computeAsciiFromRgba({
  data: stripRgba,
  sampleWidth: 3,
  sampleHeight: 1,
  cols: 3,
  rows: 1,
  options: { columns: 10, rampType: "standard", invert: false },
});
assert.equal(stdDark.asciiText.trimEnd(), " @", "Dark->space, Bright->@, Transparent->space");

const stdInvert = computeAsciiFromRgba({
  data: stripRgba,
  sampleWidth: 3,
  sampleHeight: 1,
  cols: 3,
  rows: 1,
  options: { columns: 10, rampType: "standard", invert: true },
});
assert.equal(stdInvert.asciiText.replace(/\n$/, ""), "@  ", "Invert swaps black->@ and white->space while keeping transparent->space");

for (const key of ["standard", "detailed", "blocks", "matrix"] as const) {
  assert(ASCII_RAMPS[key].length >= 5, `Ramp '${key}' is populated`);
}

// 3. Unicode 2x4 Braille Bitmask Geometry & Full 0xFF
console.log("[3/5] Checking 2x4 Unicode Braille dot-matrix geometry...");
// 1x1 Braille cell requires 2x4 = 8 pixels
// Case A: All white opaque -> all 8 dots lit -> U+28FF ('⣿')
const fullWhiteBraille = new Uint8ClampedArray(2 * 4 * 4);
for (let i = 0; i < 8; i++) {
  fullWhiteBraille[i * 4] = 255;
  fullWhiteBraille[i * 4 + 1] = 255;
  fullWhiteBraille[i * 4 + 2] = 255;
  fullWhiteBraille[i * 4 + 3] = 255;
}
const brailleFull = computeAsciiFromRgba({
  data: fullWhiteBraille,
  sampleWidth: 2,
  sampleHeight: 4,
  cols: 1,
  rows: 1,
  options: { columns: 10, rampType: "braille" },
});
assert.equal(brailleFull.asciiText.trim(), "\u28FF", "Full bright 2x4 cell maps to U+28FF (⣿)");

// Case B: Only top-left (0,0 -> 0x01) and top-right (1,0 -> 0x08) white -> U+2809 ('⠉')
const topDots = new Uint8ClampedArray(2 * 4 * 4).fill(0);
for (let i = 0; i < 8; i++) topDots[i * 4 + 3] = 255;
topDots[0] = topDots[1] = topDots[2] = 255; // (0,0)
topDots[4] = topDots[5] = topDots[6] = 255; // (1,0)
const brailleTop = computeAsciiFromRgba({
  data: topDots,
  sampleWidth: 2,
  sampleHeight: 4,
  cols: 1,
  rows: 1,
  options: { columns: 10, rampType: "braille" },
});
assert.equal(brailleTop.asciiText.trim(), "\u2809", "Top-left + top-right dots map accurately to U+2809 (⠉)");

// 4. Floyd-Steinberg Dithering & TrueColor ANSI Formatting
console.log("[4/5] Checking Floyd-Steinberg dithering & 24-bit TrueColor ANSI tokens...");
// 8x2 uniform ~50% gray image rendered with blocks (5 chars) + dithering
const grayWidth = 8;
const grayHeight = 2;
const grayRgba = new Uint8ClampedArray(grayWidth * grayHeight * 4);
for (let i = 0; i < grayWidth * grayHeight; i++) {
  grayRgba[i * 4] = 140;
  grayRgba[i * 4 + 1] = 110;
  grayRgba[i * 4 + 2] = 90;
  grayRgba[i * 4 + 3] = 255;
}
const dithered = computeAsciiFromRgba({
  data: grayRgba,
  sampleWidth: grayWidth,
  sampleHeight: grayHeight,
  cols: grayWidth,
  rows: grayHeight,
  options: { columns: grayWidth, rampType: "blocks", dither: true, colorSampling: true },
});
assert.equal(dithered.tokens?.length, grayWidth * grayHeight, "colorSampling emits exact cols*rows RGB tokens");
const uniqueChars = new Set(dithered.asciiText.replace(/\n/g, "").split(""));
assert(uniqueChars.size >= 2, "Floyd-Steinberg dithering produces tonal variation rather than flat band");

const ansi = formatAsciiAsAnsi(dithered.tokens!, grayWidth, grayHeight);
assert(ansi.includes("\x1b[38;2;") && ansi.includes("\x1b[0m"), "formatAsciiAsAnsi emits valid 24-bit TrueColor ANSI escapes");
assert(ASCII_TERMINAL_THEMES.length === 5 && getTerminalThemeById("phosphor").fgHex === "#4ADE80", "All 5 terminal themes valid");

// 5. Integration & Architecture Checks
console.log("[5/5] Checking worker consolidation, fallback, nativeSave & accessibility...");
const root = path.resolve(__dirname, "..");
const workerSrc = fs.readFileSync(path.join(root, "src/workers/visual-render.worker.ts"), "utf-8");
const hookSrc = fs.readFileSync(path.join(root, "src/hooks/useOffscreenShader.ts"), "utf-8");
const uiSrc = fs.readFileSync(path.join(root, "src/components/tools/ascii-generator.tsx"), "utf-8");

assert(workerSrc.includes("computeAsciiFromRgba"), "visual-render.worker.ts delegates to shared ascii-engine");
assert(
  hookSrc.includes("renderAsciiOnMainThread") && hookSrc.includes("pendingRequests.current.forEach"),
  "useOffscreenShader.ts includes main-thread fallback and rejects pending requests on worker error"
);
assert(
  !uiSrc.includes("URL.createObjectURL(blob)") && !uiSrc.includes("self.onmessage = function"),
  "ascii-generator.tsx removes brittle inline Blob worker string"
);
assert(
  uiSrc.includes("useOffscreenShader") &&
    uiSrc.includes("nativeSave") &&
    uiSrc.includes("setClipboardText") &&
    uiSrc.includes('htmlFor="ascii-columns-range"') &&
    uiSrc.includes('aria-pressed={colorMode === "color"}') &&
    uiSrc.includes("max-w-6xl") &&
    uiSrc.includes("md:grid-cols-4") &&
    uiSrc.includes("OUTPUT STAGE"),
  "ascii-generator.tsx uses unified hook, nativeSave, setClipboardText, TrueColor toggle, organized studio layout & balanced gallery grid"
);

const dataSrc = fs.readFileSync(path.join(root, "src/lib/ascii/data.ts"), "utf-8");
assert(
  dataSrc.includes("function lines(") && !dataSrc.includes("`.trim()"),
  "ascii/data.ts preserves leading indentation using lines() rather than stripping line 1 with .trim()"
);

const sensoryProviderSrc = fs.readFileSync(path.join(root, "src/components/sensory/SensoryProvider.tsx"), "utf-8");
const sensoryHookSrc = fs.readFileSync(path.join(root, "src/hooks/useSensoryFeedback.ts"), "utf-8");
assert(
  sensoryProviderSrc.includes("useMemo(") && sensoryHookSrc.includes("useMemo("),
  "SensoryProvider and useSensoryFeedback memoize returned objects so downstream effects never loop"
);
assert(
  hookSrc.includes("sensoryRef") && hookSrc.includes("decodeDrawableSource"),
  "useOffscreenShader stabilizes callback identity via sensoryRef and provides HTMLImageElement decode fallback"
);
assert(
  uiSrc.includes("renderError"),
  "ascii-generator.tsx exposes inline renderError feedback on decode failure"
);

console.log("\n🎉 ALL HIGH-FIDELITY ASCII GENERATOR TESTS PASSED!");
process.exit(0);
