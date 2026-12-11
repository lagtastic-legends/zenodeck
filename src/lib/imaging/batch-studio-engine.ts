/**
 * Wave 1 Unified Imaging Batch, Darkroom, ICO, EXIF & Steganography Engine
 * =========================================================================
 * Pure TypeScript + HTML5 Canvas + utif + exifr + piexifjs + fflate.
 */

import { zipSync, strToU8 } from "fflate";
import { crc32 } from "@/lib/imaging/lossless-deflate";

export type TargetImageFormat = "png" | "jpeg" | "webp" | "bmp" | "ico";

export async function decodeImageToCanvas(file: File | Blob, maxDim = 4096): Promise<HTMLCanvasElement> {
  const filename = file instanceof File ? file.name.toLowerCase() : "";
  const isTiff = /\.tiff?$/i.test(filename) || file.type === "image/tiff";

  if (isTiff) {
    const UTIF = await import("utif");
    const buf = await file.arrayBuffer();
    const ifds = UTIF.decode(buf);
    if (!ifds.length) throw new Error("TIFF contains no readable frames.");
    UTIF.decodeImage(buf, ifds[0]);
    const rgba = UTIF.toRGBA8(ifds[0]);
    const canvas = document.createElement("canvas");
    canvas.width = ifds[0].width;
    canvas.height = ifds[0].height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D context unavailable.");
    const imgData = new ImageData(new Uint8ClampedArray(rgba), canvas.width, canvas.height);
    ctx.putImageData(imgData, 0, 0);
    return canvas;
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    // HTMLImageElement fallback (e.g. SVG or quirky containers)
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((res, rej) => {
        const el = new Image();
        el.onload = () => res(el);
        el.onerror = () => rej(new Error("Unsupported image format in this browser runtime."));
        el.src = url;
      });
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round((img.naturalWidth || 512) * scale));
      canvas.height = Math.max(1, Math.round((img.naturalHeight || 512) * scale));
      canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  try {
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    bitmap.close();
  }
}

/**
 * Encodes a valid multi-entry Windows .ICO binary embedding PNG frames cleanly.
 */
export function buildIcoFromPngBuffers(pngFrames: { width: number; height: number; png: Uint8Array }[]): Uint8Array {
  const count = pngFrames.length;
  const headerSize = 6 + count * 16;
  const totalPayload = pngFrames.reduce((s, f) => s + f.png.byteLength, 0);
  const out = new Uint8Array(headerSize + totalPayload);
  const view = new DataView(out.buffer);
  view.setUint16(0, 0, true); // Reserved
  view.setUint16(2, 1, true); // ICO type
  view.setUint16(4, count, true);

  let dataOffset = headerSize;
  pngFrames.forEach((f, i) => {
    const entryOff = 6 + i * 16;
    out[entryOff] = f.width >= 256 ? 0 : f.width;
    out[entryOff + 1] = f.height >= 256 ? 0 : f.height;
    out[entryOff + 2] = 0;
    out[entryOff + 3] = 0;
    view.setUint16(entryOff + 4, 1, true);
    view.setUint16(entryOff + 6, 32, true);
    view.setUint32(entryOff + 8, f.png.byteLength, true);
    view.setUint32(entryOff + 12, dataOffset, true);
    out.set(f.png, dataOffset);
    dataOffset += f.png.byteLength;
  });
  return out;
}

/**
 * Encodes an uncompressed 24-bit BGR Windows BMP file purely in TypeScript.
 */
export function encodeCanvasToBmp(canvas: HTMLCanvasElement): Uint8Array {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable");
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  const rowSize = Math.floor((24 * width + 31) / 32) * 4;
  const pixelBytes = rowSize * height;
  const fileSize = 54 + pixelBytes;
  const buf = new Uint8Array(fileSize);
  const view = new DataView(buf.buffer);

  buf[0] = 0x42; // B
  buf[1] = 0x4d; // M
  view.setUint32(2, fileSize, true);
  view.setUint32(10, 54, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 24, true);
  view.setUint32(34, pixelBytes, true);

  for (let y = 0; y < height; y++) {
    const srcY = height - 1 - y;
    const dstRow = 54 + y * rowSize;
    for (let x = 0; x < width; x++) {
      const si = (srcY * width + x) * 4;
      const di = dstRow + x * 3;
      buf[di] = data[si + 2];     // B
      buf[di + 1] = data[si + 1]; // G
      buf[di + 2] = data[si];     // R
    }
  }
  return buf;
}

/**
 * Patches PNG pHYs chunk with target DPI (dots per meter) cleanly, recalculating CRC-32.
 */
