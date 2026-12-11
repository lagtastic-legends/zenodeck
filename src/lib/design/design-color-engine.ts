/**
 * Wave 3 Color Science, Contrast, Color-Blindness & SVG Vector Engine
 * ==================================================================
 * Pure TypeScript + culori + lazy svgo/browser.
 */

import {
  parse,
  formatHex,
  formatRgb,
  formatHsl,
  converter,
  wcagContrast,
  wcagLuminance,
  displayable,
} from "culori";

const toOklch = converter("oklch");
const toP3 = converter("p3");
const toRgb = converter("rgb");

export interface ColorAnalysis {
  hex: string;
  rgbCss: string;
  hslCss: string;
  oklchCss: string;
  inSrgbGamut: boolean;
  inP3Gamut: boolean;
  luminance: number;
  contrastVsWhite: number;
  contrastVsBlack: number;
}

export function analyzeColorString(input: string): ColorAnalysis {
  const c = parse(input.trim());
  if (!c) throw new Error(`Unrecognized color string: ${input}`);
  const oklch = toOklch(c);
  const p3 = toP3(c);
  const rgb = toRgb(c);
  const l = oklch?.l !== undefined ? (oklch.l * 100).toFixed(1) : "0";
  const ch = oklch?.c !== undefined ? oklch.c.toFixed(3) : "0";
  const h = oklch?.h !== undefined ? oklch.h.toFixed(1) : "0";
  return {
    hex: formatHex(c),
    rgbCss: formatRgb(rgb),
    hslCss: formatHsl(c),
    oklchCss: `oklch(${l}% ${ch} ${h})`,
    inSrgbGamut: displayable(rgb),
    inP3Gamut: displayable(p3),
    luminance: Math.round(wcagLuminance(c) * 1000) / 1000,
    contrastVsWhite: Math.round(wcagContrast(c, "#ffffff") * 100) / 100,
    contrastVsBlack: Math.round(wcagContrast(c, "#000000") * 100) / 100,
  };
}

export function checkPairWcagContrast(fgHex: string, bgHex: string) {
  const fg = parse(fgHex);
  const bg = parse(bgHex);
  if (!fg || !bg) throw new Error("Invalid foreground or background color.");
  const ratio = Math.round(wcagContrast(fg, bg) * 100) / 100;
  return {
    ratio,
    aaNormal: ratio >= 4.5,
    aaLarge: ratio >= 3.0,
    aaaNormal: ratio >= 7.0,
    aaaLarge: ratio >= 4.5,
  };
}

export function kelvinToHex(kelvin: number): string {
  const temp = Math.min(40000, Math.max(1000, kelvin)) / 100;
  let r: number, g: number, b: number;
  if (temp <= 66) {
    r = 255;
    g = Math.min(255, Math.max(0, 99.4708 * Math.log(temp) - 161.1196));
    b = temp <= 19 ? 0 : Math.min(255, Math.max(0, 138.5177 * Math.log(temp - 10) - 305.0448));
  } else {
    r = Math.min(255, Math.max(0, 329.6987 * Math.pow(temp - 60, -0.1332)));
    g = Math.min(255, Math.max(0, 288.1222 * Math.pow(temp - 60, -0.0755)));
    b = 255;
  }
  const hx = (n: number) => Math.round(n).toString(16).padStart(2, "0");
  return `#${hx(r)}${hx(g)}${hx(b)}`;
}

export function buildHarmonicPalette(baseHex: string): {
  base: string;
  complementary: string[];
  analogous: string[];
  darkScale: string[];
} {
  const base = toOklch(parse(baseHex) ?? "#8b5cf6") ?? { mode: "oklch" as const, l: 0.6, c: 0.15, h: 280 };
  const baseL = base.l ?? 0.6;
  const baseC = base.c ?? 0.15;
  const baseH = base.h ?? 280;
  const baseFormatted = formatHex(base) ?? "#8b5cf6";
  const shiftHue = (deg: number, lMod = 0, cMult = 1) =>
    formatHex({
      mode: "oklch",
      l: Math.min(0.95, Math.max(0.12, baseL + lMod)),
      c: Math.max(0, baseC * cMult),
      h: (((baseH + deg) % 360) + 360) % 360,
    }) ?? baseFormatted;
  return {
    base: baseFormatted,
    complementary: [baseFormatted, shiftHue(180)],
    analogous: [shiftHue(-30), baseFormatted, shiftHue(30)],
    darkScale: [0.9, 0.75, 0.6, 0.42, 0.26, 0.14].map(
      (l) =>
        formatHex({
          mode: "oklch",
          l,
          c: baseC * (l < 0.3 ? 0.6 : 1),
          h: baseH,
        }) ?? baseFormatted,
    ),
  };
}

export function mixTwoColors(hexA: string, hexB: string, ratio = 0.5): string {
  const a = toRgb(parse(hexA) ?? "#8b5cf6") ?? { mode: "rgb" as const, r: 0.5, g: 0.36, b: 0.96 };
  const b = toRgb(parse(hexB) ?? "#22d3ee") ?? { mode: "rgb" as const, r: 0.13, g: 0.83, b: 0.93 };
  const t = Math.min(1, Math.max(0, ratio));
  return (
    formatHex({
      mode: "rgb",
      r: (a.r ?? 0) * (1 - t) + (b.r ?? 0) * t,
      g: (a.g ?? 0) * (1 - t) + (b.g ?? 0) * t,
      b: (a.b ?? 0) * (1 - t) + (b.b ?? 0) * t,
    }) ?? "#8b5cf6"
  );
}

export async function optimizeSvgString(rawSvg: string): Promise<{
  optimized: string;
  origBytes: number;
  newBytes: number;
  savedPct: number;
}> {
  const svgo = await import("svgo/browser");
  const res = svgo.optimize(rawSvg, { multipass: true });
  const origBytes = new TextEncoder().encode(rawSvg).byteLength;
  const newBytes = new TextEncoder().encode(res.data).byteLength;
  const savedPct = origBytes > 0 ? Math.round(((origBytes - newBytes) / origBytes) * 100) : 0;
  return { optimized: res.data, origBytes, newBytes, savedPct };
}

export function svgToReactComponentCode(rawSvg: string, componentName = "ZenoIcon"): string {
  const cleaned = rawSvg
    .replace(/<\?xml[\s\S]*?\?>/gi, "")
    .replace(/\bclass=/g, "className=")
    .replace(/\bfill-rule=/g, "fillRule=")
    .replace(/\bclip-rule=/g, "clipRule=")
    .replace(/\bstroke-width=/g, "strokeWidth=")
    .replace(/\bstroke-linecap=/g, "strokeLinecap=")
    .replace(/\bstroke-linejoin=/g, "strokeLinejoin=")
    .trim();
  const withProps = cleaned.replace(/^<svg([^>]*)>/, "<svg$1 {...props}>");
  return `import type { SVGProps } from "react";\n\nexport function ${componentName}(props: SVGProps<SVGSVGElement>) {\n  return (\n    ${withProps}\n  );\n}`;
}

export function generateSvgWavePath(width = 1200, height = 320, amplitude = 55, seed = 1): string {
  const midY = Math.round(height * 0.55);
  const cp1x = Math.round(width * (0.25 + (seed % 3) * 0.05));
  const cp2x = Math.round(width * 0.72);
  const y1 = midY - amplitude;
  const y2 = midY + amplitude;
  const d = `M 0 ${midY} C ${cp1x} ${y1}, ${cp2x} ${y2}, ${width} ${midY} L ${width} ${height} L 0 ${height} Z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" fill="#8b5cf6"><path d="${d}"/></svg>`;
}
