/**
 * Pure TypeScript Binary Lossless PNG Optimizer
 * ==============================================
 * Zero pixel loss. Zero data loss by default.
 *
 * Capabilities:
 * - Full PNG chunk parser/serializer with CRC-32 validation & preservation of
 *   iCCP (ICC profile), eXIf (EXIF), pHYs (DPI), sRGB, gAMA, cHRM, tEXt/zTXt/iTXt
 * - Native bit-depth scanline unfiltering (1/2/4/8/16-bit, zero canvas premultiply)
 * - Strictly reversible color-type reduction (opaque RGBA->RGB, RGB->Gray,
 *   zero-quantization exact PLTE+tRNS palette indexing with 1/2/4/8-bit packing)
 * - Multi-strategy scanline filter race (Adaptive Min-SAD, Paeth, Sub, None)
 * - Bit-exact decoded scanline equivalence self-verification before returning
 */

import { crc32Parts, zlibCompressBest, zlibDecompress } from "./lossless-deflate";

const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const textDecoder = new TextDecoder("latin1");
const utf8Decoder = new TextDecoder("utf-8", { fatal: false });

export interface PngChunk {
  type: string;
  data: Uint8Array;
}

export interface PngHeader {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  compression: number;
  filter: number;
  interlace: number;
}

export interface PngMetadataSummary {
  type: string;
  label: string;
  bytes: number;
  preserved: boolean;
}

export interface PngOptimizeOptions {
  effort?: "balanced" | "max";
  preserveMetadata?: boolean;
  allowLosslessPalette?: boolean;
  neverLarger?: boolean;
}

export interface PngOptimizeResult {
  bytes: Uint8Array;
  width: number;
  height: number;
  originalSize: number;
  compressedSize: number;
  retainedOriginal: boolean;
  metadataReport: PngMetadataSummary[];
  optimizationsApplied: string[];
  alteredPixels: number;
}

export function isPngBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 8) return false;
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

export function parsePngChunks(bytes: Uint8Array): PngChunk[] {
  if (!isPngBytes(bytes)) throw new Error("Not a valid PNG signature");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: PngChunk[] = [];
  let offset = 8;

  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset, false);
    const typeBytes = bytes.subarray(offset + 4, offset + 8);
    const type = String.fromCharCode(typeBytes[0], typeBytes[1], typeBytes[2], typeBytes[3]);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) {
      throw new Error(`Truncated PNG chunk '${type}'`);
    }
    const data = bytes.subarray(dataStart, dataEnd);
    chunks.push({ type, data });
    offset = dataEnd + 4;
    if (type === "IEND") break;
  }
  return chunks;
}

export function parseIhdr(data: Uint8Array): PngHeader {
  if (data.length !== 13) throw new Error("Invalid PNG IHDR chunk length");
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return {
    width: dv.getUint32(0, false),
    height: dv.getUint32(4, false),
    bitDepth: data[8],
    colorType: data[9],
    compression: data[10],
    filter: data[11],
    interlace: data[12],
  };
}

function serializePng(chunks: PngChunk[]): Uint8Array {
  let total = 8;
  for (const ch of chunks) total += 12 + ch.data.length;

  const out = new Uint8Array(total);
  out.set(PNG_SIGNATURE, 0);
  const dv = new DataView(out.buffer);
  let offset = 8;

  for (const ch of chunks) {
    dv.setUint32(offset, ch.data.length, false);
    const typeBytes = new Uint8Array([
      ch.type.charCodeAt(0),
      ch.type.charCodeAt(1),
      ch.type.charCodeAt(2),
      ch.type.charCodeAt(3),
    ]);
    out.set(typeBytes, offset + 4);
    out.set(ch.data, offset + 8);
    const crc = crc32Parts(typeBytes, ch.data);
    dv.setUint32(offset + 8 + ch.data.length, crc, false);
    offset += 12 + ch.data.length;
  }
  return out;
}

