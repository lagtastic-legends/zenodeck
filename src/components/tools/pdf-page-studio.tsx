"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Combine,
  Scissors,
  LayoutGrid,
  Maximize2,
  Grid2x2,
  Image as ImageIcon,
  GitCompare,
  RotateCw,
  Trash2,
  ArrowUp,
  ArrowDown,
  Plus,
  Layers,
  Upload,
} from "lucide-react";
import { StudioFrame, type SmartHandoffTarget } from "@/components/tools/studio-frame";
import type { StudioModeOption } from "@/components/tools/studio-mode-bar";
import { DropZone } from "@/components/media/drop-zone";
import { OutputCard } from "@/components/media/output-card";
import { ParamPanel, ParamSelect, ParamSlider, ParamToggle } from "@/components/audio/param-controls";
import { useStudioMode, useStudioHandoff, makeJobOutput, reportStudioTelemetry } from "@/hooks/useStudioMode";
import type { JobOutput } from "@/hooks/use-media-job";
import { buildPdfOutput, type PageSize } from "@/lib/documents/pdf";
import {
  blobToUint8,
  mergePdfBuffers,
  splitPdfBuffers,
  organizePdfPages,
  interleavePdfScans,
  resizeOrCropPdf,
  buildNUpOrBookletPdf,
  compareTwoPdfsText,
  inspectPdfMetadata,
  renderPdfPagesToImages,
  zipSync,
} from "@/lib/documents/pdf-studio-engine";
import { formatBytes } from "@/lib/format";

type PdfPageMode = "merge" | "split" | "organize" | "resize" | "n-up" | "extract" | "compare";

const VALID_MODES: readonly PdfPageMode[] = [
  "merge",
  "split",
  "organize",
  "resize",
  "n-up",
  "extract",
  "compare",
];

const MODE_OPTIONS: StudioModeOption<PdfPageMode>[] = [
  { id: "merge", label: "Merge PDFs", icon: Combine, description: "Combine multiple PDF documents cleanly in exact sequence.", keywords: ["combine", "join"] },
  { id: "split", label: "Split & Extract", icon: Scissors, description: "Split by range, fixed interval, odd/even pages, or halves into ZIP/PDF.", keywords: ["extract", "spreads", "bookmarks"] },
  { id: "organize", label: "Page Organizer", icon: LayoutGrid, description: "Reorder, rotate, duplicate, reverse, insert blanks, or interleave duplex scans.", keywords: ["reorder", "rotate", "delete", "interleave"] },
  { id: "resize", label: "Resize & Crop", icon: Maximize2, description: "Scale pages to A4/Letter, add margins, or apply uniform border crop.", keywords: ["a4", "letter", "margins", "crop"] },
  { id: "n-up", label: "N-Up & Booklet", icon: Grid2x2, description: "Impose 2, 4, or 6 pages per sheet or saddle-stitch booklet signatures.", keywords: ["booklet", "sheets"] },
  { id: "extract", label: "Extract Visuals", icon: ImageIcon, description: "Render clean high-DPI page assets or inspect PDF page bundles.", keywords: ["images", "pages"] },
  { id: "compare", label: "Compare PDFs", icon: GitCompare, description: "Side-by-side page count & extracted text diff between two revisions.", keywords: ["diff", "search"] },
];

const HANDOFF_TARGETS: SmartHandoffTarget[] = [
  { toolId: "pdf-stamp-redact", label: "Watermark / Redact", subMode: "watermark" },
  { toolId: "pdf-convert-ocr", label: "Compress / OCR", subMode: "compress" },
  { toolId: "lock-pdf", label: "Password Lock" },
];

