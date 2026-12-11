/**
 * Wave 1 Archive, Binary & Document Inspector Engine
 * ==================================================
 * 100% pure TypeScript + fflate + WebCrypto + postal-mime + msgreader.
 */

import { zipSync, unzipSync, gzipSync, gunzipSync, strToU8, strFromU8 } from "fflate";
import { crc32 } from "@/lib/imaging/lossless-deflate";

export interface ZipEntrySummary {
  name: string;
  size: number;
  isDir: boolean;
}

export function buildDeflateZip(
  entries: { name: string; bytes: Uint8Array }[],
  level: 0 | 1 | 6 | 9 = 6,
): Uint8Array {
  const map: Record<string, Uint8Array> = {};
  const seen = new Map<string, number>();
  for (const e of entries) {
    let clean = e.name.replace(/^[/\\]+/, "").replace(/\\+/g, "/") || "file.bin";
    const count = seen.get(clean) ?? 0;
    seen.set(clean, count + 1);
    if (count > 0) {
      const dot = clean.lastIndexOf(".");
      clean = dot > 0 ? `${clean.slice(0, dot)}-${count + 1}${clean.slice(dot)}` : `${clean}-${count + 1}`;
    }
    map[clean] = e.bytes;
  }
  return zipSync(map, { level });
}

export function extractZipArchive(bytes: Uint8Array): {
  entries: { name: string; bytes: Uint8Array; isDir: boolean }[];
} {
  const unpacked = unzipSync(bytes);
  const entries = Object.entries(unpacked).map(([name, data]) => ({
    name,
    bytes: data,
    isDir: name.endsWith("/") && data.byteLength === 0,
  }));
  return { entries };
}

export function compressGzipBytes(bytes: Uint8Array, level: 1 | 6 | 9 = 6): Uint8Array {
  return gzipSync(bytes, { level });
}

export function decompressGzipBytes(bytes: Uint8Array): Uint8Array {
  return gunzipSync(bytes);
}

export async function computeFileChecksums(bytes: Uint8Array): Promise<{
  crc32Hex: string;
  sha1Hex: string;
  sha256Hex: string;
  sha512Hex: string;
}> {
  const crc = crc32(bytes).toString(16).padStart(8, "0");
  const digestHex = async (algo: "SHA-1" | "SHA-256" | "SHA-512") => {
    const hash = await globalThis.crypto.subtle.digest(algo, bytes as unknown as BufferSource);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  };
  const [sha1Hex, sha256Hex, sha512Hex] = await Promise.all([
    digestHex("SHA-1"),
    digestHex("SHA-256"),
    digestHex("SHA-512"),
  ]);
  return { crc32Hex: crc, sha1Hex, sha256Hex, sha512Hex };
}

export interface DetectedFileType {
  mime: string;
  ext: string;
  description: string;
  category: string;
}

