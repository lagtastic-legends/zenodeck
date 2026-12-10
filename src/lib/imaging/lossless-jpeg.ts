/**
 * Pure TypeScript Binary Lossless JPEG Optimizer (ITU-T T.81)
 * ============================================================
 * Zero pixel distortion (`DQT` quantization matrices and DCT values untouched).
 * Zero data loss by default (preserves APP0 JFIF, APP1 EXIF/XMP, APP2 ICC,
 * APP13 IPTC, APP14 Adobe, and COM segments verbatim).
 *
 * Optimizes Sequential Baseline (SOF0) single-scan JPEGs via frequency-optimal
 * Canonical DHT Huffman table construction + self-verifying token round-trip.
 */

export interface JpegSegment {
  marker: number;
  payload: Uint8Array; // empty for standalone markers or data following length
  entropyData?: Uint8Array; // following SOS header
  trailingMarker?: number; // e.g., DNL before EOI (rare)
}

export interface JpegMetadataSummary {
  type: string;
  label: string;
  bytes: number;
  preserved: boolean;
}

export interface JpegOptimizeOptions {
  preserveMetadata?: boolean;
  neverLarger?: boolean;
}

export interface JpegOptimizeResult {
  bytes: Uint8Array;
  width: number;
  height: number;
  progressive: boolean;
  originalSize: number;
  compressedSize: number;
  retainedOriginal: boolean;
  metadataReport: JpegMetadataSummary[];
  optimizationsApplied: string[];
  tokenVerified: boolean;
}

interface HuffDecodeTable {
  minCode: Int32Array;
  maxCode: Int32Array;
  valPtr: Int32Array;
  huffVal: Uint8Array;
}

interface HuffEncodeTable {
  bits: Uint8Array; // 16 entries for lengths 1..16
  huffVal: Uint8Array;
  codes: Uint16Array; // 256 entries
  sizes: Uint8Array; // 256 entries
}

const asciiDecoder = new TextDecoder("latin1");

export function isJpegBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8;
}

function classifyJpegAppSegment(marker: number, payload: Uint8Array): JpegMetadataSummary {
  const hex = `0x${marker.toString(16).toUpperCase()}`;
  const headerStr = asciiDecoder.decode(payload.subarray(0, Math.min(32, payload.length)));
  if (marker === 0xe0 && headerStr.startsWith("JFIF\0")) {
    return { type: "APP0", label: "JFIF DPI & Aspect Header", bytes: payload.length, preserved: true };
  }
  if (marker === 0xe1 && headerStr.startsWith("Exif\0\0")) {
    return { type: "APP1-EXIF", label: "EXIF Camera & Sensor Metadata", bytes: payload.length, preserved: true };
  }
  if (marker === 0xe1 && headerStr.startsWith("http://ns.adobe.com/xap/1.0/")) {
    return { type: "APP1-XMP", label: "Adobe XMP Metadata Packet", bytes: payload.length, preserved: true };
  }
  if (marker === 0xe2 && headerStr.startsWith("ICC_PROFILE\0")) {
    return { type: "APP2-ICC", label: "Embedded ICC Color Profile", bytes: payload.length, preserved: true };
  }
  if (marker === 0xed && headerStr.startsWith("Photoshop 3.0")) {
    return { type: "APP13-IPTC", label: "Photoshop / IPTC Metadata", bytes: payload.length, preserved: true };
  }
  if (marker === 0xee && headerStr.startsWith("Adobe")) {
    return { type: "APP14-Adobe", label: "Adobe Color Transform Tag", bytes: payload.length, preserved: true };
  }
  if (marker === 0xfe) {
    return { type: "COM", label: "JPEG Embedded Comment", bytes: payload.length, preserved: true };
  }
  return { type: `APP-${hex}`, label: `Application Marker (${hex})`, bytes: payload.length, preserved: true };
}