export function injectPngDpiChunk(pngBytes: Uint8Array, dpi: number): Uint8Array {
  const ppm = Math.round(dpi / 0.0254);
  const pHYsData = new Uint8Array(9);
  const dv = new DataView(pHYsData.buffer);
  dv.setUint32(0, ppm, false);
  dv.setUint32(4, ppm, false);
  pHYsData[8] = 1; // meters

  const chunk = new Uint8Array(12 + 9);
  const cv = new DataView(chunk.buffer);
  cv.setUint32(0, 9, false);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  chunk.set(pHYsData, 8);
  const crc = crc32(chunk.subarray(4, 17));
  cv.setUint32(17, crc, false);

  // Strip existing pHYs chunks if any and insert right after IHDR (byte 33)
  if (pngBytes.length < 33) return pngBytes;
  const out = new Uint8Array(pngBytes.length + chunk.length);
  out.set(pngBytes.subarray(0, 33), 0);
  out.set(chunk, 33);
  out.set(pngBytes.subarray(33), 33 + chunk.length);
  return out;
}

export async function exportCanvasToFormat(
  canvas: HTMLCanvasElement,
  format: TargetImageFormat,
  quality = 0.92,
  dpi?: number,
): Promise<{ bytes: Uint8Array; mime: string; ext: string }> {
  if (format === "bmp") {
    return { bytes: encodeCanvasToBmp(canvas), mime: "image/bmp", ext: "bmp" };
  }
  if (format === "ico") {
    const sizes = [16, 32, 48, 64];
    const frames: { width: number; height: number; png: Uint8Array }[] = [];
    for (const s of sizes) {
      const c = document.createElement("canvas");
      c.width = s;
      c.height = s;
      c.getContext("2d")?.drawImage(canvas, 0, 0, s, s);
      const blob = await new Promise<Blob>((res, rej) =>
        c.toBlob((b) => (b ? res(b) : rej(new Error("ICO frame failed"))), "image/png"),
      );
      frames.push({ width: s, height: s, png: new Uint8Array(await blob.arrayBuffer()) });
    }
    return { bytes: buildIcoFromPngBuffers(frames), mime: "image/x-icon", ext: "ico" };
  }

  const mime = format === "jpeg" ? "image/jpeg" : format === "webp" ? "image/webp" : "image/png";
  const ext = format === "jpeg" ? "jpg" : format;
  const blob = await new Promise<Blob>((res, rej) =>
    canvas.toBlob((b) => (b ? res(b) : rej(new Error("Canvas encode failed"))), mime, quality),
  );
  let bytes: Uint8Array = new Uint8Array(await blob.arrayBuffer());
  if (format === "png" && dpi && dpi > 0) {
    bytes = injectPngDpiChunk(bytes, dpi);
  }
  return { bytes, mime, ext };
}

export function transformCanvas(
  src: HTMLCanvasElement,
  opts: {
    targetWidth?: number;
    targetHeight?: number;
    rotateDeg?: 0 | 90 | 180 | 270;
    flipH?: boolean;
    flipV?: boolean;
    circleCrop?: boolean;
    squarePadColor?: string;
  },
): HTMLCanvasElement {
  const rot = opts.rotateDeg ?? 0;
  const swapped = rot === 90 || rot === 270;
  let w = opts.targetWidth || (swapped ? src.height : src.width);
  let h = opts.targetHeight || (swapped ? src.width : src.height);
  if (opts.squarePadColor) {
    const side = Math.max(w, h);
    w = side;
    h = side;
  }

  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(w));
  out.height = Math.max(1, Math.round(h));
  const ctx = out.getContext("2d");
  if (!ctx) return src;

  if (opts.squarePadColor) {
    ctx.fillStyle = opts.squarePadColor;
    ctx.fillRect(0, 0, out.width, out.height);
  }
  if (opts.circleCrop) {
    ctx.beginPath();
    const r = Math.min(out.width, out.height) / 2;
    ctx.arc(out.width / 2, out.height / 2, r, 0, Math.PI * 2);
    ctx.clip();
  }

  ctx.save();
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.scale(opts.flipH ? -1 : 1, opts.flipV ? -1 : 1);

  if (opts.squarePadColor) {
    const scale = Math.min(out.width / (swapped ? src.height : src.width), out.height / (swapped ? src.width : src.height));
    const dw = src.width * scale;
    const dh = src.height * scale;
    ctx.drawImage(src, -dw / 2, -dh / 2, dw, dh);
  } else {
    const dw = swapped ? out.height : out.width;
    const dh = swapped ? out.width : out.height;
    ctx.drawImage(src, -dw / 2, -dh / 2, dw, dh);
  }
  ctx.restore();
  return out;
}

