"use client";

import { useState, useEffect, useCallback } from "react";
import {
  FileImage,
  Minimize2,
  FileText,
  FileSpreadsheet,
  ScanText,
  SearchCode,
  Volume2,
  Copy,
} from "lucide-react";
import { StudioFrame, type SmartHandoffTarget } from "@/components/tools/studio-frame";
import type { StudioModeOption } from "@/components/tools/studio-mode-bar";
import { DropZone } from "@/components/media/drop-zone";
import { OutputCard } from "@/components/media/output-card";
import { ParamPanel, ParamSelect, ParamSlider } from "@/components/audio/param-controls";
import { useStudioMode, useStudioHandoff, makeJobOutput, reportStudioTelemetry } from "@/hooks/useStudioMode";
import type { JobOutput } from "@/hooks/use-media-job";
import { setClipboardText } from "@/lib/clipboard";
import { useToast } from "@/hooks/use-toast";
import { formatBytes } from "@/lib/format";
import { extractDocxOrOdtText } from "@/lib/files/archive-inspector-engine";
import {
  blobToUint8,
  convertMarkupOrCsvToPdf,
  extractPdfTextAndStats,
  inspectPdfMetadata,
  rasterizeToFilteredPdf,
  renderPdfPagesToImages,
  runPdfOcrOnDevice,
  strToU8,
  type PdfInspectionSummary,
} from "@/lib/documents/pdf-studio-engine";

type ConvertOcrMode = "pdf-to-images" | "compress" | "doc-to-pdf" | "pdf-export" | "ocr" | "inspector";

const VALID_MODES: readonly ConvertOcrMode[] = [
  "pdf-to-images",
  "compress",
  "doc-to-pdf",
  "pdf-export",
  "ocr",
  "inspector",
];

const MODE_OPTIONS: StudioModeOption<ConvertOcrMode>[] = [
  { id: "pdf-to-images", label: "PDF -> Images / Filter", icon: FileImage, description: "Render pages to PNG/JPG/WebP, Long Image strip, or Grayscale/Invert/Scan PDF." },
  { id: "compress", label: "Raster Compress PDF", icon: Minimize2, description: "Re-encode bloated image PDFs at tunable JPEG scale for compact sharing." },
  { id: "doc-to-pdf", label: "Doc / Markup -> PDF", icon: FileText, description: "Convert Markdown, HTML, CSV, or .docx documents into crisp vector PDFs." },
  { id: "pdf-export", label: "PDF -> Text / CSV / TTS", icon: FileSpreadsheet, description: "Extract plain text, CSV sentence tables, or listen with browser Read Aloud." },
  { id: "ocr", label: "OCR PDF (English)", icon: ScanText, badge: "PACK", description: "On-demand Tesseract.js OCR extracts text from scanned image PDFs." },
  { id: "inspector", label: "PDF Inspector", icon: SearchCode, description: "Audit page count, sizes, word count, links, outlines & AcroForm structure." },
];

const HANDOFF_TARGETS: SmartHandoffTarget[] = [
  { toolId: "pdf-page-studio", label: "Organize Pages", subMode: "organize" },
  { toolId: "pdf-stamp-redact", label: "Watermark / Redact", subMode: "redact" },
];

