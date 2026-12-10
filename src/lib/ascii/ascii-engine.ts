/**
 * ZenoDeck — Shared Pure ASCII Conversion, Braille Dithering & Poster Renderer
 *
 * Used identically by the off-thread OffscreenCanvas worker, main-thread
 * fallback path (for environments without OffscreenCanvas), HD PNG poster
 * generation, and automated tests.
 */

export type AsciiRampType = "standard" | "detailed" | "blocks" | "matrix" | "braille";

export interface AsciiOptions {
  columns: number;
  rampType?: AsciiRampType;
  invert?: boolean;
  colorSampling?: boolean;
  contrast?: number; // 0.5 to 2.0
  brightness?: number; // -0.5 to +0.5
  dither?: boolean;
  charAspect?: number; // 0.35 to 0.75 (default 0.5)
}

export interface AsciiToken {
  char: string;
  r: number;
  g: number;
  b: number;
  a?: number;
}

export interface AsciiTerminalTheme {
  id: "champagne" | "phosphor" | "amber" | "cyan" | "paper";
  name: string;
  bgHex: string;
  fgHex: string;
  isLight?: boolean;
}

export const ASCII_RAMPS: Record<Exclude<AsciiRampType, "braille">, string> = {
  standard: " .:-=+*#%@",
  detailed: " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
  blocks: " ░▒▓█",
  matrix: " ｦｱｳｴｵｶｷｹｺｻｼｽｾｿﾀﾂﾃﾅﾆﾇﾈﾊﾋﾎﾏﾐﾑﾒﾓﾔﾕﾗﾘﾜ",
};

export const ASCII_TERMINAL_THEMES: AsciiTerminalTheme[] = [
  { id: "champagne", name: "Champagne Noir", bgHex: "#090D0C", fgHex: "#F7E7CE" },
  { id: "phosphor", name: "Phosphor Green", bgHex: "#041008", fgHex: "#4ADE80" },
  { id: "amber", name: "Amber CRT", bgHex: "#110B04", fgHex: "#FBBF24" },
  { id: "cyan", name: "Cyan Matrix", bgHex: "#050D12", fgHex: "#38BDF8" },
  { id: "paper", name: "Clean Paper", bgHex: "#FAFAFA", fgHex: "#18181B", isLight: true },
];

export function getTerminalThemeById(id?: string): AsciiTerminalTheme {
  return ASCII_TERMINAL_THEMES.find((t) => t.id === id) ?? ASCII_TERMINAL_THEMES[0];
}

export function getAsciiDimensions(
  sourceWidth: number,
  sourceHeight: number,
  columns: number,
  charAspect = 0.5
): { cols: number; rows: number } {
  const cols = Math.max(10, Math.min(320, Math.round(columns || 80)));
  const safeCharAspect = Math.max(0.35, Math.min(0.75, charAspect || 0.5));
  const aspect = sourceWidth > 0 ? sourceHeight / sourceWidth : 1;
  const rows = Math.max(5, Math.round(cols * aspect * safeCharAspect));
  return { cols, rows };
}

/**
 * Calculates perceived luminance according to Rec. 709 standards.
 */
