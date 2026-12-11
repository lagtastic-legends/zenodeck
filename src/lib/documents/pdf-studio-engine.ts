/**
 * Wave 1 Unified PDF Studio Engine
 * ================================
 * Pure TypeScript + @cantoo/pdf-lib (structural/vector operations) paired with
 * dynamic pdfjs-dist rendering/extraction and lazy tesseract.js OCR.
 */

import { PDFDocument, StandardFonts, degrees, rgb, PDFTextField, PDFCheckBox, PDFDropdown } from "@cantoo/pdf-lib";
import { zipSync, strToU8 } from "fflate";
import { sanitizeWinAnsi, wrapText, buildTextPdf, PAGE_DIMS, type PageSize } from "@/lib/documents/pdf";

export async function blobToUint8(blob: Blob | ArrayBuffer | Uint8Array): Promise<Uint8Array> {
  if (blob instanceof Uint8Array) return blob;
  if (blob instanceof ArrayBuffer) return new Uint8Array(blob);
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Parses ranges like "1-3, 5, 7-end, odd, even" into 0-based page indices.
 */
export function parsePageSelection(spec: string, totalPages: number): number[] {
  const cleaned = spec.trim().toLowerCase();
  if (!cleaned || totalPages <= 0) {
    return Array.from({ length: totalPages }, (_, i) => i);
  }
  if (cleaned === "odd") {
    return Array.from({ length: totalPages }, (_, i) => i).filter((i) => (i + 1) % 2 === 1);
  }
  if (cleaned === "even") {
    return Array.from({ length: totalPages }, (_, i) => i).filter((i) => (i + 1) % 2 === 0);
  }
  if (cleaned === "reverse") {
    return Array.from({ length: totalPages }, (_, i) => totalPages - 1 - i);
  }

  const out: number[] = [];
  for (const part of cleaned.split(",")) {
    const token = part.trim();
    if (!token) continue;
    if (token.includes("-")) {
      const [rawA, rawB] = token.split("-").map((s) => s.trim());
      const start = Math.max(1, Number.parseInt(rawA, 10) || 1);
      const end = rawB === "end" ? totalPages : Math.min(totalPages, Number.parseInt(rawB, 10) || totalPages);
      if (start <= end) {
        for (let p = start; p <= end; p++) out.push(p - 1);
      } else {
        for (let p = start; p >= end; p--) out.push(p - 1);
      }
    } else {
      const single = Number.parseInt(token, 10);
      if (!Number.isNaN(single) && single >= 1 && single <= totalPages) {
        out.push(single - 1);
      }
    }
  }
  return out;
}

export async function mergePdfBuffers(
  inputs: { name: string; bytes: Uint8Array }[],
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const merged = await PDFDocument.create();
  for (const item of inputs) {
    const src = await PDFDocument.load(item.bytes, { ignoreEncryption: true });
    const indices = src.getPageIndices();
    const copied = await merged.copyPages(src, indices);
    for (const p of copied) merged.addPage(p);
  }
  const bytes = await merged.save();
  return { bytes, pageCount: merged.getPageCount() };
}

export async function splitPdfBuffers(
  bytes: Uint8Array,
  mode: "ranges" | "every-n" | "odd-even" | "halves",
  options: { ranges?: string; chunkSize?: number; baseName?: string } = {},
): Promise<{ name: string; bytes: Uint8Array; pageCount: number }[]> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = src.getPageCount();
  const stem = (options.baseName || "document").replace(/\.pdf$/i, "");
  const indexGroups: { label: string; indices: number[] }[] = [];

  if (mode === "ranges") {
    const indices = parsePageSelection(options.ranges || `1-${total}`, total);
    if (indices.length > 0) indexGroups.push({ label: `${stem}-extracted.pdf`, indices });
  } else if (mode === "every-n") {
    const step = Math.max(1, options.chunkSize || 1);
    for (let i = 0; i < total; i += step) {
      const end = Math.min(total, i + step);
      const indices = Array.from({ length: end - i }, (_, k) => i + k);
      indexGroups.push({ label: `${stem}-part-${indexGroups.length + 1}.pdf`, indices });
    }
  } else if (mode === "odd-even") {
    const odds = parsePageSelection("odd", total);
    const evens = parsePageSelection("even", total);
    if (odds.length) indexGroups.push({ label: `${stem}-odd-pages.pdf`, indices: odds });
    if (evens.length) indexGroups.push({ label: `${stem}-even-pages.pdf`, indices: evens });
  } else {
    const mid = Math.ceil(total / 2);
    if (mid > 0) {
      indexGroups.push({
        label: `${stem}-first-half.pdf`,
        indices: Array.from({ length: mid }, (_, i) => i),
      });
    }
    if (total - mid > 0) {
      indexGroups.push({
        label: `${stem}-second-half.pdf`,
        indices: Array.from({ length: total - mid }, (_, i) => mid + i),
      });
    }
  }

  const results: { name: string; bytes: Uint8Array; pageCount: number }[] = [];
  for (const grp of indexGroups) {
    const out = await PDFDocument.create();
    const copied = await out.copyPages(src, grp.indices);
    for (const p of copied) out.addPage(p);
    results.push({ name: grp.label, bytes: await out.save(), pageCount: out.getPageCount() });
  }
  return results;
}