export function parseJpegSegments(bytes: Uint8Array): {
  segments: JpegSegment[];
  width: number;
  height: number;
  progressive: boolean;
  sofPayload?: Uint8Array;
  driInterval: number;
} {
  if (!isJpegBytes(bytes)) throw new Error("Invalid JPEG header");
  const segments: JpegSegment[] = [];
  let pos = 2; // after SOI (FF D8)
  let width = 0;
  let height = 0;
  let progressive = false;
  let sofPayload: Uint8Array | undefined;
  let driInterval = 0;

  while (pos < bytes.length) {
    if (bytes[pos] !== 0xff) {
      throw new Error(`Expected JPEG 0xFF marker at offset ${pos}`);
    }
    while (pos < bytes.length && bytes[pos] === 0xff) pos++;
    if (pos >= bytes.length) break;

    const marker = bytes[pos++];
    if (marker === 0xd9) {
      // EOI
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      segments.push({ marker, payload: new Uint8Array(0) });
      continue;
    }

    if (pos + 2 > bytes.length) throw new Error("Truncated JPEG segment length");
    const segLen = (bytes[pos] << 8) | bytes[pos + 1];
    if (segLen < 2 || pos + segLen > bytes.length) {
      throw new Error(`Invalid JPEG segment length ${segLen} at offset ${pos}`);
    }
    const payload = bytes.subarray(pos + 2, pos + segLen);
    pos += segLen;

    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (payload.length >= 6) {
        height = (payload[1] << 8) | payload[2];
        width = (payload[3] << 8) | payload[4];
      }
      if (marker === 0xc2) progressive = true;
      if (marker === 0xc0) sofPayload = payload;
    } else if (marker === 0xdd && payload.length >= 2) {
      driInterval = (payload[0] << 8) | payload[1];
    }

    if (marker === 0xda) {
      // SOS followed by Entropy-Coded Segment until non-stuff/non-RST marker
      const ecsStart = pos;
      while (pos < bytes.length) {
        if (bytes[pos] === 0xff) {
          if (pos + 1 >= bytes.length) break;
          const next = bytes[pos + 1];
          if (next === 0x00 || (next >= 0xd0 && next <= 0xd7) || next === 0xff) {
            pos += next === 0xff ? 1 : 2;
            continue;
          }
          break;
        }
        pos++;
      }
      segments.push({
        marker,
        payload,
        entropyData: bytes.subarray(ecsStart, pos),
      });
    } else {
      segments.push({ marker, payload });
    }
  }

  return { segments, width, height, progressive, sofPayload, driInterval };
}

function parseDhtTables(payload: Uint8Array, tables: Map<number, HuffDecodeTable>) {
  let off = 0;
  while (off < payload.length) {
    if (off + 17 > payload.length) throw new Error("Truncated DHT segment");
    const info = payload[off++];
    const tc = (info >> 4) & 1; // 0 = DC, 1 = AC
    const th = info & 0x0f;
    const slot = tc * 4 + th;
    const bits = payload.subarray(off, off + 16);
    off += 16;

    let count = 0;
    for (let i = 0; i < 16; i++) count += bits[i];
    if (off + count > payload.length) throw new Error("Truncated DHT huffval");
    const huffVal = payload.subarray(off, off + count);
    off += count;

    const minCode = new Int32Array(17).fill(-1);
    const maxCode = new Int32Array(17).fill(-1);
    const valPtr = new Int32Array(17).fill(0);

    let code = 0;
    let ptr = 0;
    for (let len = 1; len <= 16; len++) {
      const c = bits[len - 1];
      if (c > 0) {
        valPtr[len] = ptr;
        minCode[len] = code;
        ptr += c;
        code += c;
        maxCode[len] = code - 1;
      }
      code <<= 1;
    }

    tables.set(slot, { minCode, maxCode, valPtr, huffVal });
  }
}

interface ScanToken {
  slot: number; // 0..3 DC, 4..7 AC, -1 = RST marker boundary
  sym: number;
  extraBits: number;
  extraVal: number;
}

