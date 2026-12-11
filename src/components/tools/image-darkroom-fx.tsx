"use client";

import { useState, useEffect, useCallback } from "react";
import {
  SlidersHorizontal,
  Wand2,
  Pipette,
  Eye,
  ScanText,
  Copy,
  ShieldAlert,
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
  applyDarkroomPipeline,
  decodeImageToCanvas,
  decodeLsbSteganography,
  encodeLsbSteganography,
  exportCanvasToFormat,
  inspectImageExif,
  strToU8,
  traceCanvasToSvg,
  type DarkroomEffect,
} from "@/lib/imaging/batch-studio-engine";

type DarkroomMode = "adjust" | "filters" | "chroma" | "inspect" | "ocr";

const VALID_MODES: readonly DarkroomMode[] = ["adjust", "filters", "chroma", "inspect", "ocr"];

const MODE_OPTIONS: StudioModeOption<DarkroomMode>[] = [
  { id: "adjust", label: "Color Grade & Levels", icon: SlidersHorizontal, description: "Brightness, contrast, saturation, gamma, hue shift, and Auto White Balance." },
  { id: "filters", label: "15+ Pixel Shaders", icon: Wand2, description: "Sepia, Duotone, Bayer Dither, Pixel Art, Vignette, Film Grain, Halftone, Sketch & Edge." },
  { id: "chroma", label: "Chroma Key & Steganography", icon: Pipette, description: "Remove solid key colors cleanly or hide/extract encrypted LSB messages inside PNGs." },
  { id: "inspect", label: "EXIF Viewer & Privacy Strip", icon: Eye, description: "Audit camera/GPS EXIF tags or scrub all metadata via clean canvas re-encoding." },
  { id: "ocr", label: "Image OCR & SVG Trace", icon: ScanText, badge: "PACK", description: "Extract text via Tesseract OCR or trace dark ink artwork into clean vector SVG." },
];

const HANDOFF_TARGETS: SmartHandoffTarget[] = [
  { toolId: "image-converter-batch", label: "Convert / Batch Export", subMode: "convert" },
  { toolId: "mockup-frame-studio", label: "Add Frame / Mockup", subMode: "mockups" },
  { toolId: "image-compressor", label: "Lossless Optimize" },
];