export async function organizePdfPages(
  bytes: Uint8Array,
  plan: {
    /** 0-based page index entries; use -1 to insert a blank page */
    order: number[];
    /** Extra clockwise degree offset per entry position */
    rotations?: Record<number, number>;
  },
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = src.getPageCount();
  const out = await PDFDocument.create();
  const firstRef = total > 0 ? src.getPage(0).getSize() : { width: 595.28, height: 841.89 };

  for (let pos = 0; pos < plan.order.length; pos++) {
    const idx = plan.order[pos];
    if (idx === -1) {
      out.addPage([firstRef.width, firstRef.height]);
      continue;
    }
    if (idx < 0 || idx >= total) continue;
    const [copied] = await out.copyPages(src, [idx]);
    const extraRot = plan.rotations?.[pos] ?? 0;
    if (extraRot !== 0) {
      const curr = copied.getRotation().angle;
      copied.setRotation(degrees((curr + extraRot) % 360));
    }
    out.addPage(copied);
  }
  const saved = await out.save();
  return { bytes: saved, pageCount: out.getPageCount() };
}

export async function interleavePdfScans(
  frontBytes: Uint8Array,
  backBytes: Uint8Array,
  reverseBack = true,
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const front = await PDFDocument.load(frontBytes, { ignoreEncryption: true });
  const back = await PDFDocument.load(backBytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();

  const fCount = front.getPageCount();
  const bCount = back.getPageCount();
  const backIndices = Array.from({ length: bCount }, (_, i) => (reverseBack ? bCount - 1 - i : i));
  const max = Math.max(fCount, bCount);

  for (let i = 0; i < max; i++) {
    if (i < fCount) {
      const [fp] = await out.copyPages(front, [i]);
      out.addPage(fp);
    }
    if (i < backIndices.length) {
      const [bp] = await out.copyPages(back, [backIndices[i]]);
      out.addPage(bp);
    }
  }
  const saved = await out.save();
  return { bytes: saved, pageCount: out.getPageCount() };
}

export async function resizeOrCropPdf(
  bytes: Uint8Array,
  opts: {
    targetSize: Exclude<PageSize, "fit">;
    marginPt?: number;
    cropPercent?: { top: number; right: number; bottom: number; left: number };
  },
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const [targetW, targetH] = PAGE_DIMS[opts.targetSize];
  const margin = opts.marginPt ?? 0;

  for (let i = 0; i < src.getPageCount(); i++) {
    const origPage = src.getPage(i);
    if (opts.cropPercent) {
      const { width, height } = origPage.getSize();
      const left = (opts.cropPercent.left / 100) * width;
      const right = (opts.cropPercent.right / 100) * width;
      const bottom = (opts.cropPercent.bottom / 100) * height;
      const top = (opts.cropPercent.top / 100) * height;
      const [copied] = await out.copyPages(src, [i]);
      copied.setCropBox(
        left,
        bottom,
        Math.max(36, width - left - right),
        Math.max(36, height - top - bottom),
      );
      out.addPage(copied);
      continue;
    }

    const embedded = await out.embedPage(origPage);
    const page = out.addPage([targetW, targetH]);
    const availW = Math.max(36, targetW - margin * 2);
    const availH = Math.max(36, targetH - margin * 2);
    const scale = Math.min(availW / embedded.width, availH / embedded.height);
    const drawW = embedded.width * scale;
    const drawH = embedded.height * scale;
    page.drawPage(embedded, {
      x: (targetW - drawW) / 2,
      y: (targetH - drawH) / 2,
      width: drawW,
      height: drawH,
    });
  }

  return { bytes: await out.save(), pageCount: out.getPageCount() };
}

export async function buildNUpOrBookletPdf(
  bytes: Uint8Array,
  opts: { perSheet: 2 | 4 | 6; booklet?: boolean; pageSize?: Exclude<PageSize, "fit"> },
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = src.getPageCount();
  const out = await PDFDocument.create();
  const [sheetW, sheetH] = PAGE_DIMS[opts.pageSize ?? "a4"];

  // Build ordered page index array (padded with -1 for booklet multiples of 4)
  let order: number[] = [];
  if (opts.booklet) {
    const padded = Math.ceil(total / 4) * 4;
    for (let left = 0, right = padded - 1; left < right; ) {
      // Front side of signature sheet
      order.push(right < total ? right : -1, left < total ? left : -1);
      left++;
      right--;
      // Back side of signature sheet
      order.push(left < total ? left : -1, right < total ? right : -1);
      left++;
      right--;
    }
  } else {
    order = Array.from({ length: total }, (_, i) => i);
  }

  const n = opts.booklet ? 2 : opts.perSheet;
  const cols = n === 2 ? 2 : n === 4 ? 2 : 3;
  const rows = n === 2 ? 1 : 2;
  const pageWidth = n === 2 ? sheetH : sheetW;
  const pageHeight = n === 2 ? sheetW : sheetH;
  const cellW = pageWidth / cols;
  const cellH = pageHeight / rows;

  for (let start = 0; start < order.length; start += n) {
    const sheet = out.addPage([pageWidth, pageHeight]);
    for (let slot = 0; slot < n; slot++) {
      const idx = order[start + slot];
      if (idx === undefined || idx < 0 || idx >= total) continue;
      const embedded = await out.embedPage(src.getPage(idx));
      const c = slot % cols;
      const r = Math.floor(slot / cols);
      const pad = 12;
      const scale = Math.min((cellW - pad * 2) / embedded.width, (cellH - pad * 2) / embedded.height);
      const drawW = embedded.width * scale;
      const drawH = embedded.height * scale;
      const x = c * cellW + (cellW - drawW) / 2;
      const y = pageHeight - (r + 1) * cellH + (cellH - drawH) / 2;
      sheet.drawPage(embedded, { x, y, width: drawW, height: drawH });
    }
  }

  return { bytes: await out.save(), pageCount: out.getPageCount() };
}

export async function stampPdfDocument(
  bytes: Uint8Array,
  opts: {
    watermarkText?: string;
    watermarkOpacity?: number;
    watermarkAngle?: number;
    headerText?: string;
    footerText?: string;
    batesPrefix?: string;
    batesStart?: number;
    dateStamp?: string;
    includePageNumbers?: boolean;
  },
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length;

  pages.forEach((p, idx) => {
    const { width, height } = p.getSize();
    if (opts.watermarkText?.trim()) {
      const txt = sanitizeWinAnsi(opts.watermarkText.trim());
      const size = Math.min(width, height) * 0.085;
      const tw = font.widthOfTextAtSize(txt, size);
      p.drawText(txt, {
        x: Math.max(20, (width - tw * 0.7) / 2),
        y: height / 2,
        size,
        font,
        color: rgb(0.48, 0.35, 0.85),
        opacity: opts.watermarkOpacity ?? 0.24,
        rotate: degrees(opts.watermarkAngle ?? 35),
      });
    }
    if (opts.headerText?.trim()) {
      p.drawText(sanitizeWinAnsi(opts.headerText.trim()), {
        x: 36,
        y: height - 26,
        size: 9,
        font: regular,
        color: rgb(0.32, 0.32, 0.38),
      });
    }
    if (opts.dateStamp?.trim()) {
      const dw = regular.widthOfTextAtSize(sanitizeWinAnsi(opts.dateStamp), 9);
      p.drawText(sanitizeWinAnsi(opts.dateStamp), {
        x: width - dw - 36,
        y: height - 26,
        size: 9,
        font: regular,
        color: rgb(0.32, 0.32, 0.38),
      });
    }
    const footerParts: string[] = [];
    if (opts.footerText?.trim()) footerParts.push(sanitizeWinAnsi(opts.footerText.trim()));
    if (opts.batesPrefix?.trim()) {
      const num = String((opts.batesStart ?? 1) + idx).padStart(5, "0");
      footerParts.push(`${sanitizeWinAnsi(opts.batesPrefix.trim())}${num}`);
    }
    if (opts.includePageNumbers) {
      footerParts.push(`Page ${idx + 1} of ${total}`);
    }
    if (footerParts.length > 0) {
      const ftxt = footerParts.join("  ·  ");
      const fw = regular.widthOfTextAtSize(ftxt, 9);
      p.drawText(ftxt, {
        x: (width - fw) / 2,
        y: 20,
        size: 9,
        font: regular,
        color: rgb(0.35, 0.35, 0.42),
      });
    }
  });

  return { bytes: await doc.save(), pageCount: total };
}

export async function signPdfWithPng(
  bytes: Uint8Array,
  pngBytes: Uint8Array,
  placement: { pageIndex: number; xFrac: number; yFrac: number; widthFrac: number },
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pages = doc.getPages();
  const page = pages[Math.min(Math.max(0, placement.pageIndex), pages.length - 1)];
  const img = await doc.embedPng(pngBytes);
  const { width, height } = page.getSize();
  const drawW = Math.max(40, width * placement.widthFrac);
  const drawH = (img.height / img.width) * drawW;
  const x = Math.min(Math.max(8, placement.xFrac * width - drawW / 2), width - drawW - 8);
  const y = Math.min(Math.max(8, (1 - placement.yFrac) * height - drawH / 2), height - drawH - 8);
  page.drawImage(img, { x, y, width: drawW, height: drawH });
  return { bytes: await doc.save(), pageCount: pages.length };
}

export interface PdfInspectionSummary {
  pageCount: number;
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
  pages: { index: number; widthPt: number; heightPt: number; rotation: number }[];
  formFields: { name: string; type: "text" | "checkbox" | "dropdown" | "other"; value: string }[];
}

export async function inspectPdfMetadata(bytes: Uint8Array): Promise<PdfInspectionSummary> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pages = doc.getPages().map((p, index) => {
    const sz = p.getSize();
    return {
      index: index + 1,
      widthPt: Math.round(sz.width * 10) / 10,
      heightPt: Math.round(sz.height * 10) / 10,
      rotation: p.getRotation().angle,
    };
  });

  const formFields: PdfInspectionSummary["formFields"] = [];
  try {
    const fields = doc.getForm().getFields();
    for (const f of fields) {
      if (f instanceof PDFTextField) {
        formFields.push({ name: f.getName(), type: "text", value: f.getText() ?? "" });
      } else if (f instanceof PDFCheckBox) {
        formFields.push({ name: f.getName(), type: "checkbox", value: String(f.isChecked()) });
      } else if (f instanceof PDFDropdown) {
        formFields.push({ name: f.getName(), type: "dropdown", value: f.getSelected().join(", ") });
      } else {
        formFields.push({ name: f.getName(), type: "other", value: "" });
      }
    }
  } catch {
    // Document may not contain AcroForm dictionary
  }

  return {
    pageCount: doc.getPageCount(),
    title: doc.getTitle() ?? "",
    author: doc.getAuthor() ?? "",
    subject: doc.getSubject() ?? "",
    keywords: doc.getKeywords() ?? "",
    creator: doc.getCreator() ?? "",
    producer: doc.getProducer() ?? "",
    pages,
    formFields,
  };
}