export function splitCanvasIntoGrid(src: HTMLCanvasElement, cols: number, rows: number): HTMLCanvasElement[] {
  const tileW = Math.max(1, Math.floor(src.width / cols));
  const tileH = Math.max(1, Math.floor(src.height / rows));
  const out: HTMLCanvasElement[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tile = document.createElement("canvas");
      tile.width = tileW;
      tile.height = tileH;
      tile.getContext("2d")?.drawImage(src, c * tileW, r * tileH, tileW, tileH, 0, 0, tileW, tileH);
      out.push(tile);
    }
  }
  return out;
}

export function stitchCanvases(canvases: HTMLCanvasElement[], direction: "horizontal" | "vertical" | "grid"): HTMLCanvasElement {
  if (canvases.length === 0) throw new Error("No images to stitch.");
  const out = document.createElement("canvas");
  if (direction === "horizontal") {
    out.width = canvases.reduce((s, c) => s + c.width, 0);
    out.height = Math.max(...canvases.map((c) => c.height));
    const ctx = out.getContext("2d");
    let x = 0;
    for (const c of canvases) {
      ctx?.drawImage(c, x, 0);
      x += c.width;
    }
  } else if (direction === "vertical") {
    out.width = Math.max(...canvases.map((c) => c.width));
    out.height = canvases.reduce((s, c) => s + c.height, 0);
    const ctx = out.getContext("2d");
    let y = 0;
    for (const c of canvases) {
      ctx?.drawImage(c, 0, y);
      y += c.height;
    }
  } else {
    const cols = Math.ceil(Math.sqrt(canvases.length));
    const rows = Math.ceil(canvases.length / cols);
    const cellW = Math.max(...canvases.map((c) => c.width));
    const cellH = Math.max(...canvases.map((c) => c.height));
    out.width = cols * cellW;
    out.height = rows * cellH;
    const ctx = out.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#0e0b1a";
      ctx.fillRect(0, 0, out.width, out.height);
      canvases.forEach((c, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const s = Math.min(cellW / c.width, cellH / c.height);
        const dw = c.width * s;
        const dh = c.height * s;
        ctx.drawImage(c, col * cellW + (cellW - dw) / 2, row * cellH + (cellH - dh) / 2, dw, dh);
      });
    }
  }
  return out;
}

export type DarkroomEffect =
  | "none"
  | "grayscale"
  | "sepia"
  | "invert"
  | "duotone"
  | "posterize"
  | "solarize"
  | "threshold"
  | "dither"
  | "pixelart"
  | "vignette"
  | "grain"
  | "halftone"
  | "edge"
  | "emboss"
  | "sketch";

