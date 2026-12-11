"use client";

import { useState, useEffect, useCallback } from "react";
import {
  RefreshCw,
  Crop,
  AppWindow,
  LayoutGrid,
  Code2,
  Upload,
  Copy,
} from "lucide-react";
import { StudioFrame, type SmartHandoffTarget } from "@/components/tools/studio-frame";
import type { StudioModeOption } from "@/components/tools/studio-mode-bar";
import { DropZone } from "@/components/media/drop-zone";
import { OutputCard } from "@/components/media/output-card";
import { ParamPanel, ParamSelect, ParamSlider, ParamToggle } from "@/components/audio/param-controls";
import { useStudioMode, useStudioHandoff, makeJobOutput, reportStudioTelemetry } from "@/hooks/useStudioMode";
import type { JobOutput } from "@/hooks/use-media-job";
import { setClipboardText } from "@/lib/clipboard";
import {
  buildIcoFromPngBuffers,
  decodeImageToCanvas,
  exportCanvasToFormat,
  splitCanvasIntoGrid,
  stitchCanvases,
  transformCanvas,
  zipSync,
  type TargetImageFormat,
} from "@/lib/imaging/batch-studio-engine";

type ImageBatchMode = "convert" | "transform" | "icons" | "stitch" | "base64";

const VALID_MODES: readonly ImageBatchMode[] = ["convert", "transform", "icons", "stitch", "base64"];

const MODE_OPTIONS: StudioModeOption<ImageBatchMode>[] = [
  { id: "convert", label: "Batch Format Convert", icon: RefreshCw, description: "Convert PNG, JPG, WebP, BMP, TIFF, GIF & HEIC (OS native) in batches -> ZIP." },
  { id: "transform", label: "Resize, Crop, Rotate & DPI", icon: Crop, description: "Scale dimensions, rotate 90° steps, flip, circle-crop, pad square, or patch PNG DPI." },
  { id: "icons", label: "Favicon & ICO Pack", icon: AppWindow, description: "Generate multi-resolution Windows .ico and complete 16px–512px App Icon ZIP bundle." },
  { id: "stitch", label: "Split, Stitch & Collage", icon: LayoutGrid, description: "Split posters into grid tiles, stitch screenshots vertically/horizontally, or build contact sheets." },
  { id: "base64", label: "Base64 & Placeholder", icon: Code2, description: "Encode images to Data URI / Base64, decode Base64 strings, or generate crisp SVG placeholders." },
];

const HANDOFF_TARGETS: SmartHandoffTarget[] = [
  { toolId: "image-darkroom-fx", label: "Darkroom FX / EXIF", subMode: "adjust" },
  { toolId: "mockup-frame-studio", label: "Mockup Frame", subMode: "mockups" },
  { toolId: "image-to-pdf", label: "Image -> PDF" },
  { toolId: "image-compressor", label: "Lossless Optimize" },
];

