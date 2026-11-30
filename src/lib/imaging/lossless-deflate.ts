/**
 * Pure TypeScript RFC 1950 (Zlib) / RFC 1951 (Deflate) & IEEE CRC-32 Utilities
 * ============================================================================
 * Zero external dependencies. Runs identically in Web Workers, Chromium/Android
 * WebView, and Node.js. Races native CompressionStream('deflate') against a
 * lazy-matching LZ77 + Package-Merge Dynamic Huffman encoder and self-verifies.
 */

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

/** Computes standard IEEE 802.3 CRC-32 over one or more byte slices. */
export function crc32(data: Uint8Array, initial = 0): number {
  let crc = (initial ^ 0xffffffff) >>> 0;
  for (let i = 0; i < data.length; i++) {
    crc = CRC32_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Computes CRC-32 over chunk type + payload (PNG chunk checksum). */
export function crc32Parts(a: Uint8Array, b: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < a.length; i++) {
    crc = CRC32_TABLE[(crc ^ a[i]) & 0xff] ^ (crc >>> 8);
  }
  for (let i = 0; i < b.length; i++) {
    crc = CRC32_TABLE[(crc ^ b[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Computes RFC 1950 Adler-32 checksum cleanly without 32-bit signed overflow. */
export function adler32(data: Uint8Array): number {
  let s1 = 1;
  let s2 = 0;
  let i = 0;
  const len = data.length;
  while (i < len) {
    const chunkEnd = Math.min(i + 2048, len);
    for (; i < chunkEnd; i++) {
      s1 += data[i];
      s2 += s1;
    }
    s1 %= 65521;
    s2 %= 65521;
  }
  return ((s2 * 65536) + s1) >>> 0;
}

async function runStreamTransform(
  input: Uint8Array,
  stream: ReadableWritablePair<Uint8Array, BufferSource>,
): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  const writePromise = (async () => {
    const copy = new Uint8Array(input.byteLength);
    copy.set(input);
    await writer.write(copy);
    await writer.close();
  })();

  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value && value.byteLength > 0) {
      chunks.push(value);
      total += value.byteLength;
    }
  }
  await writePromise;

  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

/** Decompresses an RFC 1950 zlib stream using native DecompressionStream. */
export async function zlibDecompress(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== "undefined") {
    try {
      return await runStreamTransform(
        compressed,
        new DecompressionStream("deflate") as unknown as ReadableWritablePair<Uint8Array, BufferSource>,
      );
    } catch {
      // Fall back to pure-TS inflater on edge streams / environments
      return inflateZlibFallback(compressed);
    }
  }
  return inflateZlibFallback(compressed);
}

/** Compresses using native Chromium/Node CompressionStream('deflate'). */
export async function zlibCompressNative(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === "undefined") return null;
  try {
    return await runStreamTransform(
      data,
      new CompressionStream("deflate") as unknown as ReadableWritablePair<Uint8Array, BufferSource>,
    );
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Pure-TS RFC 1951 Length-Limited Huffman & LZ77 Max-Effort Encoder  */
/* ------------------------------------------------------------------ */

const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

const LENGTH_BASE = new Uint16Array([
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31,
  35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258,
]);
const LENGTH_EXTRA = new Uint8Array([
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2,
  3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
]);

const DIST_BASE = new Uint16Array([
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193,
  257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577,
]);
const DIST_EXTRA = new Uint8Array([
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6,
  7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13,
]);

// Lookup tables computed once
const LENGTH_CODE_LUT = new Uint16Array(259);
for (let codeIdx = 0; codeIdx < LENGTH_BASE.length; codeIdx++) {
  const start = LENGTH_BASE[codeIdx];
  const end = codeIdx === LENGTH_BASE.length - 1 ? 258 : LENGTH_BASE[codeIdx + 1] - 1;
  for (let len = start; len <= end; len++) {
    LENGTH_CODE_LUT[len] = 257 + codeIdx;
  }
}

function getDistCode(dist: number): number {
  let lo = 0;
  let hi = 29;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (DIST_BASE[mid] <= dist) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * Package-Merge (Katajainen et al.) length-limited optimal prefix code lengths.
 * Guarantees sum(2^-len) <= 1 and max length <= maxBits.
 */
function buildLengthLimitedCodeLengths(freqs: Uint32Array | number[], maxBits: number): Uint8Array {
  const n = freqs.length;
  const lengths = new Uint8Array(n);
  const active: { sym: number; freq: number }[] = [];
  for (let i = 0; i < n; i++) {
    if (freqs[i] > 0) active.push({ sym: i, freq: freqs[i] });
  }
  if (active.length === 0) return lengths;
  if (active.length === 1) {
    lengths[active[0].sym] = 1;
    return lengths;
  }
  if (active.length === 2) {
    lengths[active[0].sym] = 1;
    lengths[active[1].sym] = 1;
    return lengths;
  }

  active.sort((a, b) => a.freq - b.freq || a.sym - b.sym);

  interface PmNode {
    weight: number;
    sym: number; // >= 0 for leaf
    left?: PmNode;
    right?: PmNode;
  }

  let prevPackages: PmNode[] = [];
  for (let bit = 0; bit < maxBits; bit++) {
    const current: PmNode[] = active.map((a) => ({ weight: a.freq, sym: a.sym }));
    for (let i = 0; i + 1 < prevPackages.length; i += 2) {
      current.push({
        weight: prevPackages[i].weight + prevPackages[i + 1].weight,
        sym: -1,
        left: prevPackages[i],
        right: prevPackages[i + 1],
      });
    }
    current.sort((a, b) => a.weight - b.weight);
    prevPackages = current;
  }

  const needed = 2 * active.length - 2;
  const chosen = prevPackages.slice(0, needed);
  const stack: PmNode[] = [...chosen];
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (node.sym >= 0) {
      lengths[node.sym] += 1;
    } else {
      if (node.left) stack.push(node.left);
      if (node.right) stack.push(node.right);
    }
  }
  return lengths;
}

function reverseBits(val: number, len: number): number {
  let res = 0;
  for (let i = 0; i < len; i++) {
    res = (res << 1) | ((val >>> i) & 1);
  }
  return res;
}

function buildCanonicalCodes(lengths: Uint8Array): Uint16Array {
  const maxBits = 15;
  const blCount = new Uint16Array(maxBits + 1);
  for (let i = 0; i < lengths.length; i++) {
    if (lengths[i] > 0) blCount[lengths[i]]++;
  }
  const nextCode = new Uint16Array(maxBits + 1);
  let code = 0;
  for (let bits = 1; bits <= maxBits; bits++) {
    code = (code + blCount[bits - 1]) << 1;
    nextCode[bits] = code;
  }
  const codes = new Uint16Array(lengths.length);
  for (let sym = 0; sym < lengths.length; sym++) {
    const len = lengths[sym];
    if (len > 0) {
      codes[sym] = reverseBits(nextCode[len]++, len);
    }
  }
  return codes;
}

class BitWriter {
  private buf: Uint8Array;
  private bytePos = 0;
  private bitBuf = 0;
  private bitCount = 0;

  constructor(initialCapacity: number) {
    this.buf = new Uint8Array(Math.max(256, initialCapacity));
  }

  private ensure(extra: number) {
    if (this.bytePos + extra < this.buf.length) return;
    const grown = new Uint8Array(Math.max(this.buf.length * 2, this.bytePos + extra + 1024));
    grown.set(this.buf);
    this.buf = grown;
  }

  writeBits(value: number, bits: number) {
    this.bitBuf |= (value & ((1 << bits) - 1)) << this.bitCount;
    this.bitCount += bits;
    if (this.bitCount >= 8) {
      this.ensure(8);
      while (this.bitCount >= 8) {
        this.buf[this.bytePos++] = this.bitBuf & 0xff;
        this.bitBuf >>>= 8;
        this.bitCount -= 8;
      }
    }
  }

  alignToByte() {
    if (this.bitCount > 0) {
      this.ensure(1);
      this.buf[this.bytePos++] = this.bitBuf & 0xff;
      this.bitBuf = 0;
      this.bitCount = 0;
    }
  }

  writeByte(b: number) {
    this.alignToByte();
    this.ensure(1);
    this.buf[this.bytePos++] = b & 0xff;
  }

  writeUint16LE(v: number) {
    this.alignToByte();
    this.ensure(2);
    this.buf[this.bytePos++] = v & 0xff;
    this.buf[this.bytePos++] = (v >>> 8) & 0xff;
  }

  writeUint32BE(v: number) {
    this.alignToByte();
    this.ensure(4);
    this.buf[this.bytePos++] = (v >>> 24) & 0xff;
    this.buf[this.bytePos++] = (v >>> 16) & 0xff;
    this.buf[this.bytePos++] = (v >>> 8) & 0xff;
    this.buf[this.bytePos++] = v & 0xff;
  }

  writeBytes(src: Uint8Array, start = 0, len = src.length - start) {
    this.alignToByte();
    this.ensure(len);
    this.buf.set(src.subarray(start, start + len), this.bytePos);
    this.bytePos += len;
  }

  finish(): Uint8Array {
    this.alignToByte();
    return this.buf.subarray(0, this.bytePos);
  }
}

function encodeCodeLengthRle(lengths: Uint8Array, count: number): { syms: number[]; extras: number[]; extraBits: number[] } {
  const syms: number[] = [];
  const extras: number[] = [];
  const extraBits: number[] = [];

  let i = 0;
  while (i < count) {
    const val = lengths[i];
    let run = 1;
    while (i + run < count && lengths[i + run] === val) run++;

    if (val === 0) {
      let rem = run;
      while (rem > 0) {
        if (rem >= 11) {
          const chunk = Math.min(138, rem);
          syms.push(18);
          extras.push(chunk - 11);
          extraBits.push(7);
          rem -= chunk;
        } else if (rem >= 3) {
          const chunk = Math.min(10, rem);
          syms.push(17);
          extras.push(chunk - 3);
          extraBits.push(3);
          rem -= chunk;
        } else {
          for (let k = 0; k < rem; k++) {
            syms.push(0);
            extras.push(0);
            extraBits.push(0);
          }
          rem = 0;
        }
      }
    } else {
      syms.push(val);
      extras.push(0);
      extraBits.push(0);
      let rem = run - 1;
      while (rem > 0) {
        if (rem >= 3) {
          const chunk = Math.min(6, rem);
          syms.push(16);
          extras.push(chunk - 3);
          extraBits.push(2);
          rem -= chunk;
        } else {
          for (let k = 0; k < rem; k++) {
            syms.push(val);
            extras.push(0);
            extraBits.push(0);
          }
          rem = 0;
        }
      }
    }
    i += run;
  }

  return { syms, extras, extraBits };
}

/**
 * Pure TypeScript Zlib Max-Effort Encoder using LZ77 32KB hash chains + lazy
 * matching + Package-Merge canonical dynamic Huffman blocks.
 */
export function deflateMaxEffortZlib(
  data: Uint8Array,
  effort: "balanced" | "max" = "max",
): Uint8Array {
  const len = data.length;
  const writer = new BitWriter(len + 64);

  // Zlib header: CMF=0x78 (Deflate 32K), FLG=0xDA (FLEVEL=3 max compression, check%31===0)
  writer.writeByte(0x78);
  writer.writeByte(0xda);

  if (len === 0) {
    writer.writeBits(1, 1); // BFINAL=1
    writer.writeBits(1, 2); // Fixed Huffman
    writer.writeBits(0, 7); // EOB (256 -> 7 zero bits)
    writer.writeUint32BE(adler32(data));
    return writer.finish();
  }

  const maxChain = effort === "max" ? 192 : 32;
  const goodLen = effort === "max" ? 64 : 16;
  const niceLen = effort === "max" ? 258 : 64;

  // Tokenize entire payload (or 64KB chunks) into LZ77 literals/matches
  const tokenVal = new Uint16Array(len + 1);
  const tokenDist = new Uint16Array(len + 1); // 0 = literal, >0 = length
  let tokenCount = 0;

  const head = new Int32Array(32768).fill(-1);
  const prev = new Int32Array(len).fill(-1);

  const hash3 = (pos: number): number =>
    (((data[pos] << 10) ^ (data[pos + 1] << 5) ^ data[pos + 2]) & 0x7fff) >>> 0;

  const findMatch = (pos: number, prevBestLen: number): { length: number; dist: number } => {
    if (pos + 3 > len) return { length: 0, dist: 0 };
    const h = hash3(pos);
    let cur = head[h];
    head[h] = pos;
    prev[pos] = cur;

    let bestLen = prevBestLen;
    let bestDist = 0;
    let limit = bestLen >= goodLen ? Math.max(4, maxChain >> 2) : maxChain;
    const minPos = Math.max(0, pos - 32768);
    const maxAvail = Math.min(258, len - pos);

    while (cur >= minPos && limit-- > 0) {
      // Quick end-byte filter before byte loop
      if (bestLen < maxAvail && data[cur + bestLen] === data[pos + bestLen] && data[cur] === data[pos]) {
        let mLen = 1;
        while (mLen < maxAvail && data[cur + mLen] === data[pos + mLen]) {
          mLen++;
        }
        if (mLen > bestLen && mLen >= 3) {
          bestLen = mLen;
          bestDist = pos - cur;
          if (bestLen >= niceLen) break;
        }
      }
      cur = prev[cur];
    }
    return { length: bestDist > 0 ? bestLen : 0, dist: bestDist };
  };

  let pos = 0;
  let pendingMatch: { pos: number; length: number; dist: number } | null = null;

  while (pos < len) {
    if (pos + 2 >= len) {
      if (pendingMatch) {
        tokenVal[tokenCount] = data[pendingMatch.pos];
        tokenDist[tokenCount] = 0;
        tokenCount++;
        pendingMatch = null;
      }
      tokenVal[tokenCount] = data[pos];
      tokenDist[tokenCount] = 0;
      tokenCount++;
      pos++;
      continue;
    }

    const cur = findMatch(pos, 2);

    if (pendingMatch) {
      if (cur.length >= pendingMatch.length + 2) {
        // Defer: emit literal at pendingMatch.pos, keep better match at pos
        tokenVal[tokenCount] = data[pendingMatch.pos];
        tokenDist[tokenCount] = 0;
        tokenCount++;
        pendingMatch = { pos, length: cur.length, dist: cur.dist };
        pos++;
      } else {
        // Emit pendingMatch
        tokenVal[tokenCount] = pendingMatch.length;
        tokenDist[tokenCount] = pendingMatch.dist;
        tokenCount++;
        const skipEnd = Math.min(pendingMatch.pos + pendingMatch.length, len - 2);
        // Hash skipped bytes so dictionary stays fresh
        for (let s = pos + 1; s < skipEnd; s++) {
          const h = hash3(s);
          prev[s] = head[h];
          head[h] = s;
        }
        pos = pendingMatch.pos + pendingMatch.length;
        pendingMatch = null;
      }
    } else if (cur.length >= 3) {
      if (cur.length >= goodLen || pos + 1 >= len - 2) {
        tokenVal[tokenCount] = cur.length;
        tokenDist[tokenCount] = cur.dist;
        tokenCount++;
        const skipEnd = Math.min(pos + cur.length, len - 2);
        for (let s = pos + 1; s < skipEnd; s++) {
          const h = hash3(s);
          prev[s] = head[h];
          head[h] = s;
        }
        pos += cur.length;
      } else {
        pendingMatch = { pos, length: cur.length, dist: cur.dist };
        pos++;
      }
    } else {
      tokenVal[tokenCount] = data[pos];
      tokenDist[tokenCount] = 0;
      tokenCount++;
      pos++;
    }
  }

  if (pendingMatch) {
    tokenVal[tokenCount] = pendingMatch.length;
    tokenDist[tokenCount] = pendingMatch.dist;
    tokenCount++;
  }

  // Frequency tables for Dynamic Huffman
  const litFreq = new Uint32Array(286);
  const distFreq = new Uint32Array(30);
  litFreq[256] = 1; // End of block

  for (let i = 0; i < tokenCount; i++) {
    if (tokenDist[i] === 0) {
      litFreq[tokenVal[i]]++;
    } else {
      litFreq[LENGTH_CODE_LUT[tokenVal[i]]]++;
      distFreq[getDistCode(tokenDist[i])]++;
    }
  }

  // Ensure distance table has at least 1 active code (RFC 1951 requirement)
  let hasDist = false;
  for (let i = 0; i < 30; i++) {
    if (distFreq[i] > 0) {
      hasDist = true;
      break;
    }
  }
  if (!hasDist) distFreq[0] = 1;

  const litLengths = buildLengthLimitedCodeLengths(litFreq, 15);
  const distLengths = buildLengthLimitedCodeLengths(distFreq, 15);
  const litCodes = buildCanonicalCodes(litLengths);
  const distCodes = buildCanonicalCodes(distLengths);

  let hlit = 286;
  while (hlit > 257 && litLengths[hlit - 1] === 0) hlit--;
  let hdist = 30;
  while (hdist > 1 && distLengths[hdist - 1] === 0) hdist--;

  const combined = new Uint8Array(hlit + hdist);
  combined.set(litLengths.subarray(0, hlit), 0);
  combined.set(distLengths.subarray(0, hdist), hlit);

  const clRle = encodeCodeLengthRle(combined, hlit + hdist);
  const clFreq = new Uint32Array(19);
  for (const s of clRle.syms) clFreq[s]++;
  const clLengths = buildLengthLimitedCodeLengths(clFreq, 7);
  const clCodes = buildCanonicalCodes(clLengths);

  let hclen = 19;
  while (hclen > 4 && clLengths[CL_ORDER[hclen - 1]] === 0) hclen--;

  // Estimate Dynamic block cost vs Uncompressed Stored block cost (65535-byte split)
  let dynamicBits = 3 + 5 + 5 + 4 + hclen * 3;
  for (let i = 0; i < clRle.syms.length; i++) {
    dynamicBits += clLengths[clRle.syms[i]] + clRle.extraBits[i];
  }
  for (let s = 0; s < 286; s++) dynamicBits += litFreq[s] * litLengths[s];
  for (let s = 257; s < 286; s++) dynamicBits += litFreq[s] * LENGTH_EXTRA[s - 257];
  for (let d = 0; d < 30; d++) dynamicBits += distFreq[d] * (distLengths[d] + DIST_EXTRA[d]);

  const storedBlocks = Math.ceil(len / 65535);
  const storedBytes = len + storedBlocks * 5;
  if (Math.ceil(dynamicBits / 8) >= storedBytes) {
    // Emit stored block(s) when incompressible
    let offset = 0;
    while (offset < len) {
      const blkLen = Math.min(65535, len - offset);
      const isFinal = offset + blkLen >= len ? 1 : 0;
      writer.writeBits(isFinal, 1);
      writer.writeBits(0, 2); // BTYPE = 00 Stored
      writer.writeUint16LE(blkLen);
      writer.writeUint16LE(~blkLen & 0xffff);
      writer.writeBytes(data, offset, blkLen);
      offset += blkLen;
    }
  } else {
    // Emit single final Dynamic Huffman block
    writer.writeBits(1, 1); // BFINAL = 1
    writer.writeBits(2, 2); // BTYPE = 10 Dynamic
    writer.writeBits(hlit - 257, 5);
    writer.writeBits(hdist - 1, 5);
    writer.writeBits(hclen - 4, 4);

    for (let i = 0; i < hclen; i++) {
      writer.writeBits(clLengths[CL_ORDER[i]], 3);
    }
    for (let i = 0; i < clRle.syms.length; i++) {
      const sym = clRle.syms[i];
      writer.writeBits(clCodes[sym], clLengths[sym]);
      if (clRle.extraBits[i] > 0) {
        writer.writeBits(clRle.extras[i], clRle.extraBits[i]);
      }
    }

    for (let i = 0; i < tokenCount; i++) {
      const d = tokenDist[i];
      if (d === 0) {
        const lit = tokenVal[i];
        writer.writeBits(litCodes[lit], litLengths[lit]);
      } else {
        const mLen = tokenVal[i];
        const lSym = LENGTH_CODE_LUT[mLen];
        const lIdx = lSym - 257;
        writer.writeBits(litCodes[lSym], litLengths[lSym]);
        const lExtra = LENGTH_EXTRA[lIdx];
        if (lExtra > 0) {
          writer.writeBits(mLen - LENGTH_BASE[lIdx], lExtra);
        }

        const dSym = getDistCode(d);
        writer.writeBits(distCodes[dSym], distLengths[dSym]);
        const dExtra = DIST_EXTRA[dSym];
        if (dExtra > 0) {
          writer.writeBits(d - DIST_BASE[dSym], dExtra);
        }
      }
    }

    writer.writeBits(litCodes[256], litLengths[256]);
  }

  writer.writeUint32BE(adler32(data));
  return writer.finish();
}

/**
 * Pure-TS fallback RFC 1950/1951 inflater for runtimes lacking DecompressionStream.
 */
function inflateZlibFallback(zlibBytes: Uint8Array): Uint8Array {
  if (zlibBytes.length < 6) throw new Error("Invalid zlib stream");
  let bitPos = 16; // skip 2-byte zlib header
  const totalBits = zlibBytes.length * 8;

  const readBit = (): number => {
    const byteIdx = bitPos >> 3;
    if (byteIdx >= zlibBytes.length) throw new Error("Unexpected EOF in deflate stream");
    const b = (zlibBytes[byteIdx] >> (bitPos & 7)) & 1;
    bitPos++;
    return b;
  };
  const readBits = (n: number): number => {
    let val = 0;
    for (let i = 0; i < n; i++) val |= readBit() << i;
    return val;
  };

  interface HuffTree {
    maxBits: number;
    counts: Int32Array;
    syms: Int32Array;
  }

  const buildDecodeTree = (lengths: Uint8Array): HuffTree => {
    let maxBits = 0;
    for (let i = 0; i < lengths.length; i++) if (lengths[i] > maxBits) maxBits = lengths[i];
    const counts = new Int32Array(maxBits + 1);
    for (let i = 0; i < lengths.length; i++) if (lengths[i] > 0) counts[lengths[i]]++;
    const offsets = new Int32Array(maxBits + 1);
    for (let len = 1; len < maxBits; len++) offsets[len + 1] = offsets[len] + counts[len];
    const syms = new Int32Array(lengths.length);
    for (let sym = 0; sym < lengths.length; sym++) {
      if (lengths[sym] > 0) syms[offsets[lengths[sym]]++] = sym;
    }
    return { maxBits, counts, syms };
  };

  const decodeSym = (tree: HuffTree): number => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len <= tree.maxBits; len++) {
      code |= readBit();
      const count = tree.counts[len];
      if (code - count < first) return tree.syms[index + (code - first)];
      index += count;
      first += count;
      first <<= 1;
      code <<= 1;
    }
    throw new Error("Invalid Huffman code in deflate stream");
  };

  const fixedLit = new Uint8Array(288);
  fixedLit.fill(8, 0, 144);
  fixedLit.fill(9, 144, 256);
  fixedLit.fill(7, 256, 280);
  fixedLit.fill(8, 280, 288);
  const fixedLitTree = buildDecodeTree(fixedLit);
  const fixedDistTree = buildDecodeTree(new Uint8Array(32).fill(5));

  const out: number[] = [];
  let isFinal = 0;
  while (isFinal === 0 && bitPos < totalBits) {
    isFinal = readBit();
    const btype = readBits(2);
    if (btype === 0) {
      if ((bitPos & 7) !== 0) bitPos += 8 - (bitPos & 7);
      const bytePos = bitPos >> 3;
      const len = zlibBytes[bytePos] | (zlibBytes[bytePos + 1] << 8);
      const start = bytePos + 4;
      for (let i = 0; i < len; i++) out.push(zlibBytes[start + i]);
      bitPos = (start + len) * 8;
    } else if (btype === 1 || btype === 2) {
      let litTree = fixedLitTree;
      let distTree = fixedDistTree;
      if (btype === 2) {
        const hlit = readBits(5) + 257;
        const hdist = readBits(5) + 1;
        const hclen = readBits(4) + 4;
        const clLens = new Uint8Array(19);
        for (let i = 0; i < hclen; i++) clLens[CL_ORDER[i]] = readBits(3);
        const clTree = buildDecodeTree(clLens);
        const allLens = new Uint8Array(hlit + hdist);
        let idx = 0;
        while (idx < hlit + hdist) {
          const sym = decodeSym(clTree);
          if (sym < 16) allLens[idx++] = sym;
          else if (sym === 16) {
            const rep = readBits(2) + 3;
            const v = allLens[idx - 1];
            for (let r = 0; r < rep; r++) allLens[idx++] = v;
          } else {
            const rep = sym === 17 ? readBits(3) + 3 : readBits(7) + 11;
            for (let r = 0; r < rep; r++) allLens[idx++] = 0;
          }
        }
        litTree = buildDecodeTree(allLens.subarray(0, hlit));
        distTree = buildDecodeTree(allLens.subarray(hlit));
      }

      while (true) {
        const sym = decodeSym(litTree);
        if (sym < 256) {
          out.push(sym);
        } else if (sym === 256) {
          break;
        } else {
          const lIdx = sym - 257;
          const mLen = LENGTH_BASE[lIdx] + (LENGTH_EXTRA[lIdx] > 0 ? readBits(LENGTH_EXTRA[lIdx]) : 0);
          const dSym = decodeSym(distTree);
          const mDist = DIST_BASE[dSym] + (DIST_EXTRA[dSym] > 0 ? readBits(DIST_EXTRA[dSym]) : 0);
          for (let k = 0; k < mLen; k++) {
            out.push(out[out.length - mDist]);
          }
        }
      }
    } else {
      throw new Error(`Invalid deflate block type: ${btype}`);
    }
  }
  return new Uint8Array(out);
}

/**
 * Races native CompressionStream('deflate') against pure-TS max-effort LZ77+Dynamic Huffman
 * (and runs an integrity round-trip check) returning the smallest verified zlib buffer.
 */
export async function zlibCompressBest(
  raw: Uint8Array,
  effort: "balanced" | "max" = "max",
): Promise<Uint8Array> {
  const candidates: Uint8Array[] = [];

  const nativeBuf = await zlibCompressNative(raw);
  if (nativeBuf && nativeBuf.length > 0) {
    candidates.push(nativeBuf);
  }

  // Run max-effort encoder (fast for typical Web/Mobile image dimensions <= 24MP scanlines)
  if (raw.length <= 24 * 1024 * 1024) {
    try {
      const customBuf = deflateMaxEffortZlib(raw, effort);
      // Integrity self-check: verify decompressed output matches `raw` byte-for-byte
      const decoded = await zlibDecompress(customBuf);
      if (decoded.length === raw.length) {
        let identical = true;
        for (let i = 0; i < raw.length; i++) {
          if (decoded[i] !== raw[i]) {
            identical = false;
            break;
          }
        }
        if (identical) candidates.push(customBuf);
      }
    } catch {
      // Native candidate remains valid if custom candidate aborts
    }
  }

  if (candidates.length === 0) {
    throw new Error("Zlib compression unavailable in current runtime");
  }

  let best = candidates[0];
  for (let i = 1; i < candidates.length; i++) {
    if (candidates[i].length < best.length) best = candidates[i];
  }
  return best;
}