export function getRec709Luminance(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function clampChannel(val: number): number {
  return Math.min(255, Math.max(0, val));
}

function adjustPixelChannel(channel: number, contrast: number, brightnessOffset: number): number {
  return clampChannel((channel - 128) * contrast + 128 + brightnessOffset);
}

/**
 * Distributes Floyd-Steinberg quantization error over adjacent samples.
 */
function diffuseError(
  lumBuf: Float32Array,
  opaqueMask: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number,
  err: number
) {
  if (x + 1 < width) {
    const right = y * width + (x + 1);
    if (opaqueMask[right]) lumBuf[right] = Math.min(1, Math.max(0, lumBuf[right] + err * (7 / 16)));
  }
  if (y + 1 < height) {
    if (x - 1 >= 0) {
      const bl = (y + 1) * width + (x - 1);
      if (opaqueMask[bl]) lumBuf[bl] = Math.min(1, Math.max(0, lumBuf[bl] + err * (3 / 16)));
    }
    const bottom = (y + 1) * width + x;
    if (opaqueMask[bottom]) lumBuf[bottom] = Math.min(1, Math.max(0, lumBuf[bottom] + err * (5 / 16)));
    if (x + 1 < width) {
      const br = (y + 1) * width + (x + 1);
      if (opaqueMask[br]) lumBuf[br] = Math.min(1, Math.max(0, lumBuf[br] + err * (1 / 16)));
    }
  }
}

export interface AsciiComputeInput {
  data: Uint8ClampedArray;
  sampleWidth: number;
  sampleHeight: number;
  cols: number;
  rows: number;
  options: AsciiOptions;
  onProgress?: (pct: number) => void;
}

export interface AsciiComputeOutput {
  asciiText: string;
  tokens?: AsciiToken[];
  width: number;
  height: number;
}

// Unicode Braille 2x4 sub-pixel bitmask table indexed by [dy][dx]
const BRAILLE_DOT_BITS: ReadonlyArray<readonly [number, number]> = [
  [0x01, 0x08],
  [0x02, 0x10],
  [0x04, 0x20],
  [0x40, 0x80],
];

/**
 * Pure ASCII / Braille matrix computation from an RGBA pixel buffer.
 */
export function computeAsciiFromRgba({
  data,
  sampleWidth,
  sampleHeight,
  cols,
  rows,
  options,
  onProgress,
}: AsciiComputeInput): AsciiComputeOutput {
  const rampType: AsciiRampType = options.rampType || "standard";
  const contrast = Math.max(0.5, Math.min(2.0, options.contrast ?? 1.0));
  const brightness = Math.max(-0.5, Math.min(0.5, options.brightness ?? 0));
  const brightnessOffset = brightness * 255;
  const invert = Boolean(options.invert);
  const dither = Boolean(options.dither);
  const colorSampling = Boolean(options.colorSampling);

  const expectedPixels = sampleWidth * sampleHeight;
  const lumBuf = new Float32Array(expectedPixels);
  const opaqueMask = new Uint8Array(expectedPixels);
  const adjR = colorSampling ? new Uint8Array(expectedPixels) : null;
  const adjG = colorSampling ? new Uint8Array(expectedPixels) : null;
  const adjB = colorSampling ? new Uint8Array(expectedPixels) : null;

  for (let i = 0; i < expectedPixels; i++) {
    const idx = i * 4;
    const alpha = data[idx + 3] ?? 255;
    if (alpha < 128) {
      opaqueMask[i] = 0;
      lumBuf[i] = 0;
      continue;
    }

    opaqueMask[i] = 1;
    const r = adjustPixelChannel(data[idx] ?? 0, contrast, brightnessOffset);
    const g = adjustPixelChannel(data[idx + 1] ?? 0, contrast, brightnessOffset);
    const b = adjustPixelChannel(data[idx + 2] ?? 0, contrast, brightnessOffset);

    let lum = getRec709Luminance(r, g, b) / 255;
    if (invert) {
      lum = 1.0 - lum;
    }
    lumBuf[i] = Math.min(1, Math.max(0, lum));

    if (adjR && adjG && adjB) {
      adjR[i] = Math.round(r);
      adjG[i] = Math.round(g);
      adjB[i] = Math.round(b);
    }
  }

  let asciiOut = "";
  const tokens: AsciiToken[] = [];
  const totalCells = cols * rows;
  const progressStep = Math.max(1, Math.floor(totalCells / 10));

  if (rampType === "braille") {
    // Expect sampleWidth === cols * 2 and sampleHeight === rows * 4
    if (dither) {
      for (let sy = 0; sy < sampleHeight; sy++) {
        for (let sx = 0; sx < sampleWidth; sx++) {
          const sIdx = sy * sampleWidth + sx;
          if (!opaqueMask[sIdx]) continue;
          const oldVal = lumBuf[sIdx];
          const quantized = oldVal >= 0.5 ? 1 : 0;
          lumBuf[sIdx] = quantized;
          diffuseError(lumBuf, opaqueMask, sampleWidth, sampleHeight, sx, sy, oldVal - quantized);
        }
      }
    }

    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        let mask = 0;
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let opaqueCount = 0;

        for (let dy = 0; dy < 4; dy++) {
          const sy = Math.min(sampleHeight - 1, cy * 4 + dy);
          for (let dx = 0; dx < 2; dx++) {
            const sx = Math.min(sampleWidth - 1, cx * 2 + dx);
            const sIdx = sy * sampleWidth + sx;
            if (!opaqueMask[sIdx]) continue;
            opaqueCount++;
            const active = dither ? lumBuf[sIdx] >= 0.5 : lumBuf[sIdx] >= 0.48;
            if (active) {
              mask |= BRAILLE_DOT_BITS[dy][dx];
            }
            if (adjR && adjG && adjB) {
              rSum += adjR[sIdx];
              gSum += adjG[sIdx];
              bSum += adjB[sIdx];
            }
          }
        }

        const char = opaqueCount === 0 ? "\u2800" : String.fromCharCode(0x2800 | mask);
        asciiOut += char;

        if (colorSampling) {
          if (opaqueCount === 0) {
            tokens.push({ char, r: 0, g: 0, b: 0, a: 0 });
          } else {
            tokens.push({
              char,
              r: Math.round(rSum / opaqueCount),
              g: Math.round(gSum / opaqueCount),
              b: Math.round(bSum / opaqueCount),
              a: 255,
            });
          }
        }

        if (onProgress) {
          const processed = cy * cols + cx;
          if (processed % progressStep === 0) {
            onProgress(Math.round((processed / totalCells) * 100));
          }
        }
      }
      asciiOut += "\n";
    }
  } else {
    const rampStr = ASCII_RAMPS[rampType] ?? ASCII_RAMPS.standard;
    const rampLen = rampStr.length;

    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const idx = y * sampleWidth + x;
        if (!opaqueMask[idx]) {
          asciiOut += " ";
          if (colorSampling) {
            tokens.push({ char: " ", r: 0, g: 0, b: 0, a: 0 });
          }
        } else {
          const lum = lumBuf[idx];
          let charIdx: number;

          if (dither) {
            const scaled = lum * (rampLen - 1);
            charIdx = Math.min(rampLen - 1, Math.max(0, Math.round(scaled)));
            const quantized = charIdx / (rampLen - 1);
            diffuseError(lumBuf, opaqueMask, sampleWidth, sampleHeight, x, y, lum - quantized);
          } else {
            charIdx = Math.min(rampLen - 1, Math.max(0, Math.floor(lum * rampLen)));
          }

          const char = rampStr[charIdx] ?? " ";
          asciiOut += char;

          if (colorSampling && adjR && adjG && adjB) {
            tokens.push({
              char,
              r: adjR[idx],
              g: adjG[idx],
              b: adjB[idx],
              a: 255,
            });
          }
        }

        if (onProgress) {
          const processed = y * cols + x;
          if (processed % progressStep === 0) {
            onProgress(Math.round((processed / totalCells) * 100));
          }
        }
      }
      asciiOut += "\n";
    }
  }

  return {
    asciiText: asciiOut,
    tokens: colorSampling ? tokens : undefined,
    width: cols,
    height: rows,
  };
}