export function detectMagicSignature(bytes: Uint8Array, fallbackName = ""): DetectedFileType {
  const b = bytes;
  const starts = (...vals: number[]) => vals.every((v, idx) => b[idx] === v);
  if (starts(0x25, 0x50, 0x44, 0x46)) return { mime: "application/pdf", ext: "pdf", description: "PDF Document (%PDF)", category: "Document" };
  if (starts(0x89, 0x50, 0x4e, 0x47)) return { mime: "image/png", ext: "png", description: "PNG Raster Image", category: "Image" };
  if (starts(0xff, 0xd8, 0xff)) return { mime: "image/jpeg", ext: "jpg", description: "JPEG / JFIF Image", category: "Image" };
  if (starts(0x47, 0x49, 0x46, 0x38)) return { mime: "image/gif", ext: "gif", description: "GIF Animation / Image", category: "Image" };
  if (starts(0x52, 0x49, 0x46, 0x46) && b.length >= 12 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) {
    return { mime: "image/webp", ext: "webp", description: "RIFF WebP Image", category: "Image" };
  }
  if (starts(0x42, 0x4d)) return { mime: "image/bmp", ext: "bmp", description: "Windows Bitmap (BMP)", category: "Image" };
  if (starts(0x49, 0x49, 0x2a, 0x00) || starts(0x4d, 0x4d, 0x00, 0x2a)) {
    return { mime: "image/tiff", ext: "tiff", description: "TIFF Tagged Image", category: "Image" };
  }
  if (starts(0x1f, 0x8b)) return { mime: "application/gzip", ext: "gz", description: "GZIP Compressed Stream", category: "Archive" };
  if (starts(0x50, 0x4b, 0x03, 0x04) || starts(0x50, 0x4b, 0x05, 0x06)) {
    const ext = fallbackName.split(".").pop()?.toLowerCase() ?? "zip";
    if (ext === "apk") return { mime: "application/vnd.android.package-archive", ext: "apk", description: "Android Package (APK / ZIP)", category: "Executable" };
    if (ext === "docx") return { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ext: "docx", description: "Word OOXML Document", category: "Document" };
    if (ext === "xlsx") return { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ext: "xlsx", description: "Excel OOXML Workbook", category: "Data" };
    return { mime: "application/zip", ext: "zip", description: "PKZIP Container Archive", category: "Archive" };
  }
  if (starts(0x7f, 0x45, 0x4c, 0x46)) return { mime: "application/x-elf", ext: "elf", description: "ELF Binary (Linux / Android Native)", category: "Executable" };
  if (starts(0x4d, 0x5a)) return { mime: "application/vnd.microsoft.portable-executable", ext: "exe", description: "Windows PE/COFF Executable or DLL", category: "Executable" };
  if (starts(0x1a, 0x45, 0xdf, 0xa3)) return { mime: "video/webm", ext: "webm", description: "EBML Matroska / WebM Video", category: "Media" };
  if (starts(0x49, 0x44, 0x33) || starts(0xff, 0xfb)) return { mime: "audio/mpeg", ext: "mp3", description: "MPEG Audio Layer III (MP3)", category: "Media" };
  if (starts(0x66, 0x4c, 0x61, 0x43)) return { mime: "audio/flac", ext: "flac", description: "Free Lossless Audio Codec (FLAC)", category: "Media" };
  if (b.length >= 8 && strFromU8(b.subarray(4, 8)) === "ftyp") return { mime: "video/mp4", ext: "mp4", description: "ISO Base Media (MP4 / HEIC / M4A)", category: "Media" };
  return { mime: "application/octet-stream", ext: "bin", description: "Binary or Plain Text Stream", category: "Data" };
}

export function inspectExecutableOrContainer(bytes: Uint8Array, filename = ""): {
  kind: string;
  summary: string[];
  entries?: string[];
} {
  if (bytes.length >= 64 && bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) {
    const bitness = bytes[4] === 2 ? "64-bit (ELF64)" : "32-bit (ELF32)";
    const endian = bytes[5] === 1 ? "Little Endian" : "Big Endian";
    const machineCode = bytes[18] | (bytes[19] << 8);
    const machineMap: Record<number, string> = { 0x03: "x86", 0x3e: "x86_64", 0x28: "ARM", 0xb7: "AArch64", 0xf3: "RISC-V" };
    return {
      kind: "ELF Executable",
      summary: [
        `Class: ${bitness}`,
        `Encoding: ${endian}`,
        `Architecture: ${machineMap[machineCode] ?? `Machine 0x${machineCode.toString(16)}`}`,
        `File Size: ${bytes.byteLength.toLocaleString()} bytes`,
      ],
    };
  }
  if (bytes.length >= 64 && bytes[0] === 0x4d && bytes[1] === 0x5a) {
    const peOffset = bytes[60] | (bytes[61] << 8) | (bytes[62] << 16) | (bytes[63] << 24);
    const isPe = peOffset + 24 < bytes.length && bytes[peOffset] === 0x50 && bytes[peOffset + 1] === 0x45;
    const machine = isPe ? bytes[peOffset + 4] | (bytes[peOffset + 5] << 8) : 0;
    const arch = machine === 0x8664 ? "x64 (AMD64)" : machine === 0x014c ? "x86 (32-bit)" : machine === 0xaa64 ? "ARM64" : `0x${machine.toString(16)}`;
    const sections = isPe ? bytes[peOffset + 6] | (bytes[peOffset + 7] << 8) : 0;
    return {
      kind: "Windows PE Binary",
      summary: [
        `Signature: ${isPe ? "Valid PE\\0\\0" : "DOS MZ Header"}`,
        `Architecture: ${arch}`,
        `Section Count: ${sections}`,
        `File Size: ${bytes.byteLength.toLocaleString()} bytes`,
      ],
    };
  }
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    try {
      const { entries } = extractZipArchive(bytes);
      const names = entries.map((e) => e.name);
      const isApk = filename.toLowerCase().endsWith(".apk") || names.includes("AndroidManifest.xml");
      const dexCount = names.filter((n) => /^classes\d*\.dex$/i.test(n)).length;
      const abis = [...new Set(names.filter((n) => n.startsWith("lib/")).map((n) => n.split("/")[1]).filter(Boolean))];
      return {
        kind: isApk ? "Android APK Archive" : "ZIP Container",
        summary: [
          `Total Entries: ${entries.length}`,
          ...(isApk ? [`DEX Bytecode Files: ${dexCount}`, `Native ABIs: ${abis.join(", ") || "Pure Dalvik/None"}`] : []),
          `Archive Size: ${bytes.byteLength.toLocaleString()} bytes`,
        ],
        entries: names.slice(0, 150),
      };
    } catch {
      return { kind: "PKZIP Archive", summary: ["Could not decompress entries cleanly."] };
    }
  }
  return {
    kind: detectMagicSignature(bytes, filename).description,
    summary: [`Bytes: ${bytes.byteLength.toLocaleString()}`, `Preview ASCII Header: ${strFromU8(bytes.subarray(0, 32)).replace(/[^\x20-\x7e]/g, ".")}`],
  };
}