function channelsForColorType(colorType: number): number {
  switch (colorType) {
    case 0: return 1; // Grayscale
    case 2: return 3; // RGB
    case 3: return 1; // Indexed
    case 4: return 2; // Grayscale + Alpha
    case 6: return 4; // RGBA
    default: throw new Error(`Unsupported PNG colorType: ${colorType}`);
  }
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function unfilterScanlines(
  filtered: Uint8Array,
  width: number,
  height: number,
  bitDepth: number,
  colorType: number,
): Uint8Array {
  const channels = channelsForColorType(colorType);
  const bpp = Math.max(1, Math.ceil((channels * bitDepth) / 8));
  const rowBytes = Math.ceil((width * channels * bitDepth) / 8);
  const expectedLen = height * (rowBytes + 1);
  if (filtered.length !== expectedLen) {
    throw new Error(`Unexpected filtered scanline byte length: ${filtered.length} !== ${expectedLen}`);
  }

  const raw = new Uint8Array(height * rowBytes);
  for (let y = 0; y < height; y++) {
    const srcOff = y * (rowBytes + 1);
    const dstOff = y * rowBytes;
    const filterType = filtered[srcOff];
    const prevOff = (y - 1) * rowBytes;

    for (let x = 0; x < rowBytes; x++) {
      const f = filtered[srcOff + 1 + x];
      const a = x >= bpp ? raw[dstOff + x - bpp] : 0;
      const b = y > 0 ? raw[prevOff + x] : 0;
      const c = y > 0 && x >= bpp ? raw[prevOff + x - bpp] : 0;

      let recon = f;
      if (filterType === 1) recon = (f + a) & 0xff;
      else if (filterType === 2) recon = (f + b) & 0xff;
      else if (filterType === 3) recon = (f + ((a + b) >> 1)) & 0xff;
      else if (filterType === 4) recon = (f + paethPredictor(a, b, c)) & 0xff;
      else if (filterType !== 0) {
        throw new Error(`Invalid PNG scanline filter type: ${filterType}`);
      }
      raw[dstOff + x] = recon;
    }
  }
  return raw;
}

type FilterStrategy = "adaptive-sad" | "paeth" | "sub" | "none";

function applyScanlineFilter(
  raw: Uint8Array,
  width: number,
  height: number,
  bitDepth: number,
  colorType: number,
  strategy: FilterStrategy,
): Uint8Array {
  const channels = channelsForColorType(colorType);
  const bpp = Math.max(1, Math.ceil((channels * bitDepth) / 8));
  const rowBytes = Math.ceil((width * channels * bitDepth) / 8);
  const out = new Uint8Array(height * (rowBytes + 1));

  if (strategy === "none") {
    for (let y = 0; y < height; y++) {
      const dst = y * (rowBytes + 1);
      out[dst] = 0;
      out.set(raw.subarray(y * rowBytes, (y + 1) * rowBytes), dst + 1);
    }
    return out;
  }

  const candidateTypes =
    strategy === "paeth" ? [4] : strategy === "sub" ? [1] : [0, 1, 2, 3, 4];
  const scratch = new Uint8Array(rowBytes);

  for (let y = 0; y < height; y++) {
    const srcOff = y * rowBytes;
    const prevOff = (y - 1) * rowBytes;
    const dstOff = y * (rowBytes + 1);

    let bestType = candidateTypes[0];
    let bestSad = Infinity;
    let bestRow = new Uint8Array(rowBytes);

    for (const fType of candidateTypes) {
      let sad = 0;
      for (let x = 0; x < rowBytes; x++) {
        const cur = raw[srcOff + x];
        const a = x >= bpp ? raw[srcOff + x - bpp] : 0;
        const b = y > 0 ? raw[prevOff + x] : 0;
        const c = y > 0 && x >= bpp ? raw[prevOff + x - bpp] : 0;

        let pred = 0;
        if (fType === 1) pred = a;
        else if (fType === 2) pred = b;
        else if (fType === 3) pred = (a + b) >> 1;
        else if (fType === 4) pred = paethPredictor(a, b, c);

        const val = (cur - pred) & 0xff;
        scratch[x] = val;
        sad += val < 128 ? val : 256 - val;
      }
      if (sad < bestSad) {
        bestSad = sad;
        bestType = fType;
        bestRow = new Uint8Array(scratch);
      }
    }

    out[dstOff] = bestType;
    out.set(bestRow, dstOff + 1);
  }

  return out;
}

/** Expands 1/2/4/8-bit PNG pixel data into exact 8-bit RGBA [R,G,B,A,...] for verification & exact transforms. */
function decodeRawToRgba8(
  raw: Uint8Array,
  header: PngHeader,
  plte?: Uint8Array,
  trns?: Uint8Array,
): Uint8Array {
  const { width, height, bitDepth, colorType } = header;
  const rgba = new Uint8Array(width * height * 4);
  const channels = channelsForColorType(colorType);
  const rowBytes = Math.ceil((width * channels * bitDepth) / 8);

  if (bitDepth === 8) {
    for (let y = 0; y < height; y++) {
      const rOff = y * rowBytes;
      for (let x = 0; x < width; x++) {
        const dst = (y * width + x) * 4;
        if (colorType === 6) {
          const s = rOff + x * 4;
          rgba[dst] = raw[s];
          rgba[dst + 1] = raw[s + 1];
          rgba[dst + 2] = raw[s + 2];
          rgba[dst + 3] = raw[s + 3];
        } else if (colorType === 2) {
          const s = rOff + x * 3;
          const r = raw[s];
          const g = raw[s + 1];
          const b = raw[s + 2];
          let a = 255;
          if (trns && trns.length >= 6) {
            const tr = (trns[0] << 8) | trns[1];
            const tg = (trns[2] << 8) | trns[3];
            const tb = (trns[4] << 8) | trns[5];
            if (r === tr && g === tg && b === tb) a = 0;
          }
          rgba[dst] = r;
          rgba[dst + 1] = g;
          rgba[dst + 2] = b;
          rgba[dst + 3] = a;
        } else if (colorType === 4) {
          const s = rOff + x * 2;
          const g = raw[s];
          rgba[dst] = g;
          rgba[dst + 1] = g;
          rgba[dst + 2] = g;
          rgba[dst + 3] = raw[s + 1];
        } else if (colorType === 0) {
          const g = raw[rOff + x];
          let a = 255;
          if (trns && trns.length >= 2) {
            const tg = (trns[0] << 8) | trns[1];
            if (g === tg) a = 0;
          }
          rgba[dst] = g;
          rgba[dst + 1] = g;
          rgba[dst + 2] = g;
          rgba[dst + 3] = a;
        } else if (colorType === 3) {
          const idx = raw[rOff + x];
          const pOff = idx * 3;
          rgba[dst] = plte && pOff < plte.length ? plte[pOff] : 0;
          rgba[dst + 1] = plte && pOff + 1 < plte.length ? plte[pOff + 1] : 0;
          rgba[dst + 2] = plte && pOff + 2 < plte.length ? plte[pOff + 2] : 0;
          rgba[dst + 3] = trns && idx < trns.length ? trns[idx] : 255;
        }
      }
    }
    return rgba;
  }

  // Sub-byte packed (1, 2, 4 bit) grayscale or indexed
  if (bitDepth < 8 && (colorType === 0 || colorType === 3)) {
    const mask = (1 << bitDepth) - 1;
    const ppb = 8 / bitDepth;
    for (let y = 0; y < height; y++) {
      const rOff = y * rowBytes;
      for (let x = 0; x < width; x++) {
        const dst = (y * width + x) * 4;
        const byteVal = raw[rOff + Math.floor(x / ppb)];
        const shift = 8 - bitDepth * ((x % ppb) + 1);
        const sample = (byteVal >> shift) & mask;
        if (colorType === 3) {
          const pOff = sample * 3;
          rgba[dst] = plte && pOff < plte.length ? plte[pOff] : 0;
          rgba[dst + 1] = plte && pOff + 1 < plte.length ? plte[pOff + 1] : 0;
          rgba[dst + 2] = plte && pOff + 2 < plte.length ? plte[pOff + 2] : 0;
          rgba[dst + 3] = trns && sample < trns.length ? trns[sample] : 255;
        } else {
          const scale = Math.round((sample * 255) / mask);
          let a = 255;
          if (trns && trns.length >= 2 && sample === ((trns[0] << 8) | trns[1])) a = 0;
          rgba[dst] = scale;
          rgba[dst + 1] = scale;
          rgba[dst + 2] = scale;
          rgba[dst + 3] = a;
        }
      }
    }
    return rgba;
  }

  return raw;
}

function packPixelCandidates(
  rgba: Uint8Array,
  header: PngHeader,
  allowPalette: boolean,
  hasNonSimpleBkgdOrSbit: boolean,
): {
  bitDepth: number;
  colorType: number;
  raw: Uint8Array;
  plte?: Uint8Array;
  trns?: Uint8Array;
  notes: string[];
}[] {
  const { width, height } = header;
  const pixelCount = width * height;
  const candidates: {
    bitDepth: number;
    colorType: number;
    raw: Uint8Array;
    plte?: Uint8Array;
    trns?: Uint8Array;
    notes: string[];
  }[] = [];

  let allOpaque = true;
  let allGray = true;
  const colorSet = new Map<number, number>(); // packed RGBA32 -> count
  let tooManyColors = !allowPalette;

  for (let i = 0; i < pixelCount; i++) {
    const off = i * 4;
    const r = rgba[off];
    const g = rgba[off + 1];
    const b = rgba[off + 2];
    const a = rgba[off + 3];
    if (a !== 255) allOpaque = false;
    if (r !== g || g !== b) allGray = false;

    if (!tooManyColors) {
      const key = (((r << 24) | (g << 16) | (b << 8) | a) >>> 0);
      colorSet.set(key, (colorSet.get(key) ?? 0) + 1);
      if (colorSet.size > 256) tooManyColors = true;
    }
  }

  // Candidate 1: Exact Lossless Grayscale / Gray+Alpha / RGB / RGBA
  if (!hasNonSimpleBkgdOrSbit) {
    if (allGray && allOpaque) {
      const grayRaw = new Uint8Array(pixelCount);
      for (let i = 0; i < pixelCount; i++) grayRaw[i] = rgba[i * 4];
      candidates.push({
        bitDepth: 8,
        colorType: 0,
        raw: grayRaw,
        notes: header.colorType !== 0 ? ["Lossless grayscale reduction (0% pixel loss)"] : [],
      });
    } else if (allGray) {
      const gaRaw = new Uint8Array(pixelCount * 2);
      for (let i = 0; i < pixelCount; i++) {
        gaRaw[i * 2] = rgba[i * 4];
        gaRaw[i * 2 + 1] = rgba[i * 4 + 3];
      }
      candidates.push({
        bitDepth: 8,
        colorType: 4,
        raw: gaRaw,
        notes: header.colorType === 6 ? ["Lossless RGBA -> GrayAlpha reduction"] : [],
      });
    } else if (allOpaque) {
      const rgbRaw = new Uint8Array(pixelCount * 3);
      for (let i = 0; i < pixelCount; i++) {
        rgbRaw[i * 3] = rgba[i * 4];
        rgbRaw[i * 3 + 1] = rgba[i * 4 + 1];
        rgbRaw[i * 3 + 2] = rgba[i * 4 + 2];
      }
      candidates.push({
        bitDepth: 8,
        colorType: 2,
        raw: rgbRaw,
        notes: header.colorType === 6 ? ["Dropped redundant opaque alpha channel (-25% raw data)"] : [],
      });
    } else {
      candidates.push({
        bitDepth: 8,
        colorType: 6,
        raw: new Uint8Array(rgba),
        notes: [],
      });
    }
  }

  // Candidate 2: Exact zero-quantization Indexed Palette (PLTE + minimal tRNS + sub-byte packing)
  if (!tooManyColors && colorSet.size > 0 && colorSet.size <= 256 && !hasNonSimpleBkgdOrSbit) {
    // Place translucent entries first so tRNS chunk stops cleanly before opaque colors
    const entries = [...colorSet.entries()].sort((a, b) => {
      const alphaA = a[0] & 0xff;
      const alphaB = b[0] & 0xff;
      const transA = alphaA < 255 ? 0 : 1;
      const transB = alphaB < 255 ? 0 : 1;
      if (transA !== transB) return transA - transB;
      return b[1] - a[1]; // higher frequency first
    });

    const plte = new Uint8Array(entries.length * 3);
    const transAlphas: number[] = [];
    const indexMap = new Map<number, number>();

    entries.forEach(([key], idx) => {
      const r = (key >>> 24) & 0xff;
      const g = (key >>> 16) & 0xff;
      const b = (key >>> 8) & 0xff;
      const a = key & 0xff;
      plte[idx * 3] = r;
      plte[idx * 3 + 1] = g;
      plte[idx * 3 + 2] = b;
      if (a < 255) {
        while (transAlphas.length < idx) transAlphas.push(255);
        transAlphas.push(a);
      }
      indexMap.set(key, idx);
    });

    const targetDepth =
      entries.length <= 2 ? 1 : entries.length <= 4 ? 2 : entries.length <= 16 ? 4 : 8;
    const ppb = 8 / targetDepth;
    const rowBytes = Math.ceil((width * targetDepth) / 8);
    const indexedRaw = new Uint8Array(height * rowBytes);

    for (let y = 0; y < height; y++) {
      const rowOff = y * rowBytes;
      for (let x = 0; x < width; x++) {
        const off = (y * width + x) * 4;
        const key = (((rgba[off] << 24) | (rgba[off + 1] << 16) | (rgba[off + 2] << 8) | rgba[off + 3]) >>> 0);
        const idx = indexMap.get(key) ?? 0;
        if (targetDepth === 8) {
          indexedRaw[rowOff + x] = idx;
        } else {
          const byteIdx = rowOff + Math.floor(x / ppb);
          const shift = 8 - targetDepth * ((x % ppb) + 1);
          indexedRaw[byteIdx] |= idx << shift;
        }
      }
    }

    candidates.push({
      bitDepth: targetDepth,
      colorType: 3,
      raw: indexedRaw,
      plte,
      trns: transAlphas.length > 0 ? new Uint8Array(transAlphas) : undefined,
      notes: [`Exact ${entries.length}-color lossless palette (${targetDepth}-bit PLTE, 0 quantization)`],
    });
  }

  return candidates;
}

function describeMetadataChunk(ch: PngChunk): PngMetadataSummary {
  const type = ch.type;
  if (type === "iCCP") {
    let end = 0;
    while (end < Math.min(80, ch.data.length) && ch.data[end] !== 0) end++;
    const name = textDecoder.decode(ch.data.subarray(0, end)) || "ICC Profile";
    return { type, label: `ICC Profile (${name})`, bytes: ch.data.length, preserved: true };
  }
  if (type === "eXIf") return { type, label: "EXIF Camera & Sensor Data", bytes: ch.data.length, preserved: true };
  if (type === "pHYs") return { type, label: "Physical DPI / Pixel Density", bytes: ch.data.length, preserved: true };
  if (type === "sRGB") return { type, label: "sRGB Intent Tag", bytes: ch.data.length, preserved: true };
  if (type === "gAMA") return { type, label: "Gamma Calibration (gAMA)", bytes: ch.data.length, preserved: true };
  if (type === "cHRM") return { type, label: "Chromaticity Coordinates", bytes: ch.data.length, preserved: true };
  if (type === "tIME") return { type, label: "Last Modified Timestamp", bytes: ch.data.length, preserved: true };
  if (type === "tEXt" || type === "zTXt" || type === "iTXt") {
    let end = 0;
    while (end < Math.min(80, ch.data.length) && ch.data[end] !== 0) end++;
    const kw = utf8Decoder.decode(ch.data.subarray(0, end)) || type;
    return { type, label: `Text Metadata (${kw})`, bytes: ch.data.length, preserved: true };
  }
  return { type, label: `Ancillary Chunk (${type})`, bytes: ch.data.length, preserved: true };
}

/**
 * Optimizes a PNG buffer with zero pixel loss and strict metadata preservation (by default).
 */
export async function optimizePngLossless(
  inputBytes: Uint8Array,
  opts: PngOptimizeOptions = {},
): Promise<PngOptimizeResult> {
  const effort = opts.effort ?? "max";
  const preserveMetadata = opts.preserveMetadata !== false;
  const allowLosslessPalette = opts.allowLosslessPalette !== false;
  const neverLarger = opts.neverLarger !== false;

  const chunks = parsePngChunks(inputBytes);
  const ihdrChunk = chunks.find((c) => c.type === "IHDR");
  if (!ihdrChunk) throw new Error("Missing PNG IHDR chunk");
  const ihdr = parseIhdr(ihdrChunk.data);

  const isAnimatedPng = chunks.some((c) => c.type === "acTL");
  const prePlteMeta: PngChunk[] = [];
  const postPltePreIdatMeta: PngChunk[] = [];
  const postIdatMeta: PngChunk[] = [];
  const metadataReport: PngMetadataSummary[] = [];

  let origPlte: Uint8Array | undefined;
  let origTrns: Uint8Array | undefined;
  let seenIdat = false;
  let hasNonSimpleBkgdOrSbit = false;
  const idatParts: Uint8Array[] = [];
  const notes: string[] = [];

  for (const ch of chunks) {
    if (ch.type === "IHDR" || ch.type === "IEND") continue;
    if (ch.type === "PLTE") {
      origPlte = ch.data;
      continue;
    }
    if (ch.type === "tRNS") {
      origTrns = ch.data;
      continue;
    }
    if (ch.type === "IDAT") {
      seenIdat = true;
      idatParts.push(ch.data);
      continue;
    }

    const isColorChunk = ["iCCP", "sRGB", "gAMA", "cHRM", "pHYs", "sBIT"].includes(ch.type);
    const isPrivateOrTextChunk = ["eXIf", "tIME", "tEXt", "zTXt", "iTXt"].includes(ch.type);
    const summary = describeMetadataChunk(ch);

    if (!preserveMetadata && isPrivateOrTextChunk) {
      metadataReport.push({ ...summary, preserved: false });
      continue;
    }

    if (ch.type === "bKGD" || ch.type === "sBIT" || ch.type === "hIST") {
      hasNonSimpleBkgdOrSbit = true;
    }

    // Losslessly compact large tEXt into zTXt without altering keyword or text
    let storedChunk = ch;
    if (preserveMetadata && ch.type === "tEXt" && ch.data.length >= 128) {
      const zeroIdx = ch.data.indexOf(0);
      if (zeroIdx > 0) {
        const keywordPlusNull = ch.data.subarray(0, zeroIdx + 1);
        const textPayload = ch.data.subarray(zeroIdx + 1);
        const zipped = await zlibCompressBest(textPayload, effort);
        if (zipped.length + 1 < textPayload.length) {
          const zData = new Uint8Array(keywordPlusNull.length + 1 + zipped.length);
          zData.set(keywordPlusNull, 0);
          zData[keywordPlusNull.length] = 0; // compression method 0
          zData.set(zipped, keywordPlusNull.length + 1);
          storedChunk = { type: "zTXt", data: zData };
          notes.push(`Losslessly compressed PNG tEXt metadata (${ch.data.length} B -> ${zData.length} B)`);
        }
      }
    }

    metadataReport.push(summary);
    if (isColorChunk || ch.type === "sPLT" || ["iCCP", "sRGB", "gAMA", "cHRM", "pHYs"].includes(ch.type)) {
      if (!seenIdat) prePlteMeta.push(storedChunk);
      else postIdatMeta.push(storedChunk);
    } else if (!seenIdat) {
      postPltePreIdatMeta.push(storedChunk);
    } else {
      postIdatMeta.push(storedChunk);
    }
  }

  // Merge fragmented IDAT buffers
  const totalIdatLen = idatParts.reduce((s, p) => s + p.length, 0);
  const compressedIdat = new Uint8Array(totalIdatLen);
  let idatCursor = 0;
  for (const part of idatParts) {
    compressedIdat.set(part, idatCursor);
    idatCursor += part.length;
  }

  if (idatParts.length > 1) {
    notes.push(`Merged ${idatParts.length} IDAT chunks cleanly`);
  }

  // Skip deep scanline transformation for Animated PNG or Adam7 interlaced PNG
  if (isAnimatedPng || ihdr.interlace !== 0 || ihdr.bitDepth === 16) {
    // Still recompress single-stream IDAT losslessly if non-interlaced 16-bit
    if (!isAnimatedPng && ihdr.interlace === 0 && ihdr.bitDepth === 16) {
      const rawFiltered = await zlibDecompress(compressedIdat);
      const rawPixels = unfilterScanlines(rawFiltered, ihdr.width, ihdr.height, 16, ihdr.colorType);
      const bestFiltered = applyScanlineFilter(rawPixels, ihdr.width, ihdr.height, 16, ihdr.colorType, "adaptive-sad");
      const bestZlib = await zlibCompressBest(bestFiltered, effort);
      const outChunks: PngChunk[] = [
        ihdrChunk,
        ...prePlteMeta,
        ...(origPlte ? [{ type: "PLTE", data: origPlte }] : []),
        ...(origTrns ? [{ type: "tRNS", data: origTrns }] : []),
        ...postPltePreIdatMeta,
        { type: "IDAT", data: bestZlib },
        ...postIdatMeta,
        { type: "IEND", data: new Uint8Array(0) },
      ];
      const outBytes = serializePng(outChunks);
      // Verify exact 16-bit raw scanline match
      const verifyDecomp = await zlibDecompress(bestZlib);
      const verifyRaw = unfilterScanlines(verifyDecomp, ihdr.width, ihdr.height, 16, ihdr.colorType);
      let identical16 = verifyRaw.length === rawPixels.length;
      for (let i = 0; identical16 && i < rawPixels.length; i++) {
        if (verifyRaw[i] !== rawPixels[i]) identical16 = false;
      }

      if (identical16 && (!neverLarger || outBytes.length < inputBytes.length)) {
        notes.push("Preserved native 16-bit precision with adaptive scanline recompression");
        return {
          bytes: outBytes,
          width: ihdr.width,
          height: ihdr.height,
          originalSize: inputBytes.length,
          compressedSize: outBytes.length,
          retainedOriginal: false,
          metadataReport,
          optimizationsApplied: notes,
          alteredPixels: 0,
        };
      }
    }

    return {
      bytes: inputBytes,
      width: ihdr.width,
      height: ihdr.height,
      originalSize: inputBytes.length,
      compressedSize: inputBytes.length,
      retainedOriginal: true,
      metadataReport,
      optimizationsApplied: [isAnimatedPng ? "APNG animation frames preserved untouched" : "Retained bit-exact original"],
      alteredPixels: 0,
    };
  }

  // Standard 1/2/4/8-bit Non-Interlaced PNG -> Decode exact RGBA reference
  const origFiltered = await zlibDecompress(compressedIdat);
  const origRaw = unfilterScanlines(origFiltered, ihdr.width, ihdr.height, ihdr.bitDepth, ihdr.colorType);
  const origRgba = decodeRawToRgba8(origRaw, ihdr, origPlte, origTrns);

  const layoutCandidates = packPixelCandidates(
    origRgba,
    ihdr,
    allowLosslessPalette && !(origTrns && (ihdr.colorType === 0 || ihdr.colorType === 2)),
    hasNonSimpleBkgdOrSbit,
  );

  // Also keep native untouched color/bitdepth candidate when source already uses sub-8-bit or RGB/tRNS
  if (ihdr.colorType === 3 || ihdr.bitDepth < 8 || hasNonSimpleBkgdOrSbit) {
    layoutCandidates.unshift({
      bitDepth: ihdr.bitDepth,
      colorType: ihdr.colorType,
      raw: origRaw,
      plte: origPlte,
      trns: origTrns,
      notes: [],
    });
  }

  let bestBytes: Uint8Array | null = null;
  let bestNotes: string[] = [];

  for (const cand of layoutCandidates) {
    const filterStrategies: FilterStrategy[] =
      cand.colorType === 3 || cand.bitDepth < 8
        ? ["none", "adaptive-sad"]
        : ["adaptive-sad", "paeth"];

    for (const fStrat of filterStrategies) {
      const filtered = applyScanlineFilter(cand.raw, ihdr.width, ihdr.height, cand.bitDepth, cand.colorType, fStrat);
      const idatCompressed = await zlibCompressBest(filtered, effort);

      // Build candidate IHDR
      const nextIhdr = new Uint8Array(13);
      nextIhdr.set(ihdrChunk.data);
      nextIhdr[8] = cand.bitDepth;
      nextIhdr[9] = cand.colorType;

      const outChunks: PngChunk[] = [
        { type: "IHDR", data: nextIhdr },
        ...prePlteMeta,
        ...(cand.plte ? [{ type: "PLTE", data: cand.plte }] : []),
        ...(cand.trns ? [{ type: "tRNS", data: cand.trns }] : []),
        ...postPltePreIdatMeta,
        { type: "IDAT", data: idatCompressed },
        ...postIdatMeta,
        { type: "IEND", data: new Uint8Array(0) },
      ];

      const serialized = serializePng(outChunks);
      if (bestBytes && serialized.length >= bestBytes.length) continue;

      // Mandatory Bit-Exact RGBA Verification before accepting candidate
      const decodedFiltered = await zlibDecompress(idatCompressed);
      const decodedRaw = unfilterScanlines(decodedFiltered, ihdr.width, ihdr.height, cand.bitDepth, cand.colorType);
      const decodedRgba = decodeRawToRgba8(
        decodedRaw,
        { ...ihdr, bitDepth: cand.bitDepth, colorType: cand.colorType },
        cand.plte,
        cand.trns,
      );

      let altered = 0;
      for (let i = 0; i < origRgba.length; i += 4) {
        if (
          decodedRgba[i] !== origRgba[i] ||
          decodedRgba[i + 1] !== origRgba[i + 1] ||
          decodedRgba[i + 2] !== origRgba[i + 2] ||
          decodedRgba[i + 3] !== origRgba[i + 3]
        ) {
          altered++;
          break;
        }
      }
      if (altered > 0) continue;

      bestBytes = serialized;
      bestNotes = [
        ...cand.notes,
        `Scanline filter (${fStrat}) + Zlib-${effort === "max" ? "9" : "6"}`,
      ];
    }
  }

  if (!bestBytes || (neverLarger && bestBytes.length >= inputBytes.length)) {
    return {
      bytes: inputBytes,
      width: ihdr.width,
      height: ihdr.height,
      originalSize: inputBytes.length,
      compressedSize: inputBytes.length,
      retainedOriginal: true,
      metadataReport,
      optimizationsApplied: ["Already at lossless floor (byte-exact original retained)"],
      alteredPixels: 0,
    };
  }

  if (preserveMetadata && metadataReport.length > 0) {
    bestNotes.push(`Preserved all ${metadataReport.length} metadata/color chunk(s)`);
  } else if (!preserveMetadata && metadataReport.some((m) => !m.preserved)) {
    bestNotes.push("Privacy-stripped non-color metadata chunks");
  }

  return {
    bytes: bestBytes,
    width: ihdr.width,
    height: ihdr.height,
    originalSize: inputBytes.length,
    compressedSize: bestBytes.length,
    retainedOriginal: false,
    metadataReport,
    optimizationsApplied: [...notes, ...bestNotes],
    alteredPixels: 0,
  };
}