export function PdfConvertOcr() {
  const { toast } = useToast();
  const [mode, setMode] = useStudioMode<ConvertOcrMode>(VALID_MODES, "pdf-to-images");
  const [file, setFile] = useState<File | null>(null);
  const [markupInput, setMarkupInput] = useState("# Quarterly Summary\n\nAll metrics run **100% client-side**.\n\n- Zero server egress\n- Instant PDF typography");
  const [markupKind, setMarkupKind] = useState<"markdown" | "html" | "csv">("markdown");
  const [imgFormat, setImgFormat] = useState<"png" | "jpeg" | "webp" | "long-png">("png");
  const [imgFilter, setImgFilter] = useState<"none" | "grayscale" | "invert" | "scan">("none");
  const [renderScale, setRenderScale] = useState(1.75);
  const [maxOcrPages, setMaxOcrPages] = useState(5);

  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<JobOutput | null>(null);
  const [extractedText, setExtractedText] = useState("");
  const [inspection, setInspection] = useState<{
    meta: PdfInspectionSummary;
    wordCount: number;
    links: string[];
    outlines: string[];
  } | null>(null);

  const clearOutput = useCallback(() => {
    setOutput((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
    setExtractedText("");
  }, []);

  useEffect(() => {
    return () => {
      if (output?.url) URL.revokeObjectURL(output.url);
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [output]);

  useStudioHandoff((f) => {
    setFile(f);
    clearOutput();
    setInspection(null);
  });

  const handleRun = async () => {
    setBusy(true);
    setError(null);
    clearOutput();
    setProgressText(null);
    const t0 = performance.now();
    reportStudioTelemetry({ toolId: "pdf-convert-ocr", mode, status: "running", inputBytes: file?.size });

    try {
      if (mode === "doc-to-pdf") {
        let sourceText = markupInput;
        let kind = markupKind;
        let docTitle = "Converted Document";
        if (file) {
          docTitle = file.name;
          const bytes = await blobToUint8(file);
          if (/\.docx$/i.test(file.name)) {
            sourceText = extractDocxOrOdtText(bytes, "docx");
            kind = "markdown";
          } else {
            sourceText = await file.text();
            if (/\.html?$/i.test(file.name)) kind = "html";
            else if (/\.csv$/i.test(file.name)) kind = "csv";
          }
        }
        const res = await convertMarkupOrCsvToPdf(sourceText, kind, docTitle);
        const out = makeJobOutput("converted-document.pdf", res.blob, "application/pdf");
        setOutput(out);
        reportStudioTelemetry({ toolId: "pdf-convert-ocr", mode, status: "done", durationMs: Math.round(performance.now() - t0), outputBytes: out.size });
        return;
      }

      if (!file) throw new Error("Upload a PDF file first.");
      const bytes = await blobToUint8(file);
      const stem = file.name.replace(/\.pdf$/i, "");

      if (mode === "pdf-to-images") {
        if (imgFilter !== "none") {
          const pdfOut = await rasterizeToFilteredPdf(bytes, imgFilter);
          setOutput(makeJobOutput(`${stem}-${imgFilter}.pdf`, pdfOut.bytes, "application/pdf"));
        } else {
          const rendered = await renderPdfPagesToImages(bytes, {
            scale: renderScale,
            format: imgFormat,
            filter: "none",
          });
          if (rendered.files.length === 1) {
            const single = rendered.files[0];
            setOutput(makeJobOutput(`${stem}-${single.name}`, single.bytes, single.mime));
          } else {
            setOutput(makeJobOutput(`${stem}-${imgFormat}.zip`, rendered.zipBytes, "application/zip"));
          }
        }
      } else if (mode === "compress") {
        const compressed = await renderPdfPagesToImages(bytes, {
          scale: Math.max(0.9, renderScale - 0.5),
          format: "jpeg",
          quality: 0.72,
        });
        const { PDFDocument } = await import("@cantoo/pdf-lib");
        const doc = await PDFDocument.create();
        for (const f of compressed.files) {
          const img = await doc.embedJpg(f.bytes);
          const p = doc.addPage([img.width, img.height]);
          p.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
        }
        const saved = await doc.save();
        const out = makeJobOutput(`${stem}-compact.pdf`, saved, "application/pdf");
        setOutput(out);
      } else if (mode === "pdf-export") {
        const stats = await extractPdfTextAndStats(bytes);
        const text = stats.pagesText.join("\n\n");
        setExtractedText(text || stats.csvTablesGuess);
        setOutput(makeJobOutput(`${stem}-extracted.txt`, strToU8(text), "text/plain"));
      } else if (mode === "ocr") {
        const ocr = await runPdfOcrOnDevice(bytes, maxOcrPages, setProgressText);
        setExtractedText(ocr.text);
        setOutput(makeJobOutput(`${stem}-ocr-searchable.pdf`, ocr.searchablePdfBytes, "application/pdf"));
      } else if (mode === "inspector") {
        const [meta, stats] = await Promise.all([inspectPdfMetadata(bytes), extractPdfTextAndStats(bytes)]);
        setInspection({ meta, wordCount: stats.wordCount, links: stats.links, outlines: stats.outlineTitles });
      }

      reportStudioTelemetry(
        {
          toolId: "pdf-convert-ocr",
          mode,
          status: "done",
          durationMs: Math.round(performance.now() - t0),
          inputBytes: file.size,
          packStatus: mode === "ocr" ? "Tesseract Pack Loaded" : "Pure Client",
        },
        `[PDF CONVERT] ${mode} finished in ${Math.round(performance.now() - t0)}ms`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Conversion failed.");
    } finally {
      setBusy(false);
      setProgressText(null);
    }
  };

  const speakExtracted = () => {
    if (!extractedText || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(extractedText.slice(0, 4000));
    window.speechSynthesis.speak(u);
    toast({ title: "Reading PDF text aloud", description: "Using device Web Speech synthesizer." });
  };

  return (
    <StudioFrame
      archetype="visual-batch"
      modes={MODE_OPTIONS}
      activeMode={mode}
      onChangeMode={(m) => {
        setMode(m);
        clearOutput();
        setInspection(null);
        setError(null);
      }}
      engineLabel="Client PDF Render, Convert & OCR Engine"
      packStatusLabel={mode === "ocr" ? "Tesseract OCR Lazy On-Demand Pack" : undefined}
      error={error}
      onDismissError={() => setError(null)}
      handoffPayload={
        output && output.mime === "application/pdf"
          ? { file: output.blob, filename: output.name, mimeType: output.mime, sourceTool: "pdf-convert-ocr" }
          : null
      }
      handoffTargets={HANDOFF_TARGETS}
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-4">
          {mode === "doc-to-pdf" ? (
            <div className="space-y-3">
              <DropZone
                accept=".md,.html,.htm,.csv,.txt,.docx"
                file={file}
                onFile={(f) => setFile(f)}
                onClear={() => setFile(null)}
                label="Optional: Upload Markdown, HTML, CSV, or .DOCX"
                hint="Or paste markup directly below"
              />
              <textarea
                value={markupInput}
                onChange={(e) => setMarkupInput(e.target.value)}
                rows={9}
                className="w-full rounded-tactile border border-border/70 bg-background/70 p-3.5 font-mono text-base sm:text-xs text-foreground focus:border-primary/60 focus:outline-none"
              />
            </div>
          ) : (
            <DropZone
              accept=".pdf,application/pdf"
              file={file}
              onFile={(f) => {
                setFile(f);
                clearOutput();
                setInspection(null);
              }}
              onClear={() => {
                setFile(null);
                clearOutput();
                setInspection(null);
              }}
              label="Drop Source PDF Document"
              hint={file ? `Input size: ${formatBytes(file.size)}` : "Renders & extracts 100% locally"}
            />
          )}

          {extractedText && (
            <div className="panel-hud rounded-tactile border border-border/70 bg-card/50 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-xs font-bold uppercase text-neon">Extracted Output Text</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={speakExtracted}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-2.5 font-mono text-[10px] text-primary"
                  >
                    <Volume2 className="size-3.5" /> Read Aloud
                  </button>
                  <button
                    type="button"
                    onClick={() => void setClipboardText(extractedText)}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-border/70 bg-background/70 px-2.5 font-mono text-[10px]"
                  >
                    <Copy className="size-3.5" /> Copy
                  </button>
                </div>
              </div>
              <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl bg-background/70 p-3 font-mono text-[11px] text-foreground">
                {extractedText}
              </pre>
            </div>
          )}

          {inspection && (
            <div className="panel-hud rounded-tactile border border-border/70 bg-card/50 p-4 space-y-3 font-mono text-xs">
              <p className="font-bold uppercase text-primary">PDF Structure Inspection</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 text-[11px]">
                <div className="rounded-lg bg-background/60 p-2.5">Pages: <strong>{inspection.meta.pageCount}</strong></div>
                <div className="rounded-lg bg-background/60 p-2.5">Words: <strong>{inspection.wordCount.toLocaleString()}</strong></div>
                <div className="rounded-lg bg-background/60 p-2.5">Links: <strong>{inspection.links.length}</strong></div>
                <div className="rounded-lg bg-background/60 p-2.5">Bookmarks: <strong>{inspection.outlines.length}</strong></div>
                <div className="rounded-lg bg-background/60 p-2.5">Forms: <strong>{inspection.meta.formFields.length}</strong></div>
                <div className="rounded-lg bg-background/60 p-2.5 truncate">Title: <strong>{inspection.meta.title || "—"}</strong></div>
              </div>
              {inspection.meta.pages.length > 0 && (
                <p className="text-[11px] text-muted-foreground">
                  Page 1 Dimensions: {inspection.meta.pages[0].widthPt} × {inspection.meta.pages[0].heightPt} pt (rotation {inspection.meta.pages[0].rotation}°)
                </p>
              )}
              {inspection.links.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[10px] uppercase text-muted-foreground">Extracted URLs:</p>
                  <div className="max-h-32 overflow-y-auto rounded bg-background/60 p-2 text-[10px]">
                    {inspection.links.map((u) => (
                      <div key={u} className="truncate text-cyan-300">{u}</div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-4">
          <ParamPanel title="Pipeline Configuration">
            {mode === "pdf-to-images" && (
              <>
                <ParamSelect
                  label="Output Format"
                  value={imgFormat}
                  onChange={(v) => setImgFormat(v as typeof imgFormat)}
                  options={[
                    { value: "png", label: "PNG Pages (ZIP Archive)" },
                    { value: "jpeg", label: "JPG Pages (ZIP Archive)" },
                    { value: "webp", label: "WebP Pages (ZIP Archive)" },
                    { value: "long-png", label: "Stitched Single Long Image PNG" },
                  ]}
                />
                <ParamSelect
                  label="Optional Filtered PDF Transform"
                  value={imgFilter}
                  onChange={(v) => setImgFilter(v as typeof imgFilter)}
                  options={[
                    { value: "none", label: "None (Export Images)" },
                    { value: "grayscale", label: "Grayscale PDF Output" },
                    { value: "invert", label: "Dark-Mode Inverted PDF" },
                    { value: "scan", label: "High-Contrast Scan Look PDF" },
                  ]}
                />
                <ParamSlider
                  label="Render Resolution Scale"
                  value={Math.round(renderScale * 100)}
                  min={100}
                  max={300}
                  step={25}
                  display={(v) => `${(v / 100).toFixed(2)}×`}
                  onChange={(v) => setRenderScale(v / 100)}
                />
              </>
            )}

            {mode === "doc-to-pdf" && (
              <ParamSelect
                label="Markup / Table Input Kind"
                value={markupKind}
                onChange={(v) => setMarkupKind(v as typeof markupKind)}
                options={[
                  { value: "markdown", label: "Markdown / Plain Text" },
                  { value: "html", label: "HTML Source" },
                  { value: "csv", label: "CSV Table Data" },
                ]}
              />
            )}

            {mode === "ocr" && (
              <ParamSlider
                label="Max OCR Pages Per Run"
                value={maxOcrPages}
                min={1}
                max={25}
                onChange={setMaxOcrPages}
              />
            )}

            <button
              type="button"
              disabled={busy || (mode !== "doc-to-pdf" && !file)}
              onClick={() => void handleRun()}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-tactile bg-gradient-to-r from-primary to-plasma px-5 font-display text-xs font-bold uppercase tracking-[0.18em] text-white shadow-tactile disabled:opacity-45 cursor-pointer"
            >
              {busy ? progressText || "Running..." : `Run ${MODE_OPTIONS.find((m) => m.id === mode)?.label}`}
            </button>
          </ParamPanel>

          {output && (
            <OutputCard
              output={output}
              badge={
                file && output.mime === "application/pdf" && file.size > output.size
                  ? `−${Math.round(((file.size - output.size) / file.size) * 100)}%`
                  : "DONE"
              }
              onClear={clearOutput}
            />
          )}
        </div>
      </div>
    </StudioFrame>
  );
}
