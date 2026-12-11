setTimeout(() => { console.error("TIMEOUT"); process.exit(1); }, 30000).unref();

import assert from "node:assert/strict";
import { PDFDocument } from "@cantoo/pdf-lib";
import {
  mergePdfBuffers,
  splitPdfBuffers,
  organizePdfPages,
  interleavePdfScans,
  resizeOrCropPdf,
  buildNUpOrBookletPdf,
  stampPdfDocument,
  inspectPdfMetadata,
  updateOrStripPdfMetadata,
  unlockPdfBytes,
  convertMarkupOrCsvToPdf,
} from "../src/lib/documents/pdf-studio-engine";
import {
  buildDeflateZip,
  extractZipArchive,
  compressGzipBytes,
  decompressGzipBytes,
  computeFileChecksums,
  detectMagicSignature,
  inspectExecutableOrContainer,
  formatHexDump,
  stripOfficeMetadataZip,
  normalizeTextFileBytes,
  previewBatchRename,
  parseStructuredTextPreview,
} from "../src/lib/files/archive-inspector-engine";
import { convertAndShiftSubtitles, encodeWavPcm16, processPcmChannels, prependId3v2Tags } from "../src/lib/media/media-utilities-engine";
import fs from "node:fs";
import path from "node:path";

async function makeSamplePdf(pageCount: number, title = "Sample"): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setAuthor("ZenoDeck Test");
  for (let i = 0; i < pageCount; i++) {
    const p = doc.addPage([595, 842]);
    p.drawText(`${title} Page ${i + 1}`, { x: 50, y: 760, size: 16 });
  }
  return await doc.save();
}