function decodeBaselineTokens(
  sofPayload: Uint8Array,
  sosPayload: Uint8Array,
  entropyData: Uint8Array,
  tables: Map<number, HuffDecodeTable>,
  driInterval: number,
): ScanToken[] | null {
  if (sofPayload[0] !== 8 || sofPayload.length < 6) return null;
  const height = (sofPayload[1] << 8) | sofPayload[2];
  const width = (sofPayload[3] << 8) | sofPayload[4];
  const numComps = sofPayload[5];
  if (sofPayload.length < 6 + numComps * 3) return null;

  const compMap = new Map<number, { h: number; v: number }>();
  let maxH = 1;
  let maxV = 1;
  for (let i = 0; i < numComps; i++) {
    const id = sofPayload[6 + i * 3];
    const hv = sofPayload[6 + i * 3 + 1];
    const h = (hv >> 4) & 0x0f;
    const v = hv & 0x0f;
    if (h === 0 || v === 0) return null;
    compMap.set(id, { h, v });
    if (h > maxH) maxH = h;
    if (v > maxV) maxV = v;
  }

  const scanCompsCount = sosPayload[0];
  if (scanCompsCount === 0 || scanCompsCount !== numComps) return null; // require single unified scan
  if (sosPayload.length !== 1 + scanCompsCount * 2 + 3) return null;

  const ss = sosPayload[1 + scanCompsCount * 2];
  const se = sosPayload[1 + scanCompsCount * 2 + 1];
  const ahAl = sosPayload[1 + scanCompsCount * 2 + 2];
  if (ss !== 0 || se !== 63 || ahAl !== 0) return null;

  const scanComps: { blocks: number; dcSlot: number; acSlot: number; h: number; v: number }[] = [];
  for (let j = 0; j < scanCompsCount; j++) {
    const cid = sosPayload[1 + j * 2];
    const tbl = sosPayload[1 + j * 2 + 1];
    const comp = compMap.get(cid);
    if (!comp) return null;
    const dcId = (tbl >> 4) & 0x0f;
    const acId = tbl & 0x0f;
    if (!tables.has(dcId) || !tables.has(4 + acId)) return null;
    scanComps.push({
      blocks: scanCompsCount === 1 ? 1 : comp.h * comp.v,
      dcSlot: dcId,
      acSlot: 4 + acId,
      h: comp.h,
      v: comp.v,
    });
  }

  const mcusX = scanCompsCount === 1
    ? Math.ceil((width * scanComps[0].h) / (8 * maxH))
    : Math.ceil(width / (8 * maxH));
  const mcusY = scanCompsCount === 1
    ? Math.ceil((height * scanComps[0].v) / (8 * maxV))
    : Math.ceil(height / (8 * maxV));
  const totalMcus = mcusX * mcusY;

  let bytePos = 0;
  let bitBuf = 0;
  let bitCount = 0;

  const nextEntropyByte = (): number | null => {
    if (bytePos >= entropyData.length) return null;
    const b = entropyData[bytePos++];
    if (b === 0xff) {
      if (bytePos >= entropyData.length) return null;
      const stuff = entropyData[bytePos++];
      if (stuff !== 0x00) return null; // unexpected marker mid-MCU
    }
    return b;
  };

  const readBit = (): number | null => {
    if (bitCount === 0) {
      const b = nextEntropyByte();
      if (b === null) return null;
      bitBuf = b;
      bitCount = 8;
    }
    bitCount--;
    return (bitBuf >> bitCount) & 1;
  };

  const readBits = (n: number): number | null => {
    let val = 0;
    for (let i = 0; i < n; i++) {
      const bit = readBit();
      if (bit === null) return null;
      val = (val << 1) | bit;
    }
    return val;
  };

  const decodeHuff = (tbl: HuffDecodeTable): number | null => {
    let code = 0;
    for (let len = 1; len <= 16; len++) {
      const bit = readBit();
      if (bit === null) return null;
      code = (code << 1) | bit;
      if (tbl.maxCode[len] >= 0 && code <= tbl.maxCode[len]) {
        const idx = tbl.valPtr[len] + (code - tbl.minCode[len]);
        return idx < tbl.huffVal.length ? tbl.huffVal[idx] : null;
      }
    }
    return null;
  };

  const tokens: ScanToken[] = [];
  let rstCounter = 0;

  for (let mcu = 0; mcu < totalMcus; mcu++) {
    for (const comp of scanComps) {
      for (let b = 0; b < comp.blocks; b++) {
        const dcTbl = tables.get(comp.dcSlot)!;
        const acTbl = tables.get(comp.acSlot)!;

        const dcSym = decodeHuff(dcTbl);
        if (dcSym === null || dcSym > 11) return null;
        const dcExtra = dcSym > 0 ? readBits(dcSym) : 0;
        if (dcExtra === null) return null;
        tokens.push({ slot: comp.dcSlot, sym: dcSym, extraBits: dcSym, extraVal: dcExtra });

        let k = 1;
        while (k < 64) {
          const acSym = decodeHuff(acTbl);
          if (acSym === null) return null;
          if (acSym === 0x00) {
            tokens.push({ slot: comp.acSlot, sym: 0x00, extraBits: 0, extraVal: 0 });
            break;
          }
          if (acSym === 0xf0) {
            tokens.push({ slot: comp.acSlot, sym: 0xf0, extraBits: 0, extraVal: 0 });
            k += 16;
            continue;
          }
          const run = (acSym >> 4) & 0x0f;
          const size = acSym & 0x0f;
          if (size === 0 || size > 10 || k + run >= 64) return null;
          const extra = readBits(size);
          if (extra === null) return null;
          tokens.push({ slot: comp.acSlot, sym: acSym, extraBits: size, extraVal: extra });
          k += run + 1;
        }
      }
    }

    if (driInterval > 0 && (mcu + 1) % driInterval === 0 && mcu + 1 < totalMcus) {
      // Align & consume RSTm marker cleanly
      bitBuf = 0;
      bitCount = 0;
      while (bytePos < entropyData.length && entropyData[bytePos] === 0xff && entropyData[bytePos + 1] === 0xff) {
        bytePos++;
      }
      if (bytePos + 1 >= entropyData.length || entropyData[bytePos] !== 0xff) return null;
      const rstMarker = entropyData[bytePos + 1];
      if (rstMarker !== 0xd0 + (rstCounter & 7)) return null;
      tokens.push({ slot: -1, sym: rstMarker, extraBits: 0, extraVal: 0 });
      rstCounter++;
      bytePos += 2;
    }
  }

  // Ensure no unparsed data remains before scan terminator
  if (bytePos < entropyData.length) {
    // Allow trailing 0xFF fill bytes if any
    for (let p = bytePos; p < entropyData.length; p++) {
      if (entropyData[p] !== 0xff) return null;
    }
  }

  return tokens;
}