export async function updateOrStripPdfMetadata(
  bytes: Uint8Array,
  opts: { stripAll?: boolean; title?: string; author?: string; subject?: string; keywords?: string },
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  if (opts.stripAll) {
    doc.setTitle("");
    doc.setAuthor("");
    doc.setSubject("");
    doc.setKeywords([]);
    doc.setCreator("");
    doc.setProducer("");
  } else {
    if (opts.title !== undefined) doc.setTitle(opts.title);
    if (opts.author !== undefined) doc.setAuthor(opts.author);
    if (opts.subject !== undefined) doc.setSubject(opts.subject);
    if (opts.keywords !== undefined) {
      doc.setKeywords(opts.keywords.split(",").map((k) => k.trim()).filter(Boolean));
    }
  }
  return await doc.save();
}

export async function fillPdfFormFields(
  bytes: Uint8Array,
  values: Record<string, string | boolean>,
  flatten = false,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const form = doc.getForm();
  for (const field of form.getFields()) {
    const val = values[field.getName()];
    if (val === undefined) continue;
    if (field instanceof PDFTextField && typeof val === "string") {
      field.setText(val);
    } else if (field instanceof PDFCheckBox) {
      if (val === true || val === "true") field.check();
      else field.uncheck();
    } else if (field instanceof PDFDropdown && typeof val === "string") {
      try {
        field.select(val);
      } catch {
        // Ignore invalid dropdown value
      }
    }
  }
  if (flatten) form.flatten();
  return await doc.save();
}