/**
 * Formats color-sampled ASCII tokens into compact 24-bit TrueColor ANSI escape output.
 */
export function formatAsciiAsAnsi(tokens: AsciiToken[], width: number, height: number): string {
  if (!tokens.length || width <= 0 || height <= 0) return "";
  const lines: string[] = [];

  for (let y = 0; y < height; y++) {
    let line = "";
    let lastColor = "";
    const rowOffset = y * width;

    for (let x = 0; x < width; x++) {
      const tok = tokens[rowOffset + x];
      if (!tok) continue;
      if (tok.a === 0 || tok.char === " ") {
        line += tok.char;
        continue;
      }
      const key = `${tok.r};${tok.g};${tok.b}`;
      if (key !== lastColor) {
        line += `\x1b[38;2;${key}m`;
        lastColor = key;
      }
      line += tok.char;
    }

    if (lastColor) {
      line += "\x1b[0m";
    }
    lines.push(line);
  }

  return lines.join("\n");
}

export interface AsciiCanvasRenderOptions {
  text: string;
  tokens?: AsciiToken[];
  cols: number;
  rows: number;
  colorMode: "mono" | "color";
  theme: AsciiTerminalTheme;
  fontSize?: number;
  padding?: number;
  maxDimension?: number;
}

/**
 * Renders Monochrome or 24-bit TrueColor ASCII directly to a Canvas at O(1) DOM cost.
 */