export function ImageConverterBatch() {
  const [mode, setMode] = useStudioMode<ImageBatchMode>(VALID_MODES, "convert");
  const [files, setFiles] = useState<File[]>([]);
  const [singleFile, setSingleFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<JobOutput | null>(null);

  // Convert / Transform params
  const [targetFormat, setTargetFormat] = useState<TargetImageFormat>("png");
  const [qualityPct, setQualityPct] = useState(92);
  const [targetWidth, setTargetWidth] = useState(0);
  const [targetHeight, setTargetHeight] = useState(0);
  const [rotateDeg, setRotateDeg] = useState<0 | 90 | 180 | 270>(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [circleCrop, setCircleCrop] = useState(false);
  const [squarePad, setSquarePad] = useState(false);
  const [dpiValue, setDpiValue] = useState(300);

  // Stitch / Split params
  const [stitchAction, setStitchAction] = useState<"split" | "horizontal" | "vertical" | "grid">("vertical");
  const [splitCols, setSplitCols] = useState(2);
  const [splitRows, setSplitRows] = useState(2);

  // Base64 / Placeholder state
  const [base64Text, setBase64Text] = useState("");
  const [placeholderW, setPlaceholderW] = useState(1200);
  const [placeholderH, setPlaceholderH] = useState(630);
  const [placeholderLabel, setPlaceholderLabel] = useState("ZenoDeck Asset 1200×630");

  const clearOutput = useCallback(() => {
    setOutput((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (output?.url) URL.revokeObjectURL(output.url);
    };
  }, [output]);

  useStudioHandoff((f) => {
    setSingleFile(f);
    setFiles([f]);
    clearOutput();
  });

  const handleRun = async () => {
    setBusy(true);
    setError(null);
    clearOutput();
    const t0 = performance.now();
    reportStudioTelemetry({ toolId: "image-converter-batch", mode, status: "running" });

    try {
      const queue = files.length > 0 ? files : singleFile ? [singleFile] : [];
      if (mode === "convert" || mode === "transform") {
        if (queue.length === 0) throw new Error("Upload at least one image first.");
        const zipEntries: Record<string, Uint8Array> = {};
        let lastSingle: { bytes: Uint8Array; name: string; mime: string } | null = null;

        for (let idx = 0; idx < queue.length; idx++) {
          const f = queue[idx];
          const canvas = await decodeImageToCanvas(f);
          const processed =
            mode === "transform"
              ? transformCanvas(canvas, {
                  targetWidth: targetWidth > 0 ? targetWidth : undefined,
                  targetHeight: targetHeight > 0 ? targetHeight : undefined,
                  rotateDeg,
                  flipH,
                  flipV,
                  circleCrop,
                  squarePadColor: squarePad ? "#0a0813" : undefined,
                })
              : canvas;
          const exported = await exportCanvasToFormat(
            processed,
            targetFormat,
            qualityPct / 100,
            mode === "transform" ? dpiValue : undefined,
          );
          const stem = f.name.replace(/\.[^.]+$/, "");
          const outName = `${stem}.${exported.ext}`;
          zipEntries[outName] = exported.bytes;
          lastSingle = { bytes: exported.bytes, name: outName, mime: exported.mime };
        }

        if (queue.length === 1 && lastSingle) {
          setOutput(makeJobOutput(lastSingle.name, lastSingle.bytes, lastSingle.mime));
        } else {
          const zipped = zipSync(zipEntries);
          setOutput(makeJobOutput(`batch-${queue.length}-${targetFormat}.zip`, zipped, "application/zip"));
        }
      } else if (mode === "icons") {
        if (!singleFile && queue.length === 0) throw new Error("Upload a square logo or icon source image.");
        const srcCanvas = await decodeImageToCanvas(singleFile ?? queue[0]);
        const sizes = [16, 32, 48, 64, 180, 192, 512];
        const icoFrames: { width: number; height: number; png: Uint8Array }[] = [];
        const zipEntries: Record<string, Uint8Array> = {};

        for (const s of sizes) {
          const scaled = transformCanvas(srcCanvas, { targetWidth: s, targetHeight: s });
          const png = await exportCanvasToFormat(scaled, "png", 1);
          zipEntries[`icon-${s}x${s}.png`] = png.bytes;
          if (s <= 64) icoFrames.push({ width: s, height: s, png: png.bytes });
        }
        zipEntries["favicon.ico"] = buildIcoFromPngBuffers(icoFrames);
        const zipped = zipSync(zipEntries);
        setOutput(makeJobOutput("zenodeck-app-icons.zip", zipped, "application/zip"));
      } else if (mode === "stitch") {
        if (stitchAction === "split") {
          const f = singleFile ?? queue[0];
          if (!f) throw new Error("Upload an image to split into grid tiles.");
          const canvas = await decodeImageToCanvas(f);
          const tiles = splitCanvasIntoGrid(canvas, splitCols, splitRows);
          const zipEntries: Record<string, Uint8Array> = {};
          for (let i = 0; i < tiles.length; i++) {
            const exp = await exportCanvasToFormat(tiles[i], targetFormat, qualityPct / 100);
            zipEntries[`tile-${i + 1}.${exp.ext}`] = exp.bytes;
          }
          setOutput(makeJobOutput(`split-${splitCols}x${splitRows}.zip`, zipSync(zipEntries), "application/zip"));
        } else {
          if (queue.length < 2) throw new Error("Upload 2 or more images to stitch or collage.");
          const canvases = await Promise.all(queue.map((f) => decodeImageToCanvas(f, 2400)));
          const stitched = stitchCanvases(canvases, stitchAction);
          const exp = await exportCanvasToFormat(stitched, targetFormat, qualityPct / 100);
          setOutput(makeJobOutput(`stitched-${stitchAction}.${exp.ext}`, exp.bytes, exp.mime));
        }
      } else if (mode === "base64") {
        if (singleFile) {
          const reader = new FileReader();
          const dataUrl = await new Promise<string>((res, rej) => {
            reader.onload = () => res(String(reader.result));
            reader.onerror = () => rej(new Error("Read failed"));
            reader.readAsDataURL(singleFile);
          });
          setBase64Text(dataUrl);
        } else if (base64Text.trim().startsWith("data:image/")) {
          const res = await fetch(base64Text.trim());
          const blob = await res.blob();
          setOutput(makeJobOutput("decoded-image.png", blob, blob.type || "image/png"));
        } else {
          const safeText = placeholderLabel.replace(/[<>&"]/g, "");
          const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${placeholderW}" height="${placeholderH}" viewBox="0 0 ${placeholderW} ${placeholderH}"><rect width="100%" height="100%" fill="#17122b"/><rect x="8" y="8" width="${placeholderW - 16}" height="${placeholderH - 16}" fill="none" stroke="#8b5cf6" stroke-width="2" stroke-dasharray="10 6"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#e2e8f0" font-family="monospace" font-size="36">${safeText}</text></svg>`;
          setOutput(makeJobOutput(`placeholder-${placeholderW}x${placeholderH}.svg`, new TextEncoder().encode(svg), "image/svg+xml"));
        }
      }

      reportStudioTelemetry(
        {
          toolId: "image-converter-batch",
          mode,
          status: "done",
          durationMs: Math.round(performance.now() - t0),
        },
        `[IMAGING BATCH] ${mode} complete in ${Math.round(performance.now() - t0)}ms`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Image processing failed.");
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
      engineLabel="Client Canvas + UTIF TIFF + ICO Binary Engine"
      error={error}
      onDismissError={() => setError(null)}
      handoffPayload={
        output && output.mime.startsWith("image/")
          ? { file: output.blob, filename: output.name, mimeType: output.mime, sourceTool: "image-converter-batch" }
          : null
      }
      handoffTargets={HANDOFF_TARGETS}
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-4">
          {mode === "convert" || mode === "transform" || (mode === "stitch" && stitchAction !== "split") ? (
            <label className="panel-hud flex min-h-[160px] cursor-pointer flex-col items-center justify-center gap-2 rounded-tactile border border-dashed border-primary/40 bg-card/40 p-6 text-center hover:border-primary">
              <Upload className="size-7 text-primary" />
              <span className="font-display text-sm font-bold text-foreground">
                Select Batch Images ({files.length} loaded)
              </span>
              <span className="font-mono text-xs text-muted-foreground">
                Supports PNG, JPG, WebP, BMP, TIFF, GIF, SVG & native HEIC
              </span>
              <input
                type="file"
                accept="image/*,.tif,.tiff,.heic,.avif,.bmp,.svg"
                multiple
                className="sr-only"
                onChange={(e) => {
                  const list = Array.from(e.target.files ?? []);
                  if (list.length) {
                    setFiles(list);
                    setSingleFile(list[0]);
                  }
                }}
              />
            </label>
          ) : (
            <DropZone
              accept="image/*,.tif,.tiff,.heic,.avif,.bmp,.svg"
              file={singleFile}
              onFile={(f) => {
                setSingleFile(f);
                setFiles([f]);
              }}
              onClear={() => {
                setSingleFile(null);
                setFiles([]);
              }}
              label="Drop Source Image"
              hint="Zero upload batch encoding in Chromium / WebKit Canvas"
            />
          )}

          {mode === "base64" && (
            <div className="panel-hud rounded-tactile border border-border/70 bg-card/50 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <p className="font-mono text-xs font-bold uppercase text-neon">Base64 Data URI</p>
                {base64Text && (
                  <button
                    type="button"
                    onClick={() => void setClipboardText(base64Text)}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-border/70 px-2.5 font-mono text-[10px]"
                  >
                    <Copy className="size-3" /> Copy URI
                  </button>
                )}
              </div>
              <textarea
                value={base64Text}
                onChange={(e) => setBase64Text(e.target.value)}
                rows={6}
                placeholder="Paste data:image/png;base64,... here or encode a dropped file above"
                className="w-full rounded-xl border border-border/70 bg-background/70 p-3 font-mono text-base sm:text-xs"
              />
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-4">
          <ParamPanel title="Export & Geometry">
            {(mode === "convert" || mode === "transform" || mode === "stitch") && (
              <>
                <ParamSelect
                  label="Target Output Format"
                  value={targetFormat}
                  onChange={(v) => setTargetFormat(v as TargetImageFormat)}
                  options={[
                    { value: "png", label: "PNG (Lossless RGBA + DPI)" },
                    { value: "jpeg", label: "JPEG (Universal Photo)" },
                    { value: "webp", label: "WebP (Modern Compact)" },
                    { value: "bmp", label: "BMP (24-bit Uncompressed)" },
                    { value: "ico", label: "ICO (Windows Multi-Size Icon)" },
                  ]}
                />
                {(targetFormat === "jpeg" || targetFormat === "webp") && (
                  <ParamSlider
                    label="Encoder Quality"
                    value={qualityPct}
                    min={30}
                    max={100}
                    display={(v) => `${v}%`}
                    onChange={setQualityPct}
                  />
                )}
              </>
            )}

            {mode === "transform" && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={0}
                    value={targetWidth || ""}
                    onChange={(e) => setTargetWidth(Number(e.target.value) || 0)}
                    placeholder="Width px (auto)"
                    className="min-h-[44px] rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs"
                  />
                  <input
                    type="number"
                    min={0}
                    value={targetHeight || ""}
                    onChange={(e) => setTargetHeight(Number(e.target.value) || 0)}
                    placeholder="Height px (auto)"
                    className="min-h-[44px] rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs"
                  />
                </div>
                <ParamSelect
                  label="Rotation"
                  value={String(rotateDeg)}
                  onChange={(v) => setRotateDeg(Number(v) as 0 | 90 | 180 | 270)}
                  options={[
                    { value: "0", label: "0° (Original)" },
                    { value: "90", label: "90° Clockwise" },
                    { value: "180", label: "180° Flip" },
                    { value: "270", label: "270° (90° CCW)" },
                  ]}
                />
                <ParamToggle label="Flip Horizontal" checked={flipH} onChange={setFlipH} />
                <ParamToggle label="Flip Vertical" checked={flipV} onChange={setFlipV} />
                <ParamToggle label="Circle Avatar Crop" checked={circleCrop} onChange={setCircleCrop} />
                <ParamToggle label="Pad to 1:1 Square" checked={squarePad} onChange={setSquarePad} />
                <ParamSlider
                  label="PNG Physical DPI Header"
                  value={dpiValue}
                  min={72}
                  max={600}
                  step={12}
                  display={(v) => `${v} DPI`}
                  onChange={setDpiValue}
                />
              </>
            )}

            {mode === "stitch" && (
              <>
                <ParamSelect
                  label="Stitch / Split Layout"
                  value={stitchAction}
                  onChange={(v) => setStitchAction(v as typeof stitchAction)}
                  options={[
                    { value: "vertical", label: "Stitch Screenshots Vertically" },
                    { value: "horizontal", label: "Stitch Images Horizontally" },
                    { value: "grid", label: "Contact Sheet / Auto Collage Grid" },
                    { value: "split", label: "Split Image Into Rows × Cols ZIP" },
                  ]}
                />
                {stitchAction === "split" && (
                  <>
                    <ParamSlider label="Grid Columns" value={splitCols} min={1} max={6} onChange={setSplitCols} />
                    <ParamSlider label="Grid Rows" value={splitRows} min={1} max={6} onChange={setSplitRows} />
                  </>
                )}
              </>
            )}

            {mode === "base64" && !singleFile && !base64Text.trim().startsWith("data:image/") && (
              <div className="space-y-2">
                <p className="font-mono text-[10px] uppercase text-muted-foreground">Placeholder SVG Generator</p>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    value={placeholderW}
                    onChange={(e) => setPlaceholderW(Number(e.target.value) || 800)}
                    className="min-h-[44px] rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs"
                  />
                  <input
                    type="number"
                    value={placeholderH}
                    onChange={(e) => setPlaceholderH(Number(e.target.value) || 600)}
                    className="min-h-[44px] rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs"
                  />
                </div>
                <input
                  type="text"
                  value={placeholderLabel}
                  onChange={(e) => setPlaceholderLabel(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs"
                />
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRun()}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-tactile bg-gradient-to-r from-primary to-plasma px-5 font-display text-xs font-bold uppercase tracking-[0.18em] text-white shadow-tactile disabled:opacity-45 cursor-pointer"
            >
              {busy ? "Encoding..." : `Run ${MODE_OPTIONS.find((m) => m.id === mode)?.label}`}
            </button>
          </ParamPanel>

          {output && <OutputCard output={output} badge="EXPORTED" onClear={clearOutput} />}
        </div>
      </div>
    </StudioFrame>
  );
}