export async function unlockPdfBytes(bytes: Uint8Array, password?: string): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, {
    ignoreEncryption: true,
    ...(password ? { password } : {}),
  } as Parameters<typeof PDFDocument.load>[1]);
  return await doc.save();
}

/**
 * Converts Markdown, HTML (stripped safely), or CSV tabular text into a clean vector PDF.
 */
export async function convertMarkupOrCsvToPdf(
  content: string,
  kind: "markdown" | "html" | "csv",
  title = "Exported Document",
): Promise<{ blob: Blob; pageCount: number }> {
  let plain = content;
  if (kind === "html") {
    plain = content
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  } else if (kind === "markdown") {
    plain = content
      .replace(/^#{1,6}\s+/gm, "")
      .replace(/\*\*(.*?)\*\*/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)");
  } else if (kind === "csv") {
    const lines = content.split(/\r?\n/).filter(Boolean);
    plain = lines.map((l) => l.split(",").map((c) => c.trim()).join("   |   ")).join("\n");
  }
  return await buildTextPdf(plain, {
    font: kind === "csv" ? "courier" : "helvetica",
    fontSize: kind === "csv" ? 9.5 : 11,
    pageSize: "a4",
    margin: "normal",
    title,
  });
}

/* ------------------------------------------------------------------ */
/* Browser-Context Rendering, Extraction & Lazy OCR (pdfjs-dist + OCR)*/
/* ------------------------------------------------------------------ */

async function getPdfJs() {
  const pdfjs = await import("pdfjs-dist");
  if (typeof window !== "undefined" && !pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = "/workers/pdf.worker.min.mjs";
  }
  return pdfjs;
}

export async function renderPdfPagesToImages(
  bytes: Uint8Array,
  opts: {
    scale?: number;
    format: "png" | "jpeg" | "webp" | "long-png";
    filter?: "none" | "grayscale" | "invert" | "scan";
    quality?: number;
    maxPages?: number;
  },
): Promise<{ files: { name: string; bytes: Uint8Array; mime: string }[]; zipBytes: Uint8Array }> {
  const pdfjs = await getPdfJs();
  const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  const total = Math.min(doc.numPages, opts.maxPages ?? doc.numPages);
  const scale = opts.scale ?? 1.75;
  const mime =
    opts.format === "jpeg"
      ? "image/jpeg"
      : opts.format === "webp"
      ? "image/webp"
      : "image/png";
  const ext = opts.format === "jpeg" ? "jpg" : opts.format === "webp" ? "webp" : "png";

  const canvases: HTMLCanvasElement[] = [];
  for (let i = 1; i <= total; i++) {
    const page = await doc.getPage(i);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;

    if (opts.filter && opts.filter !== "none") {
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = img.data;
      for (let k = 0; k < d.length; k += 4) {
        if (opts.filter === "grayscale") {
          const lum = Math.round(0.299 * d[k] + 0.587 * d[k + 1] + 0.114 * d[k + 2]);
          d[k] = d[k + 1] = d[k + 2] = lum;
        } else if (opts.filter === "invert") {
          d[k] = 255 - d[k];
          d[k + 1] = 255 - d[k + 1];
          d[k + 2] = 255 - d[k + 2];
        } else if (opts.filter === "scan") {
          const lum = 0.299 * d[k] + 0.587 * d[k + 1] + 0.114 * d[k + 2];
          const val = Math.min(255, Math.max(0, (lum - 128) * 1.45 + 145));
          d[k] = d[k + 1] = d[k + 2] = val;
        }
      }
      ctx.putImageData(img, 0, 0);
    }
    canvases.push(canvas);
  }

  const files: { name: string; bytes: Uint8Array; mime: string }[] = [];
  if (opts.format === "long-png" && canvases.length > 0) {
    const maxW = Math.max(...canvases.map((c) => c.width));
    const totalH = canvases.reduce((sum, c) => sum + c.height, 0);
    const longCanvas = document.createElement("canvas");
    longCanvas.width = maxW;
    longCanvas.height = totalH;
    const lctx = longCanvas.getContext("2d");
    let y = 0;
    for (const c of canvases) {
      lctx?.drawImage(c, 0, y);
      y += c.height;
    }
    const blob = await new Promise<Blob>((res, rej) =>
      longCanvas.toBlob((b) => (b ? res(b) : rej(new Error("Canvas encode failed"))), "image/png"),
    );
    files.push({
      name: "pdf-long-strip.png",
      bytes: new Uint8Array(await blob.arrayBuffer()),
      mime: "image/png",
    });
  } else {
    for (let i = 0; i < canvases.length; i++) {
      const c = canvases[i];
      const blob = await new Promise<Blob>((res, rej) =>
        c.toBlob(
          (b) => (b ? res(b) : rej(new Error("Canvas encode failed"))),
          mime,
          opts.quality ?? 0.92,
        ),
      );
      files.push({
        name: `page-${String(i + 1).padStart(3, "0")}.${ext}`,
        bytes: new Uint8Array(await blob.arrayBuffer()),
        mime,
      });
    }
  }

  const zipMap: Record<string, Uint8Array> = {};
  for (const f of files) zipMap[f.name] = f.bytes;
  return { files, zipBytes: zipSync(zipMap) };
}

/**
 * Burns normalized redaction rectangles ([0..1] coords) directly into rasterized PDF pixels
 * so sensitive underlying text is permanently removed from the exported PDF.
 */
export async function redactPdfViaRaster(
  bytes: Uint8Array,
  boxes: { pageIndex: number; xFrac: number; yFrac: number; wFrac: number; hFrac: number }[],
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const pdfjs = await getPdfJs();
  const src = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  const out = await PDFDocument.create();

  for (let i = 1; i <= src.numPages; i++) {
    const p = await src.getPage(i);
    const vp = p.getViewport({ scale: 1.8 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(vp.width));
    canvas.height = Math.max(1, Math.floor(vp.height));
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;
    await p.render({ canvas, canvasContext: ctx, viewport: vp }).promise;

    ctx.fillStyle = "#000000";
    for (const box of boxes) {
      if (box.pageIndex === i - 1) {
        ctx.fillRect(
          box.xFrac * canvas.width,
          box.yFrac * canvas.height,
          box.wFrac * canvas.width,
          box.hFrac * canvas.height,
        );
      }
    }
    const pngBlob = await new Promise<Blob>((res, rej) =>
      canvas.toBlob((b) => (b ? res(b) : rej(new Error("Rasterize failed"))), "image/png"),
    );
    const embedded = await out.embedPng(new Uint8Array(await pngBlob.arrayBuffer()));
    const origVp = p.getViewport({ scale: 1 });
    const outPage = out.addPage([origVp.width, origVp.height]);
    outPage.drawImage(embedded, { x: 0, y: 0, width: origVp.width, height: origVp.height });
  }

  return { bytes: await out.save(), pageCount: out.getPageCount() };
}

export async function extractPdfTextAndStats(bytes: Uint8Array): Promise<{
  pageCount: number;
  wordCount: number;
  pagesText: string[];
  links: string[];
  outlineTitles: string[];
  csvTablesGuess: string;
}> {
  const pdfjs = await getPdfJs();
  const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  const pagesText: string[] = [];
  const links = new Set<string>();

  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const textContent = await page.getTextContent();
    const strings = textContent.items.map((item) => ("str" in item ? item.str : ""));
    pagesText.push(strings.join(" ").replace(/\s+/g, " ").trim());

    try {
      const annots = await page.getAnnotations();
      for (const a of annots) {
        if (typeof (a as { url?: string }).url === "string") {
          links.add((a as { url: string }).url);
        }
      }
    } catch {
      // Ignore missing annotations
    }
  }

  let outlineTitles: string[] = [];
  try {
    const outline = await doc.getOutline();
    if (outline) {
      outlineTitles = outline.map((o) => o.title).filter(Boolean);
    }
  } catch {}

  const fullText = pagesText.join("\n\n");
  const wordCount = fullText.trim() ? fullText.trim().split(/\s+/).length : 0;
  const csvLines = pagesText
    .flatMap((t) => t.split(/(?<=[.!?])\s+/))
    .slice(0, 200)
    .map((line, idx) => `${idx + 1},"${line.replace(/"/g, '""')}"`);

  return {
    pageCount: doc.numPages,
    wordCount,
    pagesText,
    links: [...links],
    outlineTitles,
    csvTablesGuess: ["row,content", ...csvLines].join("\n"),
  };
}

export async function runPdfOcrOnDevice(
  bytes: Uint8Array,
  maxPages = 10,
  onProgress?: (msg: string) => void,
): Promise<{ text: string; searchablePdfBytes: Uint8Array }> {
  onProgress?.("Rendering PDF pages...");
  const rendered = await renderPdfPagesToImages(bytes, {
    scale: 1.6,
    format: "png",
    maxPages,
  });

  onProgress?.("Loading OCR engine...");
  const Tesseract = await import("tesseract.js");
  const worker = await Tesseract.createWorker("eng");
  const pageTexts: string[] = [];
  try {
    for (let i = 0; i < rendered.files.length; i++) {
      onProgress?.(`OCR running page ${i + 1} / ${rendered.files.length}...`);
      const blob = new Blob([rendered.files[i].bytes as unknown as BlobPart], { type: "image/png" });
      const res = await worker.recognize(blob);
      pageTexts.push(`--- Page ${i + 1} ---\n${res.data.text.trim()}`);
    }
  } finally {
    await worker.terminate();
  }

  const combined = pageTexts.join("\n\n");
  const textPdf = await buildTextPdf(combined || "No text detected via OCR.", {
    font: "helvetica",
    fontSize: 10.5,
    pageSize: "a4",
    margin: "normal",
    title: "OCR Extracted Document",
  });
  return {
    text: combined,
    searchablePdfBytes: new Uint8Array(await textPdf.blob.arrayBuffer()),
  };
}

export async function compareTwoPdfsText(
  bytesA: Uint8Array,
  bytesB: Uint8Array,
): Promise<{
  pagesA: number;
  pagesB: number;
  pageDiffs: { page: number; same: boolean; previewA: string; previewB: string }[];
}> {
  const [a, b] = await Promise.all([extractPdfTextAndStats(bytesA), extractPdfTextAndStats(bytesB)]);
  const max = Math.max(a.pageCount, b.pageCount);
  const pageDiffs: { page: number; same: boolean; previewA: string; previewB: string }[] = [];
  for (let i = 0; i < max; i++) {
    const ta = a.pagesText[i] ?? "";
    const tb = b.pagesText[i] ?? "";
    pageDiffs.push({
      page: i + 1,
      same: ta === tb,
      previewA: ta.slice(0, 180),
      previewB: tb.slice(0, 180),
    });
  }
  return { pagesA: a.pageCount, pagesB: b.pageCount, pageDiffs };
}

export async function rasterizeToFilteredPdf(
  bytes: Uint8Array,
  filter: "grayscale" | "invert" | "scan",
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const rendered = await renderPdfPagesToImages(bytes, {
    scale: 1.6,
    format: "jpeg",
    filter,
    quality: 0.88,
  });
  const doc = await PDFDocument.create();
  for (const f of rendered.files) {
    const img = await doc.embedJpg(f.bytes);
    const p = doc.addPage([img.width, img.height]);
    p.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
  }
  return { bytes: await doc.save(), pageCount: doc.getPageCount() };
}

export { zipSync, strToU8, wrapText, sanitizeWinAnsi };
