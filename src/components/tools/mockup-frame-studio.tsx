"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import {
  Monitor,
  Frame,
  Type,
  PenTool,
  Share2,
  Trash2,
} from "lucide-react";
import { StudioFrame } from "@/components/tools/studio-frame";
import type { StudioModeOption } from "@/components/tools/studio-mode-bar";
import { DropZone } from "@/components/media/drop-zone";
import { OutputCard } from "@/components/media/output-card";
import { ParamPanel, ParamSelect, ParamSlider, ParamToggle } from "@/components/audio/param-controls";
import { useStudioMode, useStudioHandoff, makeJobOutput, reportStudioTelemetry } from "@/hooks/useStudioMode";
import type { JobOutput } from "@/hooks/use-media-job";
import { decodeImageToCanvas, exportCanvasToFormat } from "@/lib/imaging/batch-studio-engine";

type MockupMode = "mockups" | "frames" | "overlay" | "signature" | "social";

const VALID_MODES: readonly MockupMode[] = ["mockups", "frames", "overlay", "signature", "social"];

const MODE_OPTIONS: StudioModeOption<MockupMode>[] = [
  { id: "mockups", label: "Device & Window Frames", icon: Monitor, description: "Wrap screenshots inside Browser, macOS, Windows, Phone, or Laptop frames with ambient backdrop." },
  { id: "frames", label: "Borders, Polaroid & Passport", icon: Frame, description: "Add rounded corners, gallery border padding, Polaroid caption frames, or 4×6 Passport photo grids." },
  { id: "overlay", label: "Meme, Text & Watermark", icon: Type, description: "Composite top/bottom meme captions, diagonal watermarks, or custom text annotations." },
  { id: "signature", label: "Signature Pad & Extractor", icon: PenTool, description: "Draw clean transparent PNG ink signatures or extract signature ink from white paper photos." },
  { id: "social", label: "Social Canvas Studio", icon: Share2, description: "Export crisp framed sizes for Instagram, YouTube Thumbnail/Banner, X, LinkedIn & Open Graph." },
];

const SOCIAL_PRESETS: Record<string, { w: number; h: number; label: string }> = {
  "instagram-post": { w: 1080, h: 1080, label: "Instagram Square (1080×1080)" },
  "instagram-story": { w: 1080, h: 1920, label: "Instagram / Shorts Story (1080×1920)" },
  "youtube-thumb": { w: 1280, h: 720, label: "YouTube Thumbnail (1280×720)" },
  "youtube-banner": { w: 2560, h: 1440, label: "YouTube Channel Banner (2560×1440)" },
  "x-post": { w: 1200, h: 675, label: "X / Twitter Post (1200×675)" },
  "linkedin-banner": { w: 1584, h: 396, label: "LinkedIn Header (1584×396)" },
  "og-image": { w: 1200, h: 630, label: "Open Graph Social Card (1200×630)" },
};