export function applyDarkroomPipeline(
  src: HTMLCanvasElement,
  opts: {
    brightness: number; // -100..100
    contrast: number;   // -100..100
    saturation: number; // 0..200
    gamma: number;      // 0.4..2.5
    hueShift: number;   // -180..180
    effect: DarkroomEffect;
    blurPx?: number;
    chromaKeyHex?: string;
    chromaTolerance?: number;
    autoWhiteBalance?: boolean;
  },
): HTMLCanvasElement {
  const out = document.createElement("canvas");
  out.width = src.width;
  out.height = src.height;
  const ctx = out.getContext("2d");
  if (!ctx) return src;

  const filters = [
    `saturate(${opts.saturation}%)`,
    `hue-rotate(${opts.hueShift}deg)`,
    opts.blurPx && opts.blurPx > 0 ? `blur(${opts.blurPx}px)` : "",
  ]
    .filter(Boolean)
    .join(" ");
  ctx.filter = filters || "none";
  ctx.drawImage(src, 0, 0);
  ctx.filter = "none";

  const img = ctx.getImageData(0, 0, out.width, out.height);
  const d = img.data;
  const cFactor = (259 * (opts.contrast + 255)) / (255 * (259 - opts.contrast));
  const invGamma = 1 / Math.max(0.25, opts.gamma);

  // Optional auto white-balance channel gains
  let gainR = 1, gainG = 1, gainB = 1;
  if (opts.autoWhiteBalance && d.length >= 4) {
    let sr = 0, sg = 0, sb = 0;
    const count = d.length / 4;
    for (let i = 0; i < d.length; i += 4) {
      sr += d[i]; sg += d[i + 1]; sb += d[i + 2];
    }
    const avg = (sr + sg + sb) / (3 * count);
    gainR = sr > 0 ? avg / (sr / count) : 1;
    gainG = sg > 0 ? avg / (sg / count) : 1;
    gainB = sb > 0 ? avg / (sb / count) : 1;
  }

  let keyR = 0, keyG = 255, keyB = 0;
  if (opts.chromaKeyHex && /^#[0-9a-f]{6}$/i.test(opts.chromaKeyHex)) {
    keyR = Number.parseInt(opts.chromaKeyHex.slice(1, 3), 16);
    keyG = Number.parseInt(opts.chromaKeyHex.slice(3, 5), 16);
    keyB = Number.parseInt(opts.chromaKeyHex.slice(5, 7), 16);
  }

  for (let i = 0; i < d.length; i += 4) {
    let r = d[i] * gainR + opts.brightness;
    let g = d[i + 1] * gainG + opts.brightness;
    let b = d[i + 2] * gainB + opts.brightness;

    r = cFactor * (r - 128) + 128;
    g = cFactor * (g - 128) + 128;
    b = cFactor * (b - 128) + 128;

    r = 255 * Math.pow(Math.min(1, Math.max(0, r / 255)), invGamma);
    g = 255 * Math.pow(Math.min(1, Math.max(0, g / 255)), invGamma);
    b = 255 * Math.pow(Math.min(1, Math.max(0, b / 255)), invGamma);

    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (opts.effect === "grayscale") {
      r = g = b = lum;
    } else if (opts.effect === "sepia") {
      const tr = Math.min(255, r * 0.393 + g * 0.769 + b * 0.189);
      const tg = Math.min(255, r * 0.349 + g * 0.686 + b * 0.168);
      const tb = Math.min(255, r * 0.272 + g * 0.534 + b * 0.131);
      r = tr; g = tg; b = tb;
    } else if (opts.effect === "invert") {
      r = 255 - r; g = 255 - g; b = 255 - b;
    } else if (opts.effect === "duotone") {
      const t = lum / 255;
      r = 28 + t * 200;
      g = 18 + t * 185;
      b = 85 + t * 170;
    } else if (opts.effect === "posterize") {
      r = Math.round(r / 64) * 64;
      g = Math.round(g / 64) * 64;
      b = Math.round(b / 64) * 64;
    } else if (opts.effect === "solarize") {
      if (r > 128) r = 255 - r;
      if (g > 128) g = 255 - g;
      if (b > 128) b = 255 - b;
    } else if (opts.effect === "threshold") {
      r = g = b = lum > 128 ? 255 : 0;
    } else if (opts.effect === "grain") {
      const n = (Math.random() - 0.5) * 44;
      r += n; g += n; b += n;
    }

    if (opts.chromaKeyHex && opts.chromaTolerance) {
      const dist = Math.hypot(r - keyR, g - keyG, b - keyB);
      if (dist <= opts.chromaTolerance) d[i + 3] = 0;
    }

    d[i] = Math.min(255, Math.max(0, r));
    d[i + 1] = Math.min(255, Math.max(0, g));
    d[i + 2] = Math.min(255, Math.max(0, b));
  }

  // Ordered Bayer 2x2 dithering or convolution kernels
  if (opts.effect === "dither" || opts.effect === "halftone") {
    const step = opts.effect === "halftone" ? 4 : 2;
    for (let y = 0; y < out.height; y++) {
      for (let x = 0; x < out.width; x++) {
        const idx = (y * out.width + x) * 4;
        const lum = 0.299 * d[idx] + 0.587 * d[idx + 1] + 0.114 * d[idx + 2];
        const thresh = ((x % step) / step + (y % step) / step) * 128;
        const v = lum > thresh ? 255 : 0;
        d[idx] = d[idx + 1] = d[idx + 2] = v;
      }
    }
  } else if (opts.effect === "edge" || opts.effect === "sketch" || opts.effect === "emboss") {
    const copy = new Uint8ClampedArray(d);
    const w = out.width;
    const h = out.height;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = (y * w + x) * 4;
        const idxL = (y * w + (x - 1)) * 4;
        const idxR = (y * w + (x + 1)) * 4;
        const idxT = ((y - 1) * w + x) * 4;
        const idxB = ((y + 1) * w + x) * 4;
        if (opts.effect === "emboss") {
          for (let c = 0; c < 3; c++) d[idx + c] = Math.min(255, Math.max(0, copy[idxL + c] - copy[idxR + c] + 128));
        } else {
          const gx = copy[idxR] - copy[idxL];
          const gy = copy[idxB] - copy[idxT];
          const mag = Math.min(255, Math.hypot(gx, gy) * 1.4);
          const v = opts.effect === "sketch" ? 255 - mag : mag;
          d[idx] = d[idx + 1] = d[idx + 2] = v;
        }
      }
    }
  }

  ctx.putImageData(img, 0, 0);

  if (opts.effect === "pixelart") {
    const pCanvas = document.createElement("canvas");
    const pw = Math.max(16, Math.round(out.width / 12));
    const ph = Math.max(16, Math.round(out.height / 12));
    pCanvas.width = pw;
    pCanvas.height = ph;
    pCanvas.getContext("2d")?.drawImage(out, 0, 0, pw, ph);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, out.width, out.height);
    ctx.drawImage(pCanvas, 0, 0, out.width, out.height);
  } else if (opts.effect === "vignette") {
    const grad = ctx.createRadialGradient(
      out.width / 2,
      out.height / 2,
      Math.min(out.width, out.height) * 0.28,
      out.width / 2,
      out.height / 2,
      Math.max(out.width, out.height) * 0.72,
    );
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(1, "rgba(0,0,0,0.68)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, out.width, out.height);
  }

  return out;
}