export function ImageDarkroomFx() {
  const [mode, setMode] = useStudioMode<DarkroomMode>(VALID_MODES, "adjust");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<JobOutput | null>(null);

  // Darkroom & Shader parameters
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(10);
  const [saturation, setSaturation] = useState(105);
  const [gamma, setGamma] = useState(1.0);
  const [hueShift, setHueShift] = useState(0);
  const [autoWb, setAutoWb] = useState(false);
  const [effect, setEffect] = useState<DarkroomEffect>("none");
  const [blurPx, setBlurPx] = useState(0);

  // Chroma & Stego params
  const [chromaHex, setChromaHex] = useState("#00ff00");
  const [chromaTolerance, setChromaTolerance] = useState(0);
  const [stegoAction, setStegoAction] = useState<"none" | "encode" | "decode">("none");
  const [stegoSecret, setStegoSecret] = useState("");

  // Inspect / OCR output
  const [reportText, setReportText] = useState("");
  const [ocrOrSvg, setOcrOrSvg] = useState<"ocr" | "svg">("ocr");

  const clearOutput = useCallback(() => {
    setOutput((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
    setReportText("");
  }, []);

  useEffect(() => {
    return () => {
      if (output?.url) URL.revokeObjectURL(output.url);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [output, previewUrl]);

  const handleLoadFile = useCallback(
    async (f: File) => {
      setFile(f);
      clearOutput();
      setError(null);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(f);
      });
      if (mode === "inspect") {
        try {
          const exif = await inspectImageExif(f);
          const keys = Object.keys(exif);
          setReportText(keys.length ? JSON.stringify(exif, null, 2) : "No EXIF / IPTC / GPS metadata tags found.");
        } catch {
          setReportText("Metadata inspection unavailable for this container.");
        }
      }
    },
    [clearOutput, mode],
  );

  useStudioHandoff(handleLoadFile);

  const handleRun = async () => {
    if (!file) {
      setError("Upload an image first.");
      return;
    }
    setBusy(true);
    setError(null);
    clearOutput();
    const t0 = performance.now();
    const stem = file.name.replace(/\.[^.]+$/, "");
    reportStudioTelemetry({ toolId: "image-darkroom-fx", mode, status: "running", inputBytes: file.size });

    try {
      const canvas = await decodeImageToCanvas(file);
      if (mode === "inspect") {
        const exif = await inspectImageExif(file);
        const exifOut = JSON.stringify(exif, null, 2);
        setReportText(
          `Dimensions: ${canvas.width} × ${canvas.height} px\nEXIF / Metadata Stripped Copy Exported Below:\n\n${exifOut === "{}" ? "(No GPS/EXIF tags present)" : exifOut}`,
        );
        const clean = await exportCanvasToFormat(canvas, "png", 1);
        setOutput(makeJobOutput(`${stem}-clean-no-exif.png`, clean.bytes, "image/png"));
      } else if (mode === "ocr") {
        if (ocrOrSvg === "svg") {
          const svg = traceCanvasToSvg(canvas, 135);
          setReportText(svg);
          setOutput(makeJobOutput(`${stem}-traced.svg`, strToU8(svg), "image/svg+xml"));
        } else {
          const Tesseract = await import("tesseract.js");
          const worker = await Tesseract.createWorker("eng");
          try {
            const res = await worker.recognize(file);
            setReportText(res.data.text || "No text detected.");
          } finally {
            await worker.terminate();
          }
        }
      } else if (mode === "chroma" && stegoAction === "decode") {
        const msg = decodeLsbSteganography(canvas);
        setReportText(msg);
      } else if (mode === "chroma" && stegoAction === "encode") {
        if (!stegoSecret.trim()) throw new Error("Enter secret message text to embed inside PNG pixels.");
        const stegoCanvas = encodeLsbSteganography(canvas, stegoSecret);
        const exp = await exportCanvasToFormat(stegoCanvas, "png", 1);
        setOutput(makeJobOutput(`${stem}-stego.png`, exp.bytes, "image/png"));
        setReportText("Secret UTF-8 message embedded invisibly inside PNG blue-channel LSBs (always share lossless PNG!).");
      } else {
        const graded = applyDarkroomPipeline(canvas, {
          brightness,
          contrast,
          saturation,
          gamma,
          hueShift,
          effect: mode === "filters" ? effect : "none",
          blurPx,
          autoWhiteBalance: autoWb,
          chromaKeyHex: mode === "chroma" ? chromaHex : undefined,
          chromaTolerance: mode === "chroma" ? chromaTolerance : 0,
        });
        const exp = await exportCanvasToFormat(graded, "png", 1);
        setOutput(makeJobOutput(`${stem}-graded.png`, exp.bytes, "image/png"));
      }

      reportStudioTelemetry(
        {
          toolId: "image-darkroom-fx",
          mode,
          status: "done",
          durationMs: Math.round(performance.now() - t0),
          inputBytes: file.size,
        },
        `[DARKROOM FX] ${mode} finished in ${Math.round(performance.now() - t0)}ms`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Darkroom operation failed.");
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
      engineLabel="On-Device Pixel Shader, EXIF Strip & Stego Engine"
      error={error}
      onDismissError={() => setError(null)}
      handoffPayload={
        output && output.mime.startsWith("image/")
          ? { file: output.blob, filename: output.name, mimeType: output.mime, sourceTool: "image-darkroom-fx" }
          : null
      }
      handoffTargets={HANDOFF_TARGETS}
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-4">
          <DropZone
            accept="image/*,.tif,.tiff,.heic,.avif,.bmp,.webp"
            file={file}
            onFile={handleLoadFile}
            onClear={() => {
              setFile(null);
              clearOutput();
              setPreviewUrl(null);
            }}
            label="Drop Photo for Darkroom, Shaders, EXIF Audit or Steganography"
          />

          {previewUrl && (
            <div className="panel-hud rounded-tactile border border-border/60 bg-card/40 p-3">
              <p className="mb-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Live Source / Grade Preview
              </p>
              {/* Photo Darkroom Render Surface */}
              <img
                src={output?.url ?? previewUrl}
                alt="Darkroom preview"
                className="mx-auto max-h-72 rounded-xl object-contain"
                style={
                  output
                    ? undefined
                    : {
                        filter: `brightness(${100 + brightness}%) contrast(${100 + contrast}%) saturate(${saturation}%) hue-rotate(${hueShift}deg) blur(${blurPx}px)`,
                      }
                }
              />
            </div>
          )}

          {reportText && (
            <div className="panel-hud rounded-tactile border border-border/70 bg-card/50 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <p className="font-mono text-xs font-bold uppercase text-neon">Extracted Report / Data</p>
                <button
                  type="button"
                  onClick={() => void setClipboardText(reportText)}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-border/70 px-2.5 font-mono text-[10px]"
                >
                  <Copy className="size-3" /> Copy
                </button>
              </div>
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-xl bg-background/70 p-3 font-mono text-[11px] text-foreground">
                {reportText}
              </pre>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-4">
          <ParamPanel title="Darkroom Controls">
            {mode === "adjust" && (
              <>
                <ParamToggle label="Auto White Balance" checked={autoWb} onChange={setAutoWb} />
                <ParamSlider label="Brightness" value={brightness} min={-80} max={80} onChange={setBrightness} />
                <ParamSlider label="Contrast" value={contrast} min={-80} max={80} onChange={setContrast} />
                <ParamSlider label="Saturation (%)" value={saturation} min={0} max={200} onChange={setSaturation} />
                <ParamSlider label="Gamma" value={Math.round(gamma * 100)} min={40} max={220} display={(v) => (v / 100).toFixed(2)} onChange={(v) => setGamma(v / 100)} />
                <ParamSlider label="Hue Shift (°)" value={hueShift} min={-180} max={180} onChange={setHueShift} />
                <ParamSlider label="Gaussian Blur (px)" value={blurPx} min={0} max={12} onChange={setBlurPx} />
              </>
            )}

            {mode === "filters" && (
              <ParamSelect
                label="Stylized Effect Filter"
                value={effect}
                onChange={(v) => setEffect(v as DarkroomEffect)}
                options={[
                  { value: "grayscale", label: "Grayscale Monochrome" },
                  { value: "sepia", label: "Classic Warm Sepia" },
                  { value: "duotone", label: "Cyber Violet Duotone" },
                  { value: "vignette", label: "Optical Lens Vignette" },
                  { value: "grain", label: "35mm Analog Film Grain" },
                  { value: "dither", label: "Ordered Bayer Dither" },
                  { value: "halftone", label: "Print Halftone Dots" },
                  { value: "pixelart", label: "16-Bit Pixel Art Mosaic" },
                  { value: "posterize", label: "4-Level Color Posterize" },
                  { value: "solarize", label: "Darkroom Solarize" },
                  { value: "threshold", label: "High-Contrast 1-Bit B&W" },
                  { value: "sketch", label: "Pencil Sketch Edge Trace" },
                  { value: "edge", label: "Sobel Edge Detection" },
                  { value: "emboss", label: "Bas-Relief Emboss" },
                  { value: "invert", label: "Color Negative Invert" },
                ]}
              />
            )}

            {mode === "chroma" && (
              <>
                <ParamSlider label="Chroma Key Tolerance" value={chromaTolerance} min={0} max={160} onChange={setChromaTolerance} />
                <div className="flex items-center justify-between rounded-xl border border-border/60 bg-card/40 px-4 py-2.5">
                  <span className="font-mono text-xs uppercase text-muted-foreground">Key Color</span>
                  <input type="color" value={chromaHex} onChange={(e) => setChromaHex(e.target.value)} className="h-9 w-16 rounded border-0 bg-transparent cursor-pointer" />
                </div>
                <ParamSelect
                  label="Steganography Mode"
                  value={stegoAction}
                  onChange={(v) => setStegoAction(v as typeof stegoAction)}
                  options={[
                    { value: "none", label: "Disabled (Key Color Only)" },
                    { value: "encode", label: "Hide Secret Text Inside PNG (LSB)" },
                    { value: "decode", label: "Extract Hidden Message From PNG" },
                  ]}
                />
                {stegoAction === "encode" && (
                  <textarea
                    value={stegoSecret}
                    onChange={(e) => setStegoSecret(e.target.value)}
                    rows={3}
                    placeholder="Secret message to embed inside lossless PNG bits..."
                    className="w-full rounded-xl border border-border/70 bg-background/70 p-3 font-mono text-base sm:text-xs"
                  />
                )}
              </>
            )}

            {mode === "inspect" && (
              <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 font-mono text-[11px] text-emerald-200">
                <ShieldAlert className="size-4 shrink-0 mt-0.5" />
                <span>Running exports a clean PNG stripped of GPS coordinates, camera serial numbers, and EXIF headers.</span>
              </div>
            )}

            {mode === "ocr" && (
              <ParamSelect
                label="Extraction Target"
                value={ocrOrSvg}
                onChange={(v) => setOcrOrSvg(v as "ocr" | "svg")}
                options={[
                  { value: "ocr", label: "Extract Text via On-Demand Tesseract OCR" },
                  { value: "svg", label: "Trace High-Contrast Ink Logo -> Vector SVG" },
                ]}
              />
            )}

            <button
              type="button"
              disabled={busy || !file}
              onClick={() => void handleRun()}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-tactile bg-gradient-to-r from-primary to-plasma px-5 font-display text-xs font-bold uppercase tracking-[0.18em] text-white shadow-tactile disabled:opacity-45 cursor-pointer"
            >
              {busy ? "Rendering..." : `Render ${MODE_OPTIONS.find((m) => m.id === mode)?.label}`}
            </button>
          </ParamPanel>

          {output && <OutputCard output={output} badge="PROCESSED" onClear={clearOutput} />}
        </div>
      </div>
    </StudioFrame>
  );
}