export function renderAsciiToCanvas(
  canvas: HTMLCanvasElement,
  {
    text,
    tokens,
    cols,
    rows,
    colorMode,
    theme,
    fontSize = 11,
    padding = 16,
    maxDimension = 4096,
  }: AsciiCanvasRenderOptions
): { width: number; height: number } {
  const safeCols = Math.max(1, cols);
  const safeRows = Math.max(1, rows);
  const dpr = typeof window !== "undefined" ? Math.min(2, window.devicePixelRatio || 1) : 1;

  // Measure glyph advance relative to fontSize (~0.6em) and set 2x line height for 1:1 visual aspect
  const cellWidth = Math.max(3, fontSize * 0.6);
  const lineHeight = Math.max(5, Math.round(fontSize * 1.2));

  let rawWidth = Math.ceil(safeCols * cellWidth + padding * 2);
  let rawHeight = Math.ceil(safeRows * lineHeight + padding * 2);

  // Clamp total scaled backing texture inside mobile GPU safe limits
  let effectiveScale = dpr;
  if (rawWidth * effectiveScale > maxDimension || rawHeight * effectiveScale > maxDimension) {
    effectiveScale = Math.min(
      effectiveScale,
      maxDimension / Math.max(rawWidth, rawHeight)
    );
  }

  rawWidth = Math.max(1, rawWidth);
  rawHeight = Math.max(1, rawHeight);

  canvas.width = Math.max(1, Math.round(rawWidth * effectiveScale));
  canvas.height = Math.max(1, Math.round(rawHeight * effectiveScale));
  canvas.style.width = `${rawWidth}px`;
  canvas.style.height = `${rawHeight}px`;

  const ctx = canvas.getContext("2d");
  if (!ctx) return { width: rawWidth, height: rawHeight };

  ctx.save();
  ctx.scale(effectiveScale, effectiveScale);

  // Fill background
  ctx.fillStyle = theme.bgHex;
  ctx.fillRect(0, 0, rawWidth, rawHeight);

  ctx.font = `600 ${fontSize}px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
  ctx.textBaseline = "top";

  if (colorMode === "color" && tokens && tokens.length >= safeCols * safeRows) {
    for (let y = 0; y < safeRows; y++) {
      const py = padding + y * lineHeight;
      const rowOffset = y * safeCols;
      for (let x = 0; x < safeCols; x++) {
        const tok = tokens[rowOffset + x];
        if (!tok || tok.a === 0 || tok.char === " " || tok.char === "\u2800") continue;
        ctx.fillStyle = `rgb(${tok.r}, ${tok.g}, ${tok.b})`;
        ctx.fillText(tok.char, padding + x * cellWidth, py);
      }
    }
  } else {
    const lines = text.split("\n");
    ctx.fillStyle = theme.fgHex;
    for (let y = 0; y < lines.length && y < safeRows; y++) {
      const line = lines[y];
      if (!line) continue;
      ctx.fillText(line, padding, padding + y * lineHeight);
    }
  }

  ctx.restore();
  return { width: rawWidth, height: rawHeight };
}