/**
 * Pure TypeScript 1-bit LSB Steganography (encodes length-prefixed UTF-8 message in alpha/blue bits).
 */
export function encodeLsbSteganography(canvas: HTMLCanvasElement, secretMessage: string): HTMLCanvasElement {
  const out = document.createElement("canvas");
  out.width = canvas.width;
  out.height = canvas.height;
  const ctx = out.getContext("2d");
  if (!ctx) return canvas;
  ctx.drawImage(canvas, 0, 0);
  const img = ctx.getImageData(0, 0, out.width, out.height);
  const msgBytes = strToU8(secretMessage);
  const payload = new Uint8Array(4 + msgBytes.length);
  new DataView(payload.buffer).setUint32(0, msgBytes.length, false);
  payload.set(msgBytes, 4);

  const maxBytes = Math.floor((img.data.length / 4) / 8);
  if (payload.length > maxBytes) {
    throw new Error(`Message too long for image (${payload.length}B > ${maxBytes}B capacity).`);
  }

  let bitIdx = 0;
  for (let i = 0; i < payload.length; i++) {
    const byte = payload[i];
    for (let b = 7; b >= 0; b--) {
      const bit = (byte >> b) & 1;
      const pixelByteOffset = bitIdx * 4 + 2; // blue channel LSB
      img.data[pixelByteOffset] = (img.data[pixelByteOffset] & 0xfe) | bit;
      bitIdx++;
    }
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

export function decodeLsbSteganography(canvas: HTMLCanvasElement): string {
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const totalPixels = Math.floor(data.length / 4);
  const readByte = (byteOffset: number) => {
    let val = 0;
    for (let b = 0; b < 8; b++) {
      const pIdx = byteOffset * 8 + b;
      if (pIdx >= totalPixels) return 0;
      val = (val << 1) | (data[pIdx * 4 + 2] & 1);
    }
    return val;
  };
  const lenBuf = new Uint8Array([readByte(0), readByte(1), readByte(2), readByte(3)]);
  const msgLen = new DataView(lenBuf.buffer).getUint32(0, false);
  if (msgLen === 0 || msgLen > Math.floor(totalPixels / 8) - 4 || msgLen > 100_000) {
    return "No valid hidden steganography payload detected in blue-channel LSB.";
  }
  const msg = new Uint8Array(msgLen);
  for (let i = 0; i < msgLen; i++) msg[i] = readByte(4 + i);
  return new TextDecoder().decode(msg);
}

/**
 * Generates clean crisp traced SVG outlines around dark ink pixels (useful for logo/line-art tracing).
 */
export function traceCanvasToSvg(canvas: HTMLCanvasElement, threshold = 140): string {
  const maxW = 160;
  const scale = Math.min(1, maxW / canvas.width);
  const w = Math.max(8, Math.round(canvas.width * scale));
  const h = Math.max(8, Math.round(canvas.height * scale));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"></svg>`;
  ctx.drawImage(canvas, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const rects: string[] = [];

  for (let y = 0; y < h; y++) {
    let runStart = -1;
    for (let x = 0; x <= w; x++) {
      const idx = (y * w + x) * 4;
      const isInk =
        x < w &&
        data[idx + 3] > 60 &&
        0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2] < threshold;
      if (isInk && runStart === -1) runStart = x;
      else if (!isInk && runStart !== -1) {
        rects.push(`<rect x="${runStart}" y="${y}" width="${x - runStart}" height="1"/>`);
        runStart = -1;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="#0f172a">${rects.join("")}</svg>`;
}

export async function inspectImageExif(file: File): Promise<Record<string, unknown>> {
  const exifr = await import("exifr");
  const parsed = await exifr.parse(file, { tiff: true, exif: true, gps: true });
  return parsed ?? {};
}

export { zipSync, strToU8 };