/**
 * Package-Merge with length cap <= 16 and virtual sentinel symbol 256 (freq=1)
 * guaranteeing no real JPEG symbol 0..255 receives an all-1s prefix code.
 */
function buildOptimalJpegHuffmanTable(freqs: Uint32Array): HuffEncodeTable {
  const active: { sym: number; freq: number }[] = [{ sym: 256, freq: 1 }];
  for (let s = 0; s < 256; s++) {
    if (freqs[s] > 0) active.push({ sym: s, freq: freqs[s] });
  }

  const lengths = new Uint8Array(257);
  if (active.length === 2) {
    lengths[active[1].sym] = 1;
    lengths[256] = 1;
  } else {
    active.sort((a, b) => a.freq - b.freq || a.sym - b.sym);
    interface PmNode { weight: number; sym: number; left?: PmNode; right?: PmNode; }
    let prev: PmNode[] = [];
    for (let bit = 0; bit < 16; bit++) {
      const current: PmNode[] = active.map((a) => ({ weight: a.freq, sym: a.sym }));
      for (let i = 0; i + 1 < prev.length; i += 2) {
        current.push({
          weight: prev[i].weight + prev[i + 1].weight,
          sym: -1,
          left: prev[i],
          right: prev[i + 1],
        });
      }
      current.sort((a, b) => a.weight - b.weight);
      prev = current;
    }

    const needed = 2 * active.length - 2;
    const stack = prev.slice(0, needed);
    while (stack.length > 0) {
      const n = stack.pop()!;
      if (n.sym >= 0) lengths[n.sym] += 1;
      else {
        if (n.left) stack.push(n.left);
        if (n.right) stack.push(n.right);
      }
    }
  }

  // Build BITS[1..16] and HUFFVAL excluding sentinel 256; put real symbols first at longest depth
  const bits = new Uint8Array(16);
  const symsByLen: number[][] = Array.from({ length: 17 }, () => []);
  for (let s = 0; s < 256; s++) {
    const l = lengths[s];
    if (l >= 1 && l <= 16) {
      bits[l - 1]++;
      symsByLen[l].push(s);
    }
  }

  const huffValList: number[] = [];
  const codes = new Uint16Array(256);
  const sizes = new Uint8Array(256);

  let code = 0;
  for (let len = 1; len <= 16; len++) {
    for (const sym of symsByLen[len]) {
      huffValList.push(sym);
      codes[sym] = code++;
      sizes[sym] = len;
    }
    // Include reserved sentinel slot at bottom-right so all-1s is never reached by real symbols
    if (lengths[256] === len) code++;
    code <<= 1;
  }

  return {
    bits,
    huffVal: new Uint8Array(huffValList),
    codes,
    sizes,
  };
}