export function PdfPageStudio() {
  const [mode, setMode] = useStudioMode<PdfPageMode>(VALID_MODES, "merge");
  const [primaryFile, setPrimaryFile] = useState<File | null>(null);
  const [queueFiles, setQueueFiles] = useState<File[]>([]);
  const [secondaryFile, setSecondaryFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<JobOutput | null>(null);
  const [infoNote, setInfoNote] = useState<string | null>(null);

  // Split params
  const [splitType, setSplitType] = useState<"ranges" | "every-n" | "odd-even" | "halves">("ranges");
  const [rangesSpec, setRangesSpec] = useState("1-3, 5");
  const [chunkSize, setChunkSize] = useState(2);

  // Organize state
  const [pageOrder, setPageOrder] = useState<{ origIndex: number; rotation: number }[]>([]);

  // Resize / Crop params
  const [targetSize, setTargetSize] = useState<Exclude<PageSize, "fit">>("a4");
  const [marginPt, setMarginPt] = useState(24);
  const [cropTopBottom, setCropTopBottom] = useState(0);

  // N-Up params
  const [perSheet, setPerSheet] = useState<2 | 4 | 6>(2);
  const [bookletMode, setBookletMode] = useState(false);

  // Compare state
  const [compareResult, setCompareResult] = useState<
    { page: number; same: boolean; previewA: string; previewB: string }[] | null
  >(null);

  const clearOutput = useCallback(() => {
    setOutput((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
    setInfoNote(null);
  }, []);

  useEffect(() => {
    return () => {
      if (output?.url) URL.revokeObjectURL(output.url);
    };
  }, [output]);

  const loadPrimary = useCallback(async (f: File) => {
    setPrimaryFile(f);
    setError(null);
    clearOutput();
    setCompareResult(null);
    try {
      const bytes = await blobToUint8(f);
      const meta = await inspectPdfMetadata(bytes);
      setPageOrder(Array.from({ length: meta.pageCount }, (_, i) => ({ origIndex: i, rotation: 0 })));
    } catch {
      setPageOrder([]);
    }
  }, [clearOutput]);

  useStudioHandoff(loadPrimary);

  const runMerge = async () => {
    if (queueFiles.length < 2) {
      setError("Add at least 2 PDF files to merge.");
      return;
    }
    setBusy(true);
    setError(null);
    clearOutput();
    const t0 = performance.now();
    reportStudioTelemetry({ toolId: "pdf-page-studio", mode: "merge", status: "running" });
    try {
      const inputs = await Promise.all(
        queueFiles.map(async (f) => ({ name: f.name, bytes: await blobToUint8(f) })),
      );
      const totalIn = inputs.reduce((s, x) => s + x.bytes.byteLength, 0);
      const res = await mergePdfBuffers(inputs);
      const out = buildPdfOutput(`merged-${queueFiles.length}-files.pdf`, new Blob([res.bytes as unknown as BlobPart], { type: "application/pdf" }));
      setOutput(out);
      setInfoNote(`Merged ${queueFiles.length} PDFs -> ${res.pageCount} total pages.`);
      reportStudioTelemetry(
        {
          toolId: "pdf-page-studio",
          mode: "merge",
          status: "done",
          durationMs: Math.round(performance.now() - t0),
          inputBytes: totalIn,
          outputBytes: out.size,
          summary: `Merged ${queueFiles.length} PDFs (${res.pageCount} pages)`,
        },
        `[PDF] Merged ${queueFiles.length} PDFs into ${res.pageCount} pages`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to merge PDFs.");
    } finally {
      setBusy(false);
    }
  };

  const runSingleFileOp = async () => {
    if (!primaryFile) {
      setError("Select a source PDF first.");
      return;
    }
    setBusy(true);
    setError(null);
    clearOutput();
    setCompareResult(null);
    const t0 = performance.now();
    const stem = primaryFile.name.replace(/\.pdf$/i, "");
    reportStudioTelemetry({ toolId: "pdf-page-studio", mode, status: "running", inputBytes: primaryFile.size });

    try {
      const bytes = await blobToUint8(primaryFile);
      if (mode === "split") {
        const parts = await splitPdfBuffers(bytes, splitType, { ranges: rangesSpec, chunkSize, baseName: primaryFile.name });
        if (parts.length === 0) throw new Error("No valid pages matched split rules.");
        if (parts.length === 1) {
          const out = makeJobOutput(parts[0].name, parts[0].bytes, "application/pdf");
          setOutput(out);
          setInfoNote(`Extracted ${parts[0].pageCount} pages.`);
        } else {
          const zipMap: Record<string, Uint8Array> = {};
          for (const p of parts) zipMap[p.name] = p.bytes;
          const zipped = zipSync(zipMap);
          setOutput(makeJobOutput(`${stem}-split-${parts.length}.zip`, zipped, "application/zip"));
          setInfoNote(`Created ${parts.length} split PDF files inside ZIP archive.`);
        }
      } else if (mode === "organize") {
        if (secondaryFile) {
          const secBytes = await blobToUint8(secondaryFile);
          const interleaved = await interleavePdfScans(bytes, secBytes, true);
          setOutput(makeJobOutput(`${stem}-interleaved.pdf`, interleaved.bytes, "application/pdf"));
          setInfoNote(`Interleaved duplex scan streams -> ${interleaved.pageCount} pages.`);
        } else {
          const rotations: Record<number, number> = {};
          const order = pageOrder.map((p, pos) => {
            rotations[pos] = p.rotation;
            return p.origIndex;
          });
          const res = await organizePdfPages(bytes, { order, rotations });
          setOutput(makeJobOutput(`${stem}-organized.pdf`, res.bytes, "application/pdf"));
          setInfoNote(`Rebuilt PDF with ${res.pageCount} ordered pages.`);
        }
      } else if (mode === "resize") {
        const res = await resizeOrCropPdf(bytes, {
          targetSize,
          marginPt,
          cropPercent: cropTopBottom > 0 ? { top: cropTopBottom, bottom: cropTopBottom, left: cropTopBottom, right: cropTopBottom } : undefined,
        });
        setOutput(makeJobOutput(`${stem}-${targetSize}.pdf`, res.bytes, "application/pdf"));
        setInfoNote(`Normalized ${res.pageCount} pages to ${targetSize.toUpperCase()}.`);
      } else if (mode === "n-up") {
        const res = await buildNUpOrBookletPdf(bytes, { perSheet, booklet: bookletMode, pageSize: targetSize });
        setOutput(makeJobOutput(`${stem}-${bookletMode ? "booklet" : `${perSheet}up`}.pdf`, res.bytes, "application/pdf"));
        setInfoNote(`Imposed layout onto ${res.pageCount} output sheets.`);
      } else if (mode === "extract") {
        const rendered = await renderPdfPagesToImages(bytes, { scale: 2, format: "png" });
        setOutput(makeJobOutput(`${stem}-pages-png.zip`, rendered.zipBytes, "application/zip"));
        setInfoNote(`Rendered ${rendered.files.length} crisp high-DPI PNG pages into ZIP.`);
      } else if (mode === "compare") {
        if (!secondaryFile) throw new Error("Upload a second comparison PDF.");
        const secBytes = await blobToUint8(secondaryFile);
        const cmp = await compareTwoPdfsText(bytes, secBytes);
        setCompareResult(cmp.pageDiffs);
        setInfoNote(`Compared ${cmp.pagesA} vs ${cmp.pagesB} pages (${cmp.pageDiffs.filter((d) => !d.same).length} differing pages).`);
      }

      reportStudioTelemetry(
        {
          toolId: "pdf-page-studio",
          mode,
          status: "done",
          durationMs: Math.round(performance.now() - t0),
          inputBytes: primaryFile.size,
          summary: `Completed ${mode} on ${primaryFile.name}`,
        },
        `[PDF] ${mode} finished in ${Math.round(performance.now() - t0)}ms`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Operation failed.";
      setError(msg);
      reportStudioTelemetry({ toolId: "pdf-page-studio", mode, status: "error", summary: msg });
    } finally {
      setBusy(false);
    }
  };

  return (
    <StudioFrame
      archetype="visual-batch"
      modes={MODE_OPTIONS}
      activeMode={mode}
      onChangeMode={(m) => {
        setMode(m);
        clearOutput();
        setError(null);
      }}
      engineLabel="100% Client PDF Engine · @cantoo/pdf-lib + pdf.js"
      error={error}
      onDismissError={() => setError(null)}
      handoffPayload={
        output && output.mime === "application/pdf"
          ? { file: output.blob, filename: output.name, mimeType: output.mime, sourceTool: "pdf-page-studio" }
          : null
      }
      handoffTargets={HANDOFF_TARGETS}
    >
      {mode === "merge" ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-4">
            <label className="panel-hud flex min-h-[160px] cursor-pointer flex-col items-center justify-center gap-2 rounded-tactile border border-dashed border-primary/40 bg-card/40 p-6 text-center hover:border-primary transition-colors">
              <Upload className="size-7 text-primary" />
              <span className="font-display text-sm font-bold text-foreground">
                Add PDF Files to Merge ({queueFiles.length} queued)
              </span>
              <span className="font-mono text-xs text-muted-foreground">
                Select multiple PDFs at once or append files in sequence
              </span>
              <input
                type="file"
                accept=".pdf,application/pdf"
                multiple
                className="sr-only"
                onChange={(e) => {
                  const list = Array.from(e.target.files ?? []);
                  if (list.length) {
                    setQueueFiles((prev) => [...prev, ...list]);
                    clearOutput();
                  }
                  e.target.value = "";
                }}
              />
            </label>

            {queueFiles.length > 0 && (
              <div className="space-y-2">
                {queueFiles.map((f, idx) => (
                  <div
                    key={`${f.name}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-card/50 px-3 py-2 font-mono text-xs"
                  >
                    <div className="min-w-0 flex-1 truncate">
                      <span className="mr-2 text-primary font-bold">#{idx + 1}</span>
                      <span className="text-foreground">{f.name}</span>
                      <span className="ml-2 text-[10px] text-muted-foreground">{formatBytes(f.size)}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() =>
                          setQueueFiles((prev) => {
                            const copy = [...prev];
                            [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                            return copy;
                          })
                        }
                        aria-label="Move up"
                        className="grid size-9 place-items-center rounded-lg border border-border/60 bg-background/60 text-muted-foreground hover:text-foreground disabled:opacity-30"
                      >
                        <ArrowUp className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === queueFiles.length - 1}
                        onClick={() =>
                          setQueueFiles((prev) => {
                            const copy = [...prev];
                            [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                            return copy;
                          })
                        }
                        aria-label="Move down"
                        className="grid size-9 place-items-center rounded-lg border border-border/60 bg-background/60 text-muted-foreground hover:text-foreground disabled:opacity-30"
                      >
                        <ArrowDown className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setQueueFiles((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label="Remove file"
                        className="grid size-9 place-items-center rounded-lg border border-red-500/30 bg-red-500/10 text-red-300"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 space-y-4">
            <ParamPanel title="Merge Pipeline">
              <p className="font-mono text-xs text-muted-foreground">
                Preserves vector text, embedded fonts, hyperlinks, and lossless page geometry across every source PDF.
              </p>
              <button
                type="button"
                disabled={busy || queueFiles.length < 2}
                onClick={() => void runMerge()}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-tactile bg-gradient-to-r from-primary to-plasma px-5 font-display text-xs font-bold uppercase tracking-[0.18em] text-white shadow-tactile disabled:opacity-45 cursor-pointer"
              >
                <Combine className="size-4" />
                {busy ? "Merging PDFs..." : `Merge ${queueFiles.length} PDFs`}
              </button>
            </ParamPanel>
            {output && <OutputCard output={output} extra={infoNote} badge="MERGED" onClear={clearOutput} />}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-4">
            <DropZone
              accept=".pdf,application/pdf"
              file={primaryFile}
              onFile={loadPrimary}
              onClear={() => {
                setPrimaryFile(null);
                setPageOrder([]);
                clearOutput();
              }}
              label={mode === "compare" ? "Drop Baseline PDF (File A)" : "Drop Source PDF"}
              hint="All pages processed locally in browser memory"
            />

            {(mode === "compare" || mode === "organize") && (
              <DropZone
                accept=".pdf,application/pdf"
                file={secondaryFile}
                onFile={(f) => setSecondaryFile(f)}
                onClear={() => {
                  setSecondaryFile(null);
                  setCompareResult(null);
                }}
                label={
                  mode === "compare"
                    ? "Drop Revised PDF (File B)"
                    : "Optional: Back-Side Scan PDF (for Duplex Interleave)"
                }
                hint={mode === "organize" ? "Leave empty for single-file page reordering" : "Compares page text & differences"}
              />
            )}

            {mode === "organize" && !secondaryFile && pageOrder.length > 0 && (
              <div className="space-y-3 rounded-tactile border border-border/60 bg-card/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold uppercase text-foreground">
                    Page Sequence ({pageOrder.length} pages)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPageOrder((prev) => [...prev].reverse())}
                      className="min-h-[36px] rounded-lg border border-border/70 bg-background/60 px-2.5 font-mono text-[10px] uppercase hover:border-primary/50"
                    >
                      Reverse Order
                    </button>
                    <button
                      type="button"
                      onClick={() => setPageOrder((prev) => [...prev, { origIndex: -1, rotation: 0 }])}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-primary/40 bg-primary/10 px-2.5 font-mono text-[10px] uppercase text-primary"
                    >
                      <Plus className="size-3" /> Blank Page
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 max-h-72 overflow-y-auto pr-1">
                  {pageOrder.map((p, pos) => (
                    <div
                      key={`${p.origIndex}-${pos}`}
                      className="flex flex-col justify-between gap-2 rounded-xl border border-border/60 bg-background/60 p-2.5 font-mono text-[11px]"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-primary">
                          {p.origIndex === -1 ? "BLANK" : `P${p.origIndex + 1}`}
                        </span>
                        <span className="text-[9px] text-muted-foreground">{p.rotation}°</span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setPageOrder((prev) =>
                              prev.map((x, k) => (k === pos ? { ...x, rotation: (x.rotation + 90) % 360 } : x)),
                            )
                          }
                          title="Rotate 90°"
                          className="grid size-8 place-items-center rounded border border-border/60 hover:border-primary"
                        >
                          <RotateCw className="size-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPageOrder((prev) => [
                              ...prev.slice(0, pos + 1),
                              { ...p },
                              ...prev.slice(pos + 1),
                            ])
                          }
                          title="Duplicate page"
                          className="grid size-8 place-items-center rounded border border-border/60 hover:border-primary"
                        >
                          <Layers className="size-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPageOrder((prev) => prev.filter((_, k) => k !== pos))}
                          title="Delete page"
                          className="grid size-8 place-items-center rounded border border-red-500/30 text-red-300 hover:bg-red-500/15"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {compareResult && (
              <div className="space-y-2 rounded-tactile border border-border/60 bg-card/50 p-4 max-h-80 overflow-y-auto">
                <p className="font-mono text-xs font-bold uppercase text-neon">
                  Page-by-Page Text Diff ({compareResult.filter((d) => !d.same).length} changed)
                </p>
                {compareResult.map((row) => (
                  <div
                    key={row.page}
                    className={`rounded-xl border p-2.5 font-mono text-[11px] ${
                      row.same ? "border-emerald-500/20 bg-emerald-500/5" : "border-amber-400/40 bg-amber-500/10"
                    }`}
                  >
                    <div className="flex items-center justify-between font-bold">
                      <span>Page {row.page}</span>
                      <span className={row.same ? "text-emerald-300" : "text-amber-300"}>
                        {row.same ? "IDENTICAL" : "MODIFIED"}
                      </span>
                    </div>
                    {!row.same && (
                      <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2 text-[10px] text-muted-foreground">
                        <p className="rounded bg-background/60 p-1.5">A: {row.previewA || "(empty)"}</p>
                        <p className="rounded bg-background/60 p-1.5">B: {row.previewB || "(empty)"}</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 space-y-4">
            <ParamPanel title={`${MODE_OPTIONS.find((m) => m.id === mode)?.label ?? mode} Settings`}>
              {mode === "split" && (
                <>
                  <ParamSelect
                    label="Split Strategy"
                    value={splitType}
                    onChange={(v) => setSplitType(v as typeof splitType)}
                    options={[
                      { value: "ranges", label: "Extract Custom Page Ranges" },
                      { value: "every-n", label: "Split Every N Pages -> ZIP" },
                      { value: "odd-even", label: "Separate Odd & Even Pages -> ZIP" },
                      { value: "halves", label: "Split Into Two Equal Halves -> ZIP" },
                    ]}
                  />
                  {splitType === "ranges" && (
                    <div className="space-y-1.5">
                      <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                        Page Ranges (e.g. 1-3, 5, 8-end)
                      </p>
                      <input
                        type="text"
                        value={rangesSpec}
                        onChange={(e) => setRangesSpec(e.target.value)}
                        className="min-h-[44px] w-full rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-sm text-foreground"
                      />
                    </div>
                  )}
                  {splitType === "every-n" && (
                    <ParamSlider
                      label="Pages Per Chunk"
                      value={chunkSize}
                      min={1}
                      max={20}
                      onChange={setChunkSize}
                    />
                  )}
                </>
              )}

              {mode === "resize" && (
                <>
                  <ParamSelect
                    label="Target Page Paper Size"
                    value={targetSize}
                    onChange={(v) => setTargetSize(v as Exclude<PageSize, "fit">)}
                    options={[
                      { value: "a4", label: "ISO A4 (595 × 842 pt)" },
                      { value: "letter", label: "US Letter (612 × 792 pt)" },
                    ]}
                  />
                  <ParamSlider
                    label="Outer Margin Padding"
                    value={marginPt}
                    min={0}
                    max={96}
                    step={4}
                    display={(v) => `${v} pt`}
                    onChange={setMarginPt}
                  />
                  <ParamSlider
                    label="Uniform Border Crop (%)"
                    value={cropTopBottom}
                    min={0}
                    max={25}
                    display={(v) => `${v}%`}
                    onChange={setCropTopBottom}
                  />
                </>
              )}

              {mode === "n-up" && (
                <>
                  <ParamToggle
                    label="Saddle-Stitch Booklet Imposition"
                    checked={bookletMode}
                    onChange={setBookletMode}
                    hint="Orders 4-page signatures automatically for double-sided printing"
                  />
                  {!bookletMode && (
                    <ParamSelect
                      label="Pages Per Sheet"
                      value={String(perSheet)}
                      onChange={(v) => setPerSheet(Number(v) as 2 | 4 | 6)}
                      options={[
                        { value: "2", label: "2-Up (2 per sheet)" },
                        { value: "4", label: "4-Up (2×2 grid)" },
                        { value: "6", label: "6-Up (3×2 grid)" },
                      ]}
                    />
                  )}
                </>
              )}

              <button
                type="button"
                disabled={busy || !primaryFile}
                onClick={() => void runSingleFileOp()}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-tactile bg-gradient-to-r from-primary to-plasma px-5 font-display text-xs font-bold uppercase tracking-[0.18em] text-white shadow-tactile disabled:opacity-45 cursor-pointer"
              >
                {busy ? "Processing PDF..." : `Run ${MODE_OPTIONS.find((m) => m.id === mode)?.label}`}
              </button>
            </ParamPanel>

            {infoNote && !output && (
              <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2.5 font-mono text-xs text-emerald-200">
                {infoNote}
              </div>
            )}
            {output && <OutputCard output={output} extra={infoNote} badge="READY" onClear={clearOutput} />}
          </div>
        </div>
      )}
    </StudioFrame>
  );
}