export function MockupFrameStudio() {
  const [mode, setMode] = useStudioMode<MockupMode>(VALID_MODES, "mockups");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<JobOutput | null>(null);

  // Mockup / Frame state
  const [frameKind, setFrameKind] = useState<"browser" | "macos" | "windows" | "phone" | "polaroid" | "passport">(
    () => (mode === "frames" ? "polaroid" : "macos"),
  );
  const [bgTheme, setBgTheme] = useState<"obsidian" | "sunset" | "aurora">("obsidian");
  const [paddingPx, setPaddingPx] = useState(56);
  const [cornerRadius, setCornerRadius] = useState(20);

  // Overlay / Social state
  const [topText, setTopText] = useState("WHEN EVERYTHING RUNS");
  const [bottomText, setBottomText] = useState("100% ON-DEVICE");
  const [watermarkMode, setWatermarkMode] = useState(false);
  const [socialPreset, setSocialPreset] = useState("youtube-thumb");
  const [showSafeZone, setShowSafeZone] = useState(false);

  // Signature pad ref
  const sigRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);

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
    setFile(f);
    clearOutput();
  });

  const handleRender = async () => {
    setBusy(true);
    setError(null);
    clearOutput();
    const t0 = performance.now();
    reportStudioTelemetry({ toolId: "mockup-frame-studio", mode, status: "running", inputBytes: file?.size });

    try {
      if (mode === "signature") {
        if (file) {
          // Extract dark ink from white paper photo into transparent PNG
          const src = await decodeImageToCanvas(file);
          const ctx = src.getContext("2d");
          if (ctx) {
            const img = ctx.getImageData(0, 0, src.width, src.height);
            const d = img.data;
            for (let i = 0; i < d.length; i += 4) {
              const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
              if (lum > 185) d[i + 3] = 0;
              else {
                d[i] = 15; d[i + 1] = 20; d[i + 2] = 40;
              }
            }
            ctx.putImageData(img, 0, 0);
          }
          const exp = await exportCanvasToFormat(src, "png", 1);
          setOutput(makeJobOutput("extracted-signature.png", exp.bytes, "image/png"));
        } else {
          const pad = sigRef.current;
          if (!pad) throw new Error("Signature pad unavailable.");
          const exp = await exportCanvasToFormat(pad, "png", 1);
          setOutput(makeJobOutput("signature-transparent.png", exp.bytes, "image/png"));
        }
        return;
      }

      if (!file && mode !== "social") throw new Error("Upload a source screenshot or photo first.");
      const srcCanvas = file ? await decodeImageToCanvas(file, 2400) : null;
      const out = document.createElement("canvas");
      const ctx = out.getContext("2d");
      if (!ctx) throw new Error("Canvas context unavailable.");

      const paintGradient = (w: number, h: number) => {
        const g = ctx.createLinearGradient(0, 0, w, h);
        if (bgTheme === "sunset") {
          g.addColorStop(0, "#7c3aed");
          g.addColorStop(0.5, "#ec4899");
          g.addColorStop(1, "#f97316");
        } else if (bgTheme === "aurora") {
          g.addColorStop(0, "#0f172a");
          g.addColorStop(0.5, "#06b6d4");
          g.addColorStop(1, "#6366f1");
        } else {
          g.addColorStop(0, "#0d091a");
          g.addColorStop(1, "#2e1065");
        }
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      };

      if (mode === "social") {
        const spec = SOCIAL_PRESETS[socialPreset];
        out.width = spec.w;
        out.height = spec.h;
        paintGradient(out.width, out.height);
        if (srcCanvas) {
          const s = Math.min(out.width / srcCanvas.width, out.height / srcCanvas.height);
          const dw = srcCanvas.width * s;
          const dh = srcCanvas.height * s;
          ctx.drawImage(srcCanvas, (out.width - dw) / 2, (out.height - dh) / 2, dw, dh);
        }
        if (bottomText.trim()) {
          ctx.fillStyle = "rgba(10,8,19,0.75)";
          ctx.fillRect(0, out.height - 110, out.width, 110);
          ctx.fillStyle = "#ffffff";
          ctx.font = "bold 44px sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(bottomText, out.width / 2, out.height - 42);
        }
        if (showSafeZone) {
          ctx.strokeStyle = "#22d3ee";
          ctx.setLineDash([12, 8]);
          ctx.lineWidth = 4;
          ctx.strokeRect(out.width * 0.1, out.height * 0.12, out.width * 0.8, out.height * 0.76);
        }
      } else if (mode === "overlay" && srcCanvas) {
        out.width = srcCanvas.width;
        out.height = srcCanvas.height;
        ctx.drawImage(srcCanvas, 0, 0);
        const fontSize = Math.max(24, Math.round(out.width * 0.065));
        ctx.font = `900 ${fontSize}px Impact, sans-serif`;
        ctx.textAlign = "center";
        if (watermarkMode) {
          ctx.save();
          ctx.translate(out.width / 2, out.height / 2);
          ctx.rotate(-0.45);
          ctx.fillStyle = "rgba(255,255,255,0.28)";
          ctx.fillText(topText || "ZENODECK", 0, 0);
          ctx.restore();
        } else {
          const drawMemeLine = (txt: string, y: number) => {
            if (!txt.trim()) return;
            ctx.lineWidth = Math.max(3, fontSize * 0.12);
            ctx.strokeStyle = "#000000";
            ctx.fillStyle = "#ffffff";
            ctx.strokeText(txt.toUpperCase(), out.width / 2, y);
            ctx.fillText(txt.toUpperCase(), out.width / 2, y);
          };
          drawMemeLine(topText, fontSize + 18);
          drawMemeLine(bottomText, out.height - 24);
        }
      } else if (srcCanvas && mode === "frames" && frameKind === "passport") {
        // 4x6 printable passport sheet (1200x1800 @ 300dpi) with 6 tiles
        out.width = 1200;
        out.height = 1800;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, 1200, 1800);
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 2; c++) {
            const tx = 75 + c * 550;
            const ty = 75 + r * 550;
            ctx.drawImage(srcCanvas, tx, ty, 500, 500);
            ctx.strokeStyle = "#cbd5e1";
            ctx.strokeRect(tx, ty, 500, 500);
          }
        }
      } else if (srcCanvas && mode === "frames" && frameKind === "polaroid") {
        const pad = Math.round(srcCanvas.width * 0.07);
        const bottomPad = Math.round(srcCanvas.width * 0.24);
        out.width = srcCanvas.width + pad * 2;
        out.height = srcCanvas.height + pad + bottomPad;
        ctx.fillStyle = "#fafaf9";
        ctx.fillRect(0, 0, out.width, out.height);
        ctx.drawImage(srcCanvas, pad, pad);
        if (bottomText.trim()) {
          ctx.fillStyle = "#1e293b";
          ctx.font = `600 ${Math.max(20, Math.round(out.width * 0.045))}px sans-serif`;
          ctx.textAlign = "center";
          ctx.fillText(bottomText, out.width / 2, out.height - bottomPad * 0.42);
        }
      } else if (srcCanvas) {
        const chromeH = frameKind === "phone" ? 28 : 48;
        out.width = srcCanvas.width + paddingPx * 2;
        out.height = srcCanvas.height + paddingPx * 2 + chromeH;
        paintGradient(out.width, out.height);

        const winX = paddingPx;
        const winY = paddingPx;
        const winW = srcCanvas.width;
        const winH = srcCanvas.height + chromeH;

        ctx.save();
        ctx.shadowColor = "rgba(0,0,0,0.55)";
        ctx.shadowBlur = 42;
        ctx.shadowOffsetY = 18;
        ctx.fillStyle = frameKind === "windows" ? "#1e293b" : "#111827";
        ctx.beginPath();
        ctx.roundRect(winX, winY, winW, winH, cornerRadius);
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(winX, winY, winW, winH, cornerRadius);
        ctx.clip();

        // Titlebar chrome
        ctx.fillStyle = frameKind === "windows" ? "#0f172a" : "#1f2937";
        ctx.fillRect(winX, winY, winW, chromeH);
        if (frameKind === "macos" || frameKind === "browser") {
          ["#ef4444", "#f59e0b", "#10b981"].forEach((color, idx) => {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(winX + 22 + idx * 20, winY + chromeH / 2, 6, 0, Math.PI * 2);
            ctx.fill();
          });
        }
        ctx.drawImage(srcCanvas, winX, winY + chromeH);
        ctx.restore();
      }

      const exp = await exportCanvasToFormat(out, "png", 1);
      setOutput(makeJobOutput(`zenodeck-${mode}-${Date.now()}.png`, exp.bytes, "image/png"));
      reportStudioTelemetry(
        {
          toolId: "mockup-frame-studio",
          mode,
          status: "done",
          durationMs: Math.round(performance.now() - t0),
          outputBytes: exp.bytes.byteLength,
        },
        `[MOCKUP STUDIO] Rendered ${mode} in ${Math.round(performance.now() - t0)}ms`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to compose frame.");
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
        if (m === "frames" && frameKind !== "polaroid" && frameKind !== "passport") {
          setFrameKind("polaroid");
        } else if (m === "mockups" && (frameKind === "polaroid" || frameKind === "passport")) {
          setFrameKind("macos");
        }
        clearOutput();
        setError(null);
      }}
      engineLabel="Client Mockup, Passport & Signature Studio"
      error={error}
      onDismissError={() => setError(null)}
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-4">
          {mode === "signature" ? (
            <div className="space-y-4">
              <DropZone
                accept="image/*"
                file={file}
                onFile={setFile}
                onClear={() => setFile(null)}
                label="Optional: Upload White-Paper Signature Photo to Extract Ink"
                hint="Or draw a fresh transparent PNG signature below"
              />
              {!file && (
                <div className="panel-hud rounded-tactile border border-border/70 bg-card/50 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold uppercase text-foreground">Signature Drawing Canvas</span>
                    <button
                      type="button"
                      onClick={() => {
                        const c = sigRef.current;
                        c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
                      }}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-border/70 px-2.5 font-mono text-[10px]"
                    >
                      <Trash2 className="size-3" /> Clear
                    </button>
                  </div>
                  <canvas
                    ref={sigRef}
                    width={640}
                    height={220}
                    onPointerDown={(e) => {
                      const c = sigRef.current;
                      const ctx = c?.getContext("2d");
                      if (!c || !ctx) return;
                      const r = c.getBoundingClientRect();
                      ctx.strokeStyle = "#0f172a";
                      ctx.lineWidth = 3.5;
                      ctx.lineCap = "round";
                      ctx.beginPath();
                      ctx.moveTo(((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height);
                      drawingRef.current = true;
                    }}
                    onPointerMove={(e) => {
                      if (!drawingRef.current) return;
                      const c = sigRef.current;
                      const ctx = c?.getContext("2d");
                      if (!c || !ctx) return;
                      const r = c.getBoundingClientRect();
                      ctx.lineTo(((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height);
                      ctx.stroke();
                    }}
                    onPointerUp={() => {
                      drawingRef.current = false;
                    }}
                    onPointerLeave={() => {
                      drawingRef.current = false;
                    }}
                    className="w-full h-44 rounded-xl border border-primary/30 bg-white touch-none cursor-crosshair"
                  />
                </div>
              )}
            </div>
          ) : (
            <DropZone
              accept="image/*"
              file={file}
              onFile={(f) => {
                setFile(f);
                clearOutput();
              }}
              onClear={() => {
                setFile(null);
                clearOutput();
              }}
              label={mode === "social" ? "Optional: Upload Hero Image (or build gradient social card)" : "Drop Screenshot or Photo"}
            />
          )}
        </div>

        <div className="lg:col-span-5 space-y-4">
          <ParamPanel title="Frame & Canvas Presets">
            {(mode === "mockups" || mode === "frames") && (
              <ParamSelect
                label="Frame Style"
                value={frameKind}
                onChange={(v) => setFrameKind(v as typeof frameKind)}
                options={[
                  { value: "macos", label: "macOS Window Traffic Lights" },
                  { value: "browser", label: "Browser Mockup Bar" },
                  { value: "windows", label: "Windows Dark Frame" },
                  { value: "phone", label: "Phone Vertical Mockup" },
                  { value: "polaroid", label: "Polaroid Instant Photo" },
                  { value: "passport", label: "4×6 Printable Passport Grid (6 tiles)" },
                ]}
              />
            )}

            {(mode === "mockups" || mode === "social") && (
              <ParamSelect
                label="Ambient Backdrop Gradient"
                value={bgTheme}
                onChange={(v) => setBgTheme(v as typeof bgTheme)}
                options={[
                  { value: "obsidian", label: "ZenoDeck Obsidian Violet" },
                  { value: "aurora", label: "Aurora Cyan / Indigo" },
                  { value: "sunset", label: "Neon Sunset Plasma" },
                ]}
              />
            )}

            {mode === "mockups" && (
              <>
                <ParamSlider label="Backdrop Padding" value={paddingPx} min={12} max={120} display={(v) => `${v}px`} onChange={setPaddingPx} />
                <ParamSlider label="Corner Radius" value={cornerRadius} min={0} max={42} display={(v) => `${v}px`} onChange={setCornerRadius} />
              </>
            )}

            {mode === "social" && (
              <>
                <ParamSelect
                  label="Social Dimension Preset"
                  value={socialPreset}
                  onChange={setSocialPreset}
                  options={Object.entries(SOCIAL_PRESETS).map(([k, v]) => ({ value: k, label: v.label }))}
                />
                <ParamToggle label="Render Safe-Zone Guide Overlay" checked={showSafeZone} onChange={setShowSafeZone} />
              </>
            )}

            {(mode === "overlay" || mode === "frames" || mode === "social") && (
              <div className="space-y-2">
                {mode === "overlay" && (
                  <>
                    <ParamToggle label="Diagonal Watermark Pattern" checked={watermarkMode} onChange={setWatermarkMode} />
                    <input
                      type="text"
                      value={topText}
                      onChange={(e) => setTopText(e.target.value)}
                      placeholder="Top Caption / Watermark Text"
                      className="min-h-[44px] w-full rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs"
                    />
                  </>
                )}
                <input
                  type="text"
                  value={bottomText}
                  onChange={(e) => setBottomText(e.target.value)}
                  placeholder="Bottom Caption / Subtitle"
                  className="min-h-[44px] w-full rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs"
                />
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRender()}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-tactile bg-gradient-to-r from-primary to-plasma px-5 font-display text-xs font-bold uppercase tracking-[0.18em] text-white shadow-tactile disabled:opacity-45 cursor-pointer"
            >
              {busy ? "Rendering..." : "Export Framed Asset"}
            </button>
          </ParamPanel>

          {output && <OutputCard output={output} badge="FRAMED PNG" onClear={clearOutput} />}
        </div>
      </div>
    </StudioFrame>
  );
}