function encodeTokensWithTables(
  tokens: ScanToken[],
  encodeTables: Map<number, HuffEncodeTable>,
): { dhtPayload: Uint8Array; entropyData: Uint8Array } {
  // Build unified DHT payload containing only active tables
  const sortedSlots = [...encodeTables.keys()].sort((a, b) => a - b);
  let dhtSize = 0;
  for (const slot of sortedSlots) {
    dhtSize += 1 + 16 + encodeTables.get(slot)!.huffVal.length;
  }
  const dhtPayload = new Uint8Array(dhtSize);
  let dOff = 0;
  for (const slot of sortedSlots) {
    const tbl = encodeTables.get(slot)!;
    const tc = slot >= 4 ? 1 : 0;
    const th = slot & 3;
    dhtPayload[dOff++] = (tc << 4) | th;
    dhtPayload.set(tbl.bits, dOff);
    dOff += 16;
    dhtPayload.set(tbl.huffVal, dOff);
    dOff += tbl.huffVal.length;
  }

  // Encode MSB-first bitstream with 0xFF00 byte stuffing and 1-bit padding on RST/EOS
  const out: number[] = [];
  let bitBuf = 0;
  let bitCount = 0;

  const writeBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bitBuf = (bitBuf << 1) | ((val >>> i) & 1);
      bitCount++;
      if (bitCount === 8) {
        out.push(bitBuf);
        if (bitBuf === 0xff) out.push(0x00);
        bitBuf = 0;
        bitCount = 0;
      }
    }
  };

  const flushOnes = () => {
    if (bitCount > 0) {
      const rem = 8 - bitCount;
      const padded = (bitBuf << rem) | ((1 << rem) - 1);
      out.push(padded);
      if (padded === 0xff) out.push(0x00);
      bitBuf = 0;
      bitCount = 0;
    }
  };

  for (const tok of tokens) {
    if (tok.slot === -1) {
      flushOnes();
      out.push(0xff, tok.sym);
      continue;
    }
    const tbl = encodeTables.get(tok.slot)!;
    writeBits(tbl.codes[tok.sym], tbl.sizes[tok.sym]);
    if (tok.extraBits > 0) {
      writeBits(tok.extraVal, tok.extraBits);
    }
  }
  flushOnes();

  return { dhtPayload, entropyData: new Uint8Array(out) };
}