export function formatHexDump(bytes: Uint8Array, startOffset = 0, maxBytes = 1024): string {
  const slice = bytes.subarray(startOffset, Math.min(bytes.length, startOffset + maxBytes));
  const lines: string[] = [];
  for (let i = 0; i < slice.length; i += 16) {
    const row = slice.subarray(i, i + 16);
    const addr = (startOffset + i).toString(16).padStart(8, "0");
    const hex = Array.from(row)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join(" ")
      .padEnd(47, " ");
    const ascii = Array.from(row)
      .map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : "."))
      .join("");
    lines.push(`${addr}  ${hex}  |${ascii}|`);
  }
  return lines.join("\n");
}

export function parseTorrentBencode(bytes: Uint8Array): {
  name?: string;
  announce?: string;
  comment?: string;
  pieceLength?: number;
  files: { path: string; length: number }[];
} {
  let pos = 0;
  const decode = (): unknown => {
    const ch = bytes[pos];
    if (ch === 0x69) {
      // 'i' integer
      pos++;
      const end = bytes.indexOf(0x65, pos);
      const val = Number.parseInt(strFromU8(bytes.subarray(pos, end)), 10);
      pos = end + 1;
      return val;
    }
    if (ch === 0x6c) {
      // 'l' list
      pos++;
      const arr: unknown[] = [];
      while (pos < bytes.length && bytes[pos] !== 0x65) arr.push(decode());
      pos++;
      return arr;
    }
    if (ch === 0x64) {
      // 'd' dict
      pos++;
      const obj: Record<string, unknown> = {};
      while (pos < bytes.length && bytes[pos] !== 0x65) {
        const key = decode();
        const val = decode();
        if (typeof key === "string") obj[key] = val;
      }
      pos++;
      return obj;
    }
    const colon = bytes.indexOf(0x3a, pos);
    const len = Number.parseInt(strFromU8(bytes.subarray(pos, colon)), 10);
    pos = colon + 1;
    const raw = bytes.subarray(pos, pos + len);
    pos += len;
    return strFromU8(raw);
  };

  const root = decode() as Record<string, unknown>;
  const info = (root.info as Record<string, unknown>) || {};
  const filesList: { path: string; length: number }[] = Array.isArray(info.files)
    ? info.files.map((f: Record<string, unknown>) => ({
        path: Array.isArray(f.path) ? f.path.join("/") : String(f.path ?? ""),
        length: Number(f.length ?? 0),
      }))
    : [{ path: String(info.name ?? "payload"), length: Number(info.length ?? 0) }];

  return {
    name: typeof info.name === "string" ? info.name : undefined,
    announce: typeof root.announce === "string" ? root.announce : undefined,
    comment: typeof root.comment === "string" ? root.comment : undefined,
    pieceLength: typeof info["piece length"] === "number" ? info["piece length"] : undefined,
    files: filesList,
  };
}