async function main() {
  // 1. PDF Studio Engine roundtrips (real @cantoo/pdf-lib binary bytes)
  const pdfA = await makeSamplePdf(3, "DocA");
  const pdfB = await makeSamplePdf(2, "DocB");
  const merged = await mergePdfBuffers([
    { name: "a.pdf", bytes: pdfA },
    { name: "b.pdf", bytes: pdfB },
  ]);
  assert.equal(merged.pageCount, 5, "mergePdfBuffers combines 3 + 2 -> 5 pages");

  const splits = await splitPdfBuffers(merged.bytes, "every-n", { chunkSize: 2, baseName: "merged.pdf" });
  assert.equal(splits.length, 3, "splitPdfBuffers(every-n=2) produces 2+2+1=3 PDFs");
  assert.equal(splits[2].pageCount, 1);

  const organized = await organizePdfPages(pdfA, { order: [2, -1, 0], rotations: { 0: 90 } });
  assert.equal(organized.pageCount, 3, "organizePdfPages inserts blank & reorders cleanly");

  const interleaved = await interleavePdfScans(pdfA, pdfB, true);
  assert.equal(interleaved.pageCount, 5, "interleavePdfScans interleaves front/back scans");

  const resized = await resizeOrCropPdf(pdfA, { targetSize: "letter", marginPt: 20 });
  assert.equal(resized.pageCount, 3, "resizeOrCropPdf scales to US Letter");

  const nup = await buildNUpOrBookletPdf(merged.bytes, { perSheet: 2, booklet: true });
  assert.equal(nup.pageCount, 4, "Booklet imposition pads 5 pages -> 8 slots -> 4 2-up sides");

  const stamped = await stampPdfDocument(pdfA, { watermarkText: "CONFIDENTIAL", batesPrefix: "ZD-", includePageNumbers: true });
  assert.equal(stamped.pageCount, 3);

  const strippedBytes = await updateOrStripPdfMetadata(pdfA, { stripAll: true });
  const inspected = await inspectPdfMetadata(strippedBytes);
  assert.equal(inspected.title, "", "stripAll removes PDF title metadata");
  assert.equal(inspected.author, "", "stripAll removes PDF author metadata");

  const unlocked = await unlockPdfBytes(pdfA);
  assert.ok(unlocked.byteLength > 100);

  const mdPdf = await convertMarkupOrCsvToPdf("# Hello\n\nWorld **bold**", "markdown", "MD Test");
  assert.equal(mdPdf.pageCount, 1);

  // 2. Archive, Checksum, Magic Signature & Office Privacy Engine
  const zipBytes = buildDeflateZip([
    { name: "hello.txt", bytes: new TextEncoder().encode("hello world\r\n") },
    { name: "docProps/core.xml", bytes: new TextEncoder().encode("<author>secret</author>") },
  ]);
  const unpacked = extractZipArchive(zipBytes);
  assert.equal(unpacked.entries.length, 2, "fflate ZIP packs and unpacks 2 entries");

  const strippedOffice = stripOfficeMetadataZip(zipBytes);
  const unpackedOffice = extractZipArchive(strippedOffice);
  assert.equal(unpackedOffice.entries.length, 1, "stripOfficeMetadataZip removes docProps/core.xml");

  const gz = compressGzipBytes(new TextEncoder().encode("zenodeck-gzip-payload"));
  assert.equal(new TextDecoder().decode(decompressGzipBytes(gz)), "zenodeck-gzip-payload", "GZIP roundtrip matches");

  const hashes = await computeFileChecksums(new TextEncoder().encode("abc"));
  assert.equal(hashes.sha256Hex, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", "SHA-256 standard vector matches");

  assert.equal(detectMagicSignature(pdfA).ext, "pdf", "Detects %PDF signature");
  assert.equal(detectMagicSignature(zipBytes, "app.apk").ext, "apk", "Detects PKZIP + APK container");
  assert.equal(detectMagicSignature(new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 2, 1, 0, 0])).ext, "elf", "Detects ELF executable");

  const exeInfo = inspectExecutableOrContainer(new Uint8Array([0x4d, 0x5a, ...new Array(62).fill(0)]));
  assert.equal(exeInfo.kind, "Windows PE Binary");

  assert.ok(formatHexDump(new TextEncoder().encode("ZenoDeck")).includes("5a 65 6e 6f"), "Hex dump encodes ASCII headers");

  const cleanedBom = normalizeTextFileBytes(new Uint8Array([0xef, 0xbb, 0xbf, 0x61, 0x0d, 0x0a, 0x62]), {
    stripBom: true,
    lineEnding: "lf",
  });
  assert.equal(new TextDecoder().decode(cleanedBom), "a\nb", "Strips UTF-8 BOM and converts CRLF -> LF");

  const renamePlan = previewBatchRename(["my photo.png"], { find: " ", replace: "-", prefix: "v1-", suffix: "", lowercase: true });
  assert.equal(renamePlan[0].renamed, "v1-my-photo.png");

  const icsEvents = parseStructuredTextPreview("BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:Launch\nDTSTART:20261211\nEND:VEVENT\nEND:VCALENDAR", "ics");
  assert.equal(icsEvents.length, 1);

  // 3. Subtitle Shifter, WAV PCM Builder & ID3v2 Tagger
  const srtSample = "1\n00:00:01,000 --> 00:00:03,000\nLine one";
  const vttShifted = convertAndShiftSubtitles(srtSample, "vtt", 1500);
  assert.ok(vttShifted.startsWith("WEBVTT") && vttShifted.includes("00:00:02.500 --> 00:00:04.500"), "SRT->VTT +1.5s shift works");

  const pcm = processPcmChannels([new Float32Array([0.1, -0.5, 0.25])], 44100, "normalize");
  assert.ok(Math.abs(pcm[0][1]) > 0.9, "Normalize lifts peak towards 0.96");
  const wav = encodeWavPcm16(pcm, 44100);
  assert.equal(String.fromCharCode(...wav.subarray(0, 4)), "RIFF", "Valid RIFF WAVE PCM header");

  const taggedMp3 = prependId3v2Tags(new Uint8Array([0xff, 0xfb, 0x90, 0x00]), { title: "Track 1", artist: "ZenoDeck" });
  assert.equal(String.fromCharCode(...taggedMp3.subarray(0, 3)), "ID3", "ID3v2 header written cleanly");

  // 4. Static Asset Guard on public/workers/pdf.worker.min.mjs
  const workerPath = path.resolve(__dirname, "../public/workers/pdf.worker.min.mjs");
  assert.ok(fs.existsSync(workerPath), "pdf.worker.min.mjs staged under public/workers/");
  const workerSizeMb = fs.statSync(workerPath).size / (1024 * 1024);
  assert.ok(workerSizeMb < 3, `pdf.worker.min.mjs size (${workerSizeMb.toFixed(2)} MB) stays under 3 MB`);

  console.log("✅ PASSED: All Wave 1 PDF, Archive/Binary, Subtitle, WAV PCM, and Asset Safety checks passed!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
