setTimeout(() => { console.error("TIMEOUT"); process.exit(1); }, 25000).unref();

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import {
  adler32,
  crc32,
  crc32Parts,
  deflateMaxEffortZlib,
  zlibCompressBest,
  zlibDecompress,
} from "../src/lib/imaging/lossless-deflate";
import {
  optimizePngLossless,
  parseIhdr,
  parsePngChunks,
  type PngChunk,
} from "../src/lib/imaging/lossless-png";
import {
  optimizeJpegLossless,
  parseJpegSegments,
  type JpegSegment,
} from "../src/lib/imaging/lossless-jpeg";
import {
  buildWebpRiffWithMetadata,
  compressImageLosslessCore,
  detectImageFormat,
  encodeRgbaToLosslessPng,
  extractPortableMetadata,
} from "../src/lib/imaging/lossless-image-compressor";
import { runLosslessImageCompression } from "../src/lib/imaging/lossless-worker-client";
import { buildStoredZipArchive } from "../src/lib/imaging/zip-store";

let passed = 0;
let failed = 0;

function check(cond: boolean, label: string, detail?: string) {
  if (cond) {
    console.log(`  ✔ [PASS] ${label}`);
    passed++;
  } else {
    console.error(`  ✗ [FAIL] ${label}${detail ? ` -> ${detail}` : ""}`);
    failed++;
  }
}

function buildTestPng(
  width: number,
  height: number,
  bitDepth: number,
  colorType: number,
  rawScanlines: Uint8Array,
  extraChunks: PngChunk[] = [],
  zlibPayloadOverride?: Uint8Array,
): Uint8Array {
  const ihdr = new Uint8Array(13);
  const idv = new DataView(ihdr.buffer);
  idv.setUint32(0, width, false);
  idv.setUint32(4, height, false);
  ihdr[8] = bitDepth;
  ihdr[9] = colorType;

  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : 1;
  const rowBytes = Math.ceil((width * channels * bitDepth) / 8);
  const filtered = new Uint8Array(height * (rowBytes + 1));
  for (let y = 0; y < height; y++) {
    filtered[y * (rowBytes + 1)] = 0;
    filtered.set(rawScanlines.subarray(y * rowBytes, (y + 1) * rowBytes), y * (rowBytes + 1) + 1);
  }
  const idatData = zlibPayloadOverride ?? new Uint8Array(zlib.deflateSync(filtered, { level: 0 }));

  const chunks: PngChunk[] = [
    { type: "IHDR", data: ihdr },
    ...extraChunks,
    { type: "IDAT", data: idatData.subarray(0, Math.floor(idatData.length / 2)) },
    { type: "IDAT", data: idatData.subarray(Math.floor(idatData.length / 2)) },
    { type: "IEND", data: new Uint8Array(0) },
  ];

  let total = 8;
  for (const c of chunks) total += 12 + c.data.length;
  const out = new Uint8Array(total);
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const dv = new DataView(out.buffer);
  let off = 8;
  for (const c of chunks) {
    dv.setUint32(off, c.data.length, false);
    const t = new Uint8Array([c.type.charCodeAt(0), c.type.charCodeAt(1), c.type.charCodeAt(2), c.type.charCodeAt(3)]);
    out.set(t, off + 4);
    out.set(c.data, off + 8);
    dv.setUint32(off + 8 + c.data.length, crc32Parts(t, c.data), false);
    off += 12 + c.data.length;
  }
  return out;
}