export function extractDocxOrOdtText(bytes: Uint8Array, kind: "docx" | "odt"): string {
  const { entries } = extractZipArchive(bytes);
  const target = kind === "docx" ? "word/document.xml" : "content.xml";
  const xmlEntry = entries.find((e) => e.name === target);
  if (!xmlEntry) throw new Error(`Could not find ${target} inside archive.`);
  const xml = strFromU8(xmlEntry.bytes);
  return xml
    .replace(/<\/(w:p|text:p|text:h|w:tr)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function parseEmailMessage(bytes: Uint8Array, ext: "eml" | "msg") {
  if (ext === "eml") {
    const PostalMime = (await import("postal-mime")).default;
    const parser = new PostalMime();
    const parsed = await parser.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    return {
      subject: parsed.subject ?? "(No Subject)",
      from: parsed.from?.address ?? parsed.from?.name ?? "",
      to: (parsed.to ?? []).map((t) => t.address || t.name).join(", "),
      date: parsed.date ?? "",
      text: parsed.text || parsed.html?.replace(/<[^>]+>/g, " ") || "",
      attachments: (parsed.attachments ?? []).map((a) => ({
        filename: a.filename || "attachment.bin",
        size: a.content instanceof ArrayBuffer ? a.content.byteLength : typeof a.content === "string" ? a.content.length : a.content.byteLength,
      })),
    };
  }
  const MsgReader = (await import("@kenjiuno/msgreader")).default;
  const reader = new MsgReader(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  const info = reader.getFileData();
  return {
    subject: info.subject ?? "(No Subject)",
    from: info.senderEmail || info.senderName || "",
    to: (info.recipients ?? []).map((r) => r.email || r.name).join(", "),
    date: info.messageDeliveryTime ?? "",
    text: info.body ?? "",
    attachments: (info.attachments ?? []).map((a) => ({
      filename: a.fileName || "attachment",
      size: a.contentLength ?? 0,
    })),
  };
}

export function stripOfficeMetadataZip(bytes: Uint8Array): Uint8Array {
  const { entries } = extractZipArchive(bytes);
  const cleanMap: Record<string, Uint8Array> = {};
  for (const e of entries) {
    if (/^docProps\/(core|app|custom)\.xml$/i.test(e.name)) continue;
    cleanMap[e.name] = e.bytes;
  }
  return zipSync(cleanMap, { level: 6 });
}

export function normalizeTextFileBytes(
  bytes: Uint8Array,
  opts: { stripBom?: boolean; lineEnding: "lf" | "crlf" | "keep" },
): Uint8Array {
  let content = strFromU8(bytes);
  if (opts.stripBom && content.startsWith("\ufeff")) {
    content = content.slice(1);
  }
  if (opts.lineEnding === "lf") content = content.replace(/\r\n/g, "\n");
  else if (opts.lineEnding === "crlf") content = content.replace(/\r?\n/g, "\r\n");
  return strToU8(content);
}

export function previewBatchRename(
  names: string[],
  rule: { find: string; replace: string; prefix: string; suffix: string; lowercase?: boolean },
): { original: string; renamed: string }[] {
  return names.map((original) => {
    const dot = original.lastIndexOf(".");
    const stem = dot > 0 ? original.slice(0, dot) : original;
    const ext = dot > 0 ? original.slice(dot) : "";
    let nextStem = rule.find ? stem.split(rule.find).join(rule.replace) : stem;
    nextStem = `${rule.prefix}${nextStem}${rule.suffix}`;
    let renamed = `${nextStem}${ext}`;
    if (rule.lowercase) renamed = renamed.toLowerCase();
    return { original, renamed };
  });
}

export function parseStructuredTextPreview(text: string, kind: "ics" | "vcf" | "ipynb" | "plist") {
  if (kind === "ipynb") {
    const nb = JSON.parse(text) as { cells?: { cell_type?: string; source?: string[] | string }[] };
    return (nb.cells ?? []).map((c, idx) => ({
      label: `Cell ${idx + 1} (${c.cell_type ?? "code"})`,
      body: Array.isArray(c.source) ? c.source.join("") : String(c.source ?? ""),
    }));
  }
  if (kind === "ics") {
    return text
      .split("BEGIN:VEVENT")
      .slice(1)
      .map((blk, i) => {
        const get = (k: string) => blk.match(new RegExp(`^${k}[^:]*:(.+)$`, "m"))?.[1]?.trim() ?? "";
        return { label: `Event #${i + 1}: ${get("SUMMARY") || "Untitled"}`, body: `Start: ${get("DTSTART")} | End: ${get("DTEND")} | Loc: ${get("LOCATION")}` };
      });
  }
  if (kind === "vcf") {
    return text
      .split("BEGIN:VCARD")
      .slice(1)
      .map((blk, i) => {
        const get = (k: string) => blk.match(new RegExp(`^${k}[^:]*:(.+)$`, "m"))?.[1]?.trim() ?? "";
        return { label: `Contact #${i + 1}: ${get("FN") || get("N")}`, body: `Tel: ${get("TEL")} | Email: ${get("EMAIL")}` };
      });
  }
  return [{ label: "Plist XML Content", body: text.slice(0, 6000) }];
}

export function buildFolderTreeReport(
  files: { path: string; size: number }[],
): { treeText: string; totalBytes: number; largest: { path: string; size: number }[] } {
  const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path));
  const totalBytes = sorted.reduce((s, f) => s + f.size, 0);
  const largest = [...files].sort((a, b) => b.size - a.size).slice(0, 25);
  const treeText = sorted.slice(0, 400).map((f) => `${f.path} (${f.size.toLocaleString()} B)`).join("\n");
  return { treeText, totalBytes, largest };
}