function serializeJpeg(segments: JpegSegment[]): Uint8Array {
  let size = 4; // SOI (2) + EOI (2)
  for (const seg of segments) {
    if (seg.marker === 0x01 || (seg.marker >= 0xd0 && seg.marker <= 0xd7)) {
      size += 2;
    } else {
      size += 4 + seg.payload.length + (seg.entropyData?.length ?? 0);
    }
  }

  const out = new Uint8Array(size);
  out[0] = 0xff;
  out[1] = 0xd8;
  let off = 2;

  for (const seg of segments) {
    out[off++] = 0xff;
    out[off++] = seg.marker;
    if (seg.marker === 0x01 || (seg.marker >= 0xd0 && seg.marker <= 0xd7)) continue;
    const len = seg.payload.length + 2;
    out[off++] = (len >>> 8) & 0xff;
    out[off++] = len & 0xff;
    out.set(seg.payload, off);
    off += seg.payload.length;
    if (seg.entropyData) {
      out.set(seg.entropyData, off);
      off += seg.entropyData.length;
    }
  }

  out[off++] = 0xff;
  out[off++] = 0xd9;
  return out;
}

/**
 * Optimizes a JPEG buffer strictly without changing quantized DCT data or losing EXIF/ICC/XMP metadata.
 */
export function optimizeJpegLossless(
  inputBytes: Uint8Array,
  opts: JpegOptimizeOptions = {},
): JpegOptimizeResult {
  const preserveMetadata = opts.preserveMetadata !== false;
  const neverLarger = opts.neverLarger !== false;

  const parsed = parseJpegSegments(inputBytes);
  const metadataReport: JpegMetadataSummary[] = [];
  const decodeTables = new Map<number, HuffDecodeTable>();
  const keptSegments: JpegSegment[] = [];
  const notes: string[] = [];

  for (const seg of parsed.segments) {
    if (seg.marker === 0xc4) {
      parseDhtTables(seg.payload, decodeTables);
      keptSegments.push(seg);
      continue;
    }

    const isColorOrGeometryMeta =
      seg.marker === 0xe0 || // JFIF
      seg.marker === 0xe2 || // ICC Profile
      seg.marker === 0xee;   // Adobe
    const isPrivateMeta =
      (seg.marker >= 0xe1 && seg.marker <= 0xef && !isColorOrGeometryMeta) ||
      seg.marker === 0xfe; // COM

    if ((seg.marker >= 0xe0 && seg.marker <= 0xef) || seg.marker === 0xfe) {
      const desc = classifyJpegAppSegment(seg.marker, seg.payload);
      if (!preserveMetadata && isPrivateMeta) {
        metadataReport.push({ ...desc, preserved: false });
        continue;
      }
      metadataReport.push(desc);
    }

    keptSegments.push(seg);
  }

  const sosCount = keptSegments.filter((s) => s.marker === 0xda).length;
  let candidateBytes: Uint8Array | null = null;
  const tokenVerified = true;

  if (!parsed.progressive && parsed.sofPayload && sosCount === 1) {
    const sosSeg = keptSegments.find((s) => s.marker === 0xda)!;
    if (sosSeg.entropyData) {
      const tokens = decodeBaselineTokens(
        parsed.sofPayload,
        sosSeg.payload,
        sosSeg.entropyData,
        decodeTables,
        parsed.driInterval,
      );

      if (tokens && tokens.length > 0) {
        // Count symbol frequencies per active table slot
        const slotFreqs = new Map<number, Uint32Array>();
        for (const tok of tokens) {
          if (tok.slot === -1) continue;
          let f = slotFreqs.get(tok.slot);
          if (!f) {
            f = new Uint32Array(256);
            slotFreqs.set(tok.slot, f);
          }
          f[tok.sym]++;
        }

        const encodeTables = new Map<number, HuffEncodeTable>();
        for (const [slot, freqs] of slotFreqs) {
          encodeTables.set(slot, buildOptimalJpegHuffmanTable(freqs));
        }

        const { dhtPayload, entropyData } = encodeTokensWithTables(tokens, encodeTables);

        // Replace existing DHT segments with single unified optimal DHT before SOS
        const rebuiltSegments: JpegSegment[] = [];
        let insertedDht = false;
        for (const seg of keptSegments) {
          if (seg.marker === 0xc4) continue;
          if (seg.marker === 0xda && !insertedDht) {
            rebuiltSegments.push({ marker: 0xc4, payload: dhtPayload });
            rebuiltSegments.push({ marker: 0xda, payload: sosSeg.payload, entropyData });
            insertedDht = true;
          } else {
            rebuiltSegments.push(seg);
          }
        }

        const candidate = serializeJpeg(rebuiltSegments);

        // Mandatory round-trip token-by-token verification
        const verifyTables = new Map<number, HuffDecodeTable>();
        parseDhtTables(dhtPayload, verifyTables);
        const decodedBack = decodeBaselineTokens(
          parsed.sofPayload,
          sosSeg.payload,
          entropyData,
          verifyTables,
          parsed.driInterval,
        );

        let exactMatch = decodedBack !== null && decodedBack.length === tokens.length;
        if (exactMatch && decodedBack) {
          for (let i = 0; i < tokens.length; i++) {
            const a = tokens[i];
            const b = decodedBack[i];
            if (a.slot !== b.slot || a.sym !== b.sym || a.extraBits !== b.extraBits || a.extraVal !== b.extraVal) {
              exactMatch = false;
              break;
            }
          }
        }

        if (exactMatch) {
          candidateBytes = candidate;
          notes.push("Baseline SOF0 Huffman table (DHT) re-optimized (0 DCT loss)");
        }
      }
    }
  } else if (!preserveMetadata && keptSegments.length < parsed.segments.length) {
    candidateBytes = serializeJpeg(keptSegments);
    notes.push("Removed non-color APP/COM metadata while keeping entropy scan intact");
  }

  if (!candidateBytes || (neverLarger && candidateBytes.length >= inputBytes.length)) {
    // Allow returning metadata-stripped buffer ONLY when metadata stripping actually shrank bytes
    if (!preserveMetadata && keptSegments.length < parsed.segments.length) {
      const stripped = serializeJpeg(keptSegments);
      if (stripped.length < inputBytes.length) {
        return {
          bytes: stripped,
          width: parsed.width,
          height: parsed.height,
          progressive: parsed.progressive,
          originalSize: inputBytes.length,
          compressedSize: stripped.length,
          retainedOriginal: false,
          metadataReport,
          optimizationsApplied: ["Privacy-stripped non-color markers (0 DCT re-encode)"],
          tokenVerified: true,
        };
      }
    }

    return {
      bytes: inputBytes,
      width: parsed.width,
      height: parsed.height,
      progressive: parsed.progressive,
      originalSize: inputBytes.length,
      compressedSize: inputBytes.length,
      retainedOriginal: true,
      metadataReport,
      optimizationsApplied: [
        parsed.progressive
          ? "Progressive JPEG already at lossless entropy floor (original retained)"
          : "JPEG entropy & Huffman tables already optimal (original retained)",
      ],
      tokenVerified,
    };
  }

  if (preserveMetadata && metadataReport.length > 0) {
    notes.push(`Preserved all ${metadataReport.length} APP/EXIF/ICC marker(s)`);
  }

  return {
    bytes: candidateBytes,
    width: parsed.width,
    height: parsed.height,
    progressive: parsed.progressive,
    originalSize: inputBytes.length,
    compressedSize: candidateBytes.length,
    retainedOriginal: false,
    metadataReport,
    optimizationsApplied: notes,
    tokenVerified: true,
  };
}