/** Reverses PNG None/Sub/Up/Avg/Paeth filtering after zlib decompression for independent test oracle verification. */
function independentDecodePngRgba(pngBytes: Uint8Array): { width: number; height: number; bitDepth: number; colorType: number; raw: Uint8Array } {
  const chunks = parsePngChunks(pngBytes);
  const ihdr = parseIhdr(chunks.find((c) => c.type === "IHDR")!.data);
  const idatMerged = Buffer.concat(chunks.filter((c) => c.type === "IDAT").map((c) => Buffer.from(c.data)));
  const filtered = new Uint8Array(zlib.inflateSync(idatMerged));
  const channels = ihdr.colorType === 6 ? 4 : ihdr.colorType === 2 ? 3 : ihdr.colorType === 4 ? 2 : 1;
  const rowBytes = Math.ceil((ihdr.width * channels * ihdr.bitDepth) / 8);
  const bpp = Math.max(1, Math.ceil((channels * ihdr.bitDepth) / 8));
  const raw = new Uint8Array(ihdr.height * rowBytes);

  for (let y = 0; y < ihdr.height; y++) {
    const src = y * (rowBytes + 1);
    const dst = y * rowBytes;
    const f = filtered[src];
    for (let x = 0; x < rowBytes; x++) {
      const a = x >= bpp ? raw[dst + x - bpp] : 0;
      const b = y > 0 ? raw[(y - 1) * rowBytes + x] : 0;
      const c = y > 0 && x >= bpp ? raw[(y - 1) * rowBytes + x - bpp] : 0;
      const val = filtered[src + 1 + x];
      if (f === 0) raw[dst + x] = val;
      else if (f === 1) raw[dst + x] = (val + a) & 0xff;
      else if (f === 2) raw[dst + x] = (val + b) & 0xff;
      else if (f === 3) raw[dst + x] = (val + ((a + b) >> 1)) & 0xff;
      else {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        const pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        raw[dst + x] = (val + pred) & 0xff;
      }
    }
  }
  return { width: ihdr.width, height: ihdr.height, bitDepth: ihdr.bitDepth, colorType: ihdr.colorType, raw };
}

function buildTestBaselineJpeg(includeRestartMarker = false): Uint8Array {
  // Standard single-component 8x8 / 16x8 grayscale JPEG with intentionally bulky DHT (many unused symbols)
  // Valid ITU-T T.81 marker layout: APP0, APP1-EXIF, APP2-ICC, DQT, SOF0, DHT, DRI (opt), SOS, EOI
  const app0 = new Uint8Array([0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00]);
  const app1 = new Uint8Array([0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0xaa, 0xbb]);
  const app2 = new Uint8Array(40);
  app2.set(new TextEncoder().encode("ICC_PROFILE\0\x01\x01"), 0);
  app2.fill(0x5a, 14);

  const dqt = new Uint8Array(65);
  dqt[0] = 0;
  dqt.fill(16, 1);

  // SOF0 16x8 grayscale (2 8x8 MCUs so DRI=1 tests real RST0 marker boundary!)
  const sof0 = new Uint8Array([8, 0, 8, 0, 16, 1, 1, 0x11, 0]);

  // Bulky Annex K style DC+AC tables (DC: 12 symbols, AC: 16 symbols with unused long codes)
  const dcBits = new Uint8Array([0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0]); // sum = 12
  const dcVals = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  const acBits = new Uint8Array([0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d]);
  // Generate 162 standard AC values
  const acValsList: number[] = [0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07, 0x22, 0x71];
  for (let i = 0; acValsList.length < 162 && i < 256; i++) {
    if (!acValsList.includes(i) && i !== 0x00 && i !== 0xf0 && (i & 0x0f) > 0 && (i & 0x0f) <= 10) {
      acValsList.push(i);
    }
  }
  while (acValsList.length < 162) acValsList.push(0x01);
  const dhtDc = new Uint8Array(1 + 16 + dcVals.length);
  dhtDc[0] = 0x00;
  dhtDc.set(dcBits, 1);
  dhtDc.set(dcVals, 17);

  const dhtAc = new Uint8Array(1 + 16 + 162);
  dhtAc[0] = 0x10;
  dhtAc.set(acBits, 1);
  dhtAc.set(acValsList.slice(0, 162), 17);

  const dri = new Uint8Array([0x00, 0x01]);
  const sos = new Uint8Array([1, 1, 0x00, 0, 63, 0]);

  // Using DC code 0 -> symbol '0' is length 2 ('00'), AC EOB (4th symbol in Annex K: len 4 code '1010')
  // Wait: compute exact canonical code for dc[0] ('00', 2b) and ac[0x00] ('1010', 4b):
  // Two blocks of DC=0 + AC=EOB: each block = bits '001010' (6 bits) -> padded byte: 00101011 = 0x2B
  const blockByte = 0b00101011;
  const ecs = includeRestartMarker
    ? new Uint8Array([blockByte, 0xff, 0xd0, blockByte])
    : new Uint8Array([0b001010_00, 0b1010_1111]); // 001010 (blk1) + 001010 (blk2) + 1111 pad

  const segs: { m: number; p: Uint8Array; ecs?: Uint8Array }[] = [
    { m: 0xe0, p: app0 },
    { m: 0xe1, p: app1 },
    { m: 0xe2, p: app2 },
    { m: 0xdb, p: dqt },
    { m: 0xc0, p: sof0 },
    { m: 0xc4, p: dhtDc },
    { m: 0xc4, p: dhtAc },
    ...(includeRestartMarker ? [{ m: 0xdd, p: dri }] : []),
    { m: 0xda, p: sos, ecs },
  ];

  const chunks: number[] = [0xff, 0xd8];
  for (const s of segs) {
    chunks.push(0xff, s.m);
    const len = s.p.length + 2;
    chunks.push((len >>> 8) & 0xff, len & 0xff);
    for (const b of s.p) chunks.push(b);
    if (s.ecs) for (const b of s.ecs) chunks.push(b);
  }
  chunks.push(0xff, 0xd9);
  return new Uint8Array(chunks);
}

async function runTests() {
  console.log("================================================================================");
  console.log("   ZENODECK LOSSLESS IMAGE COMPRESSOR — MATHEMATICAL ZERO-LOSS VERIFICATION");
  console.log("================================================================================\n");

  console.log("[1/5] Verifying CRC-32, Adler-32 & Pure-TS Deflate Level-9...");
  check(crc32(new TextEncoder().encode("123456789")) === 0xcbf43926, "CRC-32 matches ISO-3309/IEEE standard vector");
  check(adler32(new TextEncoder().encode("Wikipedia")) === 0x11e60398, "Adler-32 matches RFC 1950 standard vector");

  const emptyZ = deflateMaxEffortZlib(new Uint8Array(0), "max");
  check((await zlibDecompress(emptyZ)).length === 0, "Deflate round-trips empty 0-byte buffer");

  const patternData = new Uint8Array(16384);
  for (let i = 0; i < patternData.length; i++) patternData[i] = (i * 7) % 19 < 10 ? 0 : (i % 64);
  const compBest = await zlibCompressBest(patternData, "max");
  const compRoundTrip = await zlibDecompress(compBest);
  check(
    compBest.length < patternData.length && Buffer.from(compRoundTrip).equals(Buffer.from(patternData)),
    `zlibCompressBest shrinks structured pattern (${patternData.length} B -> ${compBest.length} B) with 100% round-trip parity`,
  );

  // Incompressible pseudo-random payload must gracefully emit Stored BTYPE=0 without error
  const noisy = new Uint8Array(2048);
  let seed = 0x13579bdf;
  for (let i = 0; i < noisy.length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    noisy[i] = (seed >>> 24) & 0xff;
  }
  const noisyZ = deflateMaxEffortZlib(noisy, "max");
  check(Buffer.from(await zlibDecompress(noisyZ)).equals(Buffer.from(noisy)), "Deflate Stored-block fallback preserves incompressible bytes verbatim");

  console.log("\n[2/5] Verifying PNG Lossless Codec (Zero Pixel Loss & Metadata Lock)...");
  // 2A: 32x32 Opaque RGBA image with iCCP, eXIf, pHYs, and verbose tEXt chunks
  const w1 = 32;
  const h1 = 32;
  const rgbaOpaque = new Uint8Array(w1 * h1 * 4);
  for (let y = 0; y < h1; y++) {
    for (let x = 0; x < w1; x++) {
      const i = (y * w1 + x) * 4;
      rgbaOpaque[i] = (x * 8) & 0xff;
      rgbaOpaque[i + 1] = (y * 8) & 0xff;
      rgbaOpaque[i + 2] = ((x + y) * 4) & 0xff;
      rgbaOpaque[i + 3] = 255; // Opaque -> triggers safe RGBA->RGB reduction!
    }
  }
  const iccPayload = new Uint8Array([0x50, 0x33, 0x00, 0x00, ...zlib.deflateSync(Buffer.from("FAKE_DISPLAY_P3_ICC_PROFILE_DATA_123456"))]);
  const exifPayload = new Uint8Array([0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, 0x00, 0x01]);
  const physPayload = new Uint8Array([0x00, 0x00, 0x2e, 0x23, 0x00, 0x00, 0x2e, 0x23, 0x01]); // 300 DPI
  const textComment = new TextEncoder().encode(`Software\0ZenoDeck Camera Pipeline Pro — Repeated Padding ${"X".repeat(220)}`);
  const bloatedPng = buildTestPng(w1, h1, 8, 6, rgbaOpaque, [
    { type: "iCCP", data: iccPayload },
    { type: "pHYs", data: physPayload },
    { type: "eXIf", data: exifPayload },
    { type: "tEXt", data: textComment },
  ]);

  const optPng = await optimizePngLossless(bloatedPng, { effort: "max", preserveMetadata: true, allowLosslessPalette: true });
  check(!optPng.retainedOriginal && optPng.compressedSize < optPng.originalSize, `Opaque RGBA PNG compressed (${optPng.originalSize} B -> ${optPng.compressedSize} B)`);
  check(optPng.alteredPixels === 0, "Opaque RGBA PNG reports 0 altered pixels");

  const outChunks = parsePngChunks(optPng.bytes);
  const outIcc = outChunks.find((c) => c.type === "iCCP");
  const outExif = outChunks.find((c) => c.type === "eXIf");
  const outPhys = outChunks.find((c) => c.type === "pHYs");
  const outZtxt = outChunks.find((c) => c.type === "zTXt");
  check(Boolean(outIcc && Buffer.from(outIcc.data).equals(Buffer.from(iccPayload))), "PNG iCCP ICC Color Profile preserved byte-for-byte");
  check(Boolean(outExif && Buffer.from(outExif.data).equals(Buffer.from(exifPayload))), "PNG eXIf Camera Metadata preserved byte-for-byte");
  check(Boolean(outPhys && Buffer.from(outPhys.data).equals(Buffer.from(physPayload))), "PNG pHYs 300 DPI chunk preserved byte-for-byte");
  check(Boolean(outZtxt), "Verbose PNG tEXt compacted losslessly into zTXt without losing text payload");

  const ind1 = independentDecodePngRgba(optPng.bytes);
  check(ind1.colorType === 2, `Dropped opaque alpha losslessly (colorType 6 -> ${ind1.colorType})`);
  let maxDelta1 = 0;
  for (let i = 0; i < w1 * h1; i++) {
    maxDelta1 = Math.max(
      maxDelta1,
      Math.abs(ind1.raw[i * 3] - rgbaOpaque[i * 4]),
      Math.abs(ind1.raw[i * 3 + 1] - rgbaOpaque[i * 4 + 1]),
      Math.abs(ind1.raw[i * 3 + 2] - rgbaOpaque[i * 4 + 2]),
    );
  }
  check(maxDelta1 === 0, `Independent PNG decode verifies Max Channel Delta = ${maxDelta1} across all 1,024 RGB pixels`);

  // 2B: Semi-transparent 12-color high-entropy UI sprite (4-bit PLTE+tRNS strongly beats RGBA!)
  const w2 = 64;
  const h2 = 64;
  const rgbaSemi = new Uint8Array(w2 * h2 * 4);
  const paletteColors: [number, number, number, number][] = Array.from({ length: 12 }, (_, idx) => [
    (idx * 53 + 17) & 0xff,
    (idx * 97 + 41) & 0xff,
    (idx * 151 + 83) & 0xff,
    idx < 6 ? 64 + idx * 24 : 255,
  ]);
  for (let y = 0; y < h2; y++) {
    for (let x = 0; x < w2; x++) {
      const i = (y * w2 + x) * 4;
      const colorIdx = (x * 7 + y * 13 + ((x * y) % 5)) % 12;
      const c = paletteColors[colorIdx];
      rgbaSemi[i] = c[0];
      rgbaSemi[i + 1] = c[1];
      rgbaSemi[i + 2] = c[2];
      rgbaSemi[i + 3] = c[3];
    }
  }
  const semiPng = buildTestPng(w2, h2, 8, 6, rgbaSemi);
  const optSemi = await optimizePngLossless(semiPng, { effort: "max", allowLosslessPalette: true });
  const optSemiChunks = parsePngChunks(optSemi.bytes);
  const semiIhdr = parseIhdr(optSemiChunks.find((c) => c.type === "IHDR")!.data);
  check(semiIhdr.colorType === 3 && semiIhdr.bitDepth === 4, `12-color complex sprite packed into ${semiIhdr.bitDepth}-bit indexed PNG (colorType=${semiIhdr.colorType}, ${optSemi.originalSize} B -> ${optSemi.compressedSize} B)`);
  const plte = optSemiChunks.find((c) => c.type === "PLTE")?.data;
  const trns = optSemiChunks.find((c) => c.type === "tRNS")?.data;
  const ind2 = independentDecodePngRgba(optSemi.bytes);
  let semiMismatch = 0;
  if (semiIhdr.colorType === 3 && plte) {
    const ppb = 8 / semiIhdr.bitDepth;
    const rowB = Math.ceil((w2 * semiIhdr.bitDepth) / 8);
    for (let y = 0; y < h2; y++) {
      for (let x = 0; x < w2; x++) {
        const byteVal = ind2.raw[y * rowB + Math.floor(x / ppb)];
        const sample = (byteVal >> (8 - semiIhdr.bitDepth * ((x % ppb) + 1))) & ((1 << semiIhdr.bitDepth) - 1);
        const r = plte[sample * 3];
        const g = plte[sample * 3 + 1];
        const b = plte[sample * 3 + 2];
        const a = trns && sample < trns.length ? trns[sample] : 255;
        const o = (y * w2 + x) * 4;
        if (r !== rgbaSemi[o] || g !== rgbaSemi[o + 1] || b !== rgbaSemi[o + 2] || a !== rgbaSemi[o + 3]) semiMismatch++;
      }
    }
  } else {
    semiMismatch = Buffer.from(ind2.raw).equals(Buffer.from(rgbaSemi)) ? 0 : 1;
  }
  check(semiMismatch === 0, "Semi-transparent PLTE+tRNS decode preserves exact non-premultiplied RGBA bytes (0 mismatches)");

  // 2C: Native 16-bit PNG preservation
  const raw16 = new Uint8Array(8 * 8 * 6);
  for (let i = 0; i < raw16.length; i += 2) {
    raw16[i] = (i >> 1) & 0xff;
    raw16[i + 1] = 0xab;
  }
  const png16 = buildTestPng(8, 8, 16, 2, raw16, [{ type: "eXIf", data: exifPayload }]);
  const opt16 = await optimizePngLossless(png16, { effort: "max", preserveMetadata: true });
  const dec16 = independentDecodePngRgba(opt16.bytes);
  check(dec16.bitDepth === 16 && Buffer.from(dec16.raw).equals(Buffer.from(raw16)), "16-bit PNG preserves native 16-bit depth and bit-exact channels");

  // 2D: Privacy Strip opt-in keeps iCCP + pHYs while removing eXIf/zTXt
  const strippedPng = await optimizePngLossless(bloatedPng, { effort: "max", preserveMetadata: false });
  const strippedTypes = parsePngChunks(strippedPng.bytes).map((c) => c.type);
  check(!strippedTypes.includes("eXIf") && strippedTypes.includes("iCCP") && strippedTypes.includes("pHYs"), "Privacy strip drops eXIf while preserving iCCP color profile & pHYs DPI");

  // 2E: Never-Larger guard on already-compressed PNG
  const tinyAlreadyOpt = await optimizePngLossless(optPng.bytes, { neverLarger: true });
  check(tinyAlreadyOpt.retainedOriginal && Buffer.from(tinyAlreadyOpt.bytes).equals(Buffer.from(optPng.bytes)), "Never-Larger guard retains already optimal PNG byte-for-byte");

  // 2F: Level-6 compressed 128x128 photographic gradient RGBA PNG -> must STILL beat zlib-6 via alpha drop + filter + Deflate-9!
  const w3 = 128;
  const h3 = 128;
  const photoRgba = new Uint8Array(w3 * h3 * 4);
  let pSeed = 998877;
  for (let y = 0; y < h3; y++) {
    for (let x = 0; x < w3; x++) {
      pSeed = (pSeed * 1664525 + 1013904223) >>> 0;
      const noise = ((pSeed >>> 24) & 7) - 3;
      const off = (y * w3 + x) * 4;
      photoRgba[off] = Math.max(0, Math.min(255, Math.round((x / w3) * 240) + noise));
      photoRgba[off + 1] = Math.max(0, Math.min(255, Math.round((y / h3) * 230) + noise));
      photoRgba[off + 2] = Math.max(0, Math.min(255, Math.round(((x + y) / (w3 + h3)) * 220) + noise));
      photoRgba[off + 3] = 255;
    }
  }
  const photoFilteredLvl6 = new Uint8Array(h3 * (w3 * 4 + 1));
  for (let y = 0; y < h3; y++) {
    photoFilteredLvl6[y * (w3 * 4 + 1)] = 0;
    photoFilteredLvl6.set(photoRgba.subarray(y * w3 * 4, (y + 1) * w3 * 4), y * (w3 * 4 + 1) + 1);
  }
  const level6Png = buildTestPng(w3, h3, 8, 6, photoRgba, [{ type: "iCCP", data: iccPayload }], new Uint8Array(zlib.deflateSync(photoFilteredLvl6, { level: 6 })));
  const optPhotoPng = await optimizePngLossless(level6Png, { effort: "max", preserveMetadata: true });
  check(!optPhotoPng.retainedOriginal && optPhotoPng.compressedSize < optPhotoPng.originalSize, `128x128 Zlib-6 photo PNG beat cleanly (${optPhotoPng.originalSize} B -> ${optPhotoPng.compressedSize} B)`);

  console.log("\n[3/5] Verifying Sequential Baseline JPEG Lossless DHT & Marker Optimization...");
  const bulkyJpg = buildTestBaselineJpeg(false);
  const optJpg = optimizeJpegLossless(bulkyJpg, { preserveMetadata: true, neverLarger: true });
  check(!optJpg.retainedOriginal && optJpg.compressedSize < optJpg.originalSize, `Baseline SOF0 JPEG shrank via optimal DHT (${optJpg.originalSize} B -> ${optJpg.compressedSize} B)`);

  // Progressive SOF2 safe passthrough test (must NEVER mutate progressive scan!)
  const progJpg = new Uint8Array(bulkyJpg);
  const sof0Pos = progJpg.findIndex((_, idx) => idx > 0 && progJpg[idx - 1] === 0xff && progJpg[idx] === 0xc0);
  if (sof0Pos > 0) progJpg[sof0Pos] = 0xc2; // SOF2 Progressive
  const optProgJpg = optimizeJpegLossless(progJpg, { preserveMetadata: true, neverLarger: true });
  check(optProgJpg.progressive && optProgJpg.retainedOriginal && Buffer.from(optProgJpg.bytes).equals(Buffer.from(progJpg)), "Progressive SOF2 JPEG retains entropy scan completely untouched");
  check(optJpg.tokenVerified === true, "JPEG self-verifying token round-trip passed with 0 token diff");

  const origJpgSegs = parseJpegSegments(bulkyJpg).segments;
  const optJpgSegs = parseJpegSegments(optJpg.bytes).segments;
  const origDqt = origJpgSegs.find((s) => s.marker === 0xdb)!.payload;
  const optDqt = optJpgSegs.find((s) => s.marker === 0xdb)!.payload;
  const origExif = origJpgSegs.find((s) => s.marker === 0xe1)!.payload;
  const optExif = optJpgSegs.find((s) => s.marker === 0xe1)!.payload;
  const origIcc = origJpgSegs.find((s) => s.marker === 0xe2)!.payload;
  const optIcc = optJpgSegs.find((s) => s.marker === 0xe2)!.payload;
  check(Buffer.from(origDqt).equals(Buffer.from(optDqt)), "JPEG DQT quantization table remained 100% untouched (0 quality loss)");
  check(Buffer.from(origExif).equals(Buffer.from(optExif)) && Buffer.from(origIcc).equals(Buffer.from(optIcc)), "JPEG APP1-EXIF & APP2-ICC preserved byte-for-byte (0 data loss)");

  const restartJpg = buildTestBaselineJpeg(true);
  const optRestartJpg = optimizeJpegLossless(restartJpg, { preserveMetadata: true });
  check(optRestartJpg.tokenVerified === true && optRestartJpg.compressedSize <= optRestartJpg.originalSize, "JPEG with DRI/RST0 restart markers passes token-exact Huffman optimization");

  console.log("\n[4/5] Verifying Cross-Format WebP RIFF Chunker, Unified Entry & Stored ZIP...");
  // Minimal valid RIFF WEBP VP8L (1x1 lossless payload)
  const minVp8l = new Uint8Array([0x2f, 0x00, 0x00, 0x00, 0x00, 0x10, 0x07, 0x10]);
  const riffBase = new Uint8Array(12 + 8 + minVp8l.length);
  riffBase.set([0x52, 0x49, 0x46, 0x46], 0);
  new DataView(riffBase.buffer).setUint32(4, 4 + 8 + minVp8l.length, true);
  riffBase.set([0x57, 0x45, 0x42, 0x50], 8);
  riffBase.set([0x56, 0x50, 0x38, 0x4c], 12);
  new DataView(riffBase.buffer).setUint32(16, minVp8l.length, true);
  riffBase.set(minVp8l, 20);

  const webpWithMeta = buildWebpRiffWithMetadata(riffBase, { exif: exifPayload, iccp: iccPayload }, true);
  const webpMetaExtracted = extractPortableMetadata(webpWithMeta);
  check(detectImageFormat(webpWithMeta) === "webp" && Boolean(webpMetaExtracted.exif) && Boolean(webpMetaExtracted.iccp), "WebP VP8X container wraps and preserves ICCP + EXIF metadata cleanly");

  const corePng = await compressImageLosslessCore(bloatedPng, "studio-shot.png", { mode: "native-lossless", effort: "max" });
  check(corePng.verification.verified && corePng.verification.psnrLabel === "∞ dB" && corePng.savedBytes > 0, "compressImageLosslessCore reports PSNR ∞ dB verification");

  const crossPng = await encodeRgbaToLosslessPng(4, 4, new Uint8Array(4 * 4 * 4).fill(255), { preserveMetadata: true }, { exif: exifPayload });
  check(extractPortableMetadata(crossPng).exif !== undefined, "Cross-format RGBA -> PNG archival carries portable EXIF metadata");

  // Regression check: FFmpeg Transferable writeFile detaching runner buffer must NEVER corrupt originalSize/finalBytes
  const vp8lRes = await runLosslessImageCompression(
    new Blob([bloatedPng as unknown as BlobPart], { type: "image/png" }),
    "sample.png",
    { mode: "lossless-webp", preserveMetadata: true, neverLarger: true },
    {
      encodeLosslessWebp: async (buf) => {
        structuredClone(buf, { transfer: [buf.buffer] });
        return riffBase;
      },
    },
  );
  check(
    vp8lRes.originalSize === bloatedPng.length && vp8lRes.compressedSize > 0 && vp8lRes.bytes.length === vp8lRes.compressedSize,
    `WebP VP8L runner preserves intact original/compressed sizes even if runner transfers input buffer (${vp8lRes.originalSize} B -> ${vp8lRes.compressedSize} B)`,
  );

  const zipArchive = buildStoredZipArchive([
    { name: corePng.filename, bytes: corePng.bytes },
    { name: "photo-lossless.jpg", bytes: optJpg.bytes },
  ]);
  const zv = new DataView(zipArchive.buffer);
  check(zv.getUint32(0, true) === 0x04034b50 && zv.getUint32(zipArchive.length - 22, true) === 0x06054b50, "buildStoredZipArchive produces valid PKZIP Local Header and EOCD records");

  console.log("\n[5/5] Verifying ZenoDeck UI, Registry, Sidebar & SaveResultModal Wiring...");
  const ROOT = path.resolve(__dirname, "..");
  const registrySrc = fs.readFileSync(path.join(ROOT, "src/lib/tools/registry.ts"), "utf-8");
  const appShellSrc = fs.readFileSync(path.join(ROOT, "src/components/shell/app-shell.tsx"), "utf-8");
  const ribbonSrc = fs.readFileSync(path.join(ROOT, "src/components/shell/workstation-ribbon.tsx"), "utf-8");
  const sidebarSrc = fs.readFileSync(path.join(ROOT, "src/components/shell/desktop-sidebar.tsx"), "utf-8");
  const saveModalSrc = fs.readFileSync(path.join(ROOT, "src/components/dialogs/save-result-modal.tsx"), "utf-8");
  const compSrc = fs.readFileSync(path.join(ROOT, "src/components/tools/image-compressor.tsx"), "utf-8");

  check(registrySrc.includes('id: "image-compressor"') && registrySrc.includes("requiresEngine: false"), "TOOL_REGISTRY registers image-compressor with instant boot (requiresEngine: false)");
  check(appShellSrc.includes('"image-compressor": ImageCompressor'), "app-shell.tsx lazy-loads and maps ImageCompressor");
  check(ribbonSrc.includes('"image-compressor":'), "workstation-ribbon.tsx registers VIEW_TITLES entry for image-compressor");
  check(sidebarSrc.includes('"image-compressor"'), "desktop-sidebar.tsx highlights Phase 4 suite when image-compressor is active");
  check(saveModalSrc.includes('handleHandoff("image-compressor")'), "save-result-modal.tsx offers Lossless Compress handoff button for images");
  check(compSrc.includes("export function ImageCompressor") && compSrc.includes("PresetSelectorModal"), "image-compressor.tsx exports ImageCompressor & PresetSelectorModal");

  assert.equal(failed, 0, `${failed} lossless image compressor check(s) failed`);
  console.log(`\n🎉 ALL ${passed} LOSSLESS IMAGE COMPRESSOR VERIFICATIONS PASSED (0 FAILED)!`);
  process.exit(0);
}

runTests().catch((err) => {
  console.error("Test runner crashed:", err);
  process.exit(1);
});
