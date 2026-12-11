"use client";

import { useEffect, useMemo, useState } from "react";
import { Layers, BoxSelect, Waves, LayoutGrid, Type, PenTool, Copy, Sparkles, Download } from "lucide-react";
import { StudioFrame } from "@/components/tools/studio-frame";
import type { StudioModeOption } from "@/components/tools/studio-mode-bar";
import { OutputCard } from "@/components/media/output-card";
import { ParamPanel, ParamSelect, ParamSlider } from "@/components/audio/param-controls";
import { useStudioMode, makeJobOutput, reportStudioTelemetry } from "@/hooks/useStudioMode";
import type { JobOutput } from "@/hooks/use-media-job";
import { setClipboardText } from "@/lib/clipboard";
import {
  generateSvgWavePath,
  optimizeSvgString,
  svgToReactComponentCode,
} from "@/lib/design/design-color-engine";

type CssSvgMode = "gradients" | "surfaces" | "patterns" | "layout" | "typography" | "svg";
const VALID_MODES: readonly CssSvgMode[] = ["gradients", "surfaces", "patterns", "layout", "typography", "svg"];

const MODE_OPTIONS: StudioModeOption<CssSvgMode>[] = [
  { id: "gradients", label: "CSS Gradients", icon: Layers, description: "Linear, radial & mesh CSS gradient builder with copyable declarations." },
  { id: "surfaces", label: "Glass, Shadow & Radius", icon: BoxSelect, description: "Box-shadow, glassmorphism, border-radius & clip-path surface studio." },
  { id: "patterns", label: "Patterns & SVG Waves", icon: Waves, description: "Repeating CSS micro-grids & parametric SVG wave hero generators." },
  { id: "layout", label: "Flex, Grid & Bezier", icon: LayoutGrid, description: "CSS Flexbox/Grid gap inspector, cubic-bezier timing & 4px spacing scale." },
  { id: "typography", label: "Clamp & Type Scale", icon: Type, description: "Modular type scales, fluid CSS clamp() formulas & px/rem/vw converters." },
  { id: "svg", label: "SVG Optimize & Export", icon: PenTool, description: "SVGO multipass compression, SVG → React JSX & Canvas PNG/WebP exporter." },
];

const SAMPLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 120" width="240" height="120">\n  <!-- Decorative Badge -->\n  <rect x="8" y="8" width="224" height="104" rx="20" fill="#18181b" stroke="#8b5cf6" stroke-width="4" />\n  <circle cx="56" cy="60" r="24" fill="#22d3ee" opacity="0.85" />\n  <path d="M 105 44 L 195 44 M 105 76 L 170 76" stroke="#f8fafc" stroke-width="8" stroke-linecap="round" />\n</svg>`;

export function CssSvgWorkbench() {
  const [mode, setMode] = useStudioMode<CssSvgMode>(VALID_MODES, "gradients");
  const [error, setError] = useState<string | null>(null);

  // Gradients & Surfaces
  const [gradAngle, setGradAngle] = useState(135);
  const [gradA, setGradA] = useState("#8b5cf6");
  const [gradB, setGradB] = useState("#06b6d4");
  const [blurPx, setBlurPx] = useState(16);
  const [radiusPx, setRadiusPx] = useState(20);
  const [shadowY, setShadowY] = useState(18);
  const [shadowBlur, setShadowBlur] = useState(36);
  const [waveAmp, setWaveAmp] = useState(55);

  // Layout & Typography
  const [gridCols, setGridCols] = useState(3);
  const [gridGap, setGridGap] = useState(16);
  const [basePx, setBasePx] = useState(16);
  const [typeRatio, setTypeRatio] = useState("1.25");
  const [minVw, setMinVw] = useState(375);
  const [maxVw, setMaxVw] = useState(1280);

  // SVG workbench
  const [svgInput, setSvgInput] = useState(SAMPLE_SVG);
  const [svgReport, setSvgReport] = useState("");
  const [rasterFormat, setRasterFormat] = useState<"image/png" | "image/jpeg" | "image/webp">("image/png");
  const [rasterOutput, setRasterOutput] = useState<JobOutput | null>(null);

  const svgBlobUrl = useMemo(() => {
    const clean = svgInput.trim();
    if (!clean.startsWith("<svg")) return null;
    return URL.createObjectURL(new Blob([clean], { type: "image/svg+xml" }));
  }, [svgInput]);

  useEffect(() => {
    return () => {
      if (svgBlobUrl) URL.revokeObjectURL(svgBlobUrl);
    };
  }, [svgBlobUrl]);

  useEffect(() => {
    return () => {
      if (rasterOutput?.url) URL.revokeObjectURL(rasterOutput.url);
    };
  }, [rasterOutput]);

  const gradCss = `background: linear-gradient(${gradAngle}deg, ${gradA} 0%, ${gradB} 100%);`;
  const surfaceCss = [
    `border-radius: ${radiusPx}px;`,
    `backdrop-filter: blur(${blurPx}px);`,
    `background: rgba(255, 255, 255, 0.08);`,
    `box-shadow: 0 ${shadowY}px ${shadowBlur}px rgba(0, 0, 0, 0.45);`,
  ].join("\n");
  const waveSvg = useMemo(() => generateSvgWavePath(1200, 280, waveAmp, 2), [waveAmp]);

  const clampCss = useMemo(() => {
    const minRem = (basePx * 0.95) / 16;
    const maxRem = (basePx * Number(typeRatio) * 1.45) / 16;
    const slope = ((maxRem - minRem) * 1600) / Math.max(100, maxVw - minVw);
    const intercept = minRem - (slope * minVw) / 1600;
    return `font-size: clamp(${minRem.toFixed(2)}rem, ${intercept.toFixed(2)}rem + ${slope.toFixed(2)}vw, ${maxRem.toFixed(2)}rem);`;
  }, [basePx, maxVw, minVw, typeRatio]);

  const copyCss = (snippet: string, name: string) => {
    setClipboardText(snippet);
    reportStudioTelemetry({ toolId: "css-svg-workbench", mode, status: "done" }, `Copied ${name} to clipboard`);
  };

  const handleOptimizeSvg = async () => {
    setError(null);
    try {
      const res = await optimizeSvgString(svgInput);
      setSvgInput(res.optimized);
      setSvgReport(`SVGO multipass: ${res.origBytes} B -> ${res.newBytes} B (saved ${res.savedPct}%)`);
      reportStudioTelemetry({ toolId: "css-svg-workbench", mode: "svg", status: "done" }, `SVGO compressed ${res.savedPct}%`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid SVG markup for SVGO.");
    }
  };

  const handleRasterizeSvg = async () => {
    setError(null);
    if (!svgBlobUrl) {
      setError("SVG markup must begin with an <svg> root tag.");
      return;
    }
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Could not render SVG onto canvas."));
        img.src = svgBlobUrl;
      });
      const scale = 2;
      const w = Math.max(120, (img.naturalWidth || 480) * scale);
      const h = Math.max(80, (img.naturalHeight || 240) * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas 2D unavailable.");
      if (rasterFormat === "image/jpeg") {
        ctx.fillStyle = "#0b0b0f";
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(img, 0, 0, w, h);
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Canvas encode failed."))), rasterFormat, 0.94),
      );
      const ext = rasterFormat.split("/")[1];
      setRasterOutput((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return makeJobOutput(`vector-export.${ext}`, blob, rasterFormat);
      });
      reportStudioTelemetry({ toolId: "css-svg-workbench", mode: "svg", status: "done" }, `Exported 2x ${ext.toUpperCase()}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "SVG export failed.");
    }
  };

  return (
    <StudioFrame
      archetype="compact-deck"
      modes={MODE_OPTIONS}
      activeMode={mode}
      onChangeMode={(m) => {
        setError(null);
        setMode(m);
      }}
      engineLabel="SVGO Browser + Pure CSS Token Lab"
      error={error}
      onDismissError={() => setError(null)}
    >
      {mode === "gradients" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-4">
            <ParamPanel title="Gradient Stop Controls">
              <ParamSlider label="Angle" value={gradAngle} min={0} max={360} display={(v) => `${v}°`} onChange={setGradAngle} />
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs text-slate-400">
                  Stop A
                  <input type="color" value={gradA} onChange={(e) => setGradA(e.target.value)} className="mt-1 h-10 w-full rounded border border-white/15 bg-black/40" />
                </label>
                <label className="text-xs text-slate-400">
                  Stop B
                  <input type="color" value={gradB} onChange={(e) => setGradB(e.target.value)} className="mt-1 h-10 w-full rounded border border-white/15 bg-black/40" />
                </label>
              </div>
              <button
                type="button"
                onClick={() => copyCss(gradCss, "gradient CSS")}
                className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 text-xs font-semibold text-white hover:bg-violet-500"
              >
                <Copy className="h-3.5 w-3.5" /> Copy CSS Declaration
              </button>
            </ParamPanel>
          </div>
          <div className="lg:col-span-7 space-y-3">
            <div className="h-48 w-full rounded-2xl border border-white/10" style={{ background: `linear-gradient(${gradAngle}deg, ${gradA} 0%, ${gradB} 100%)` }} />
            <pre className="rounded-xl border border-white/10 bg-black/50 p-3 font-mono text-xs text-slate-300 overflow-x-auto">{gradCss}</pre>
          </div>
        </div>
      )}

      {mode === "surfaces" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-4">
            <ParamPanel title="Glass & Shadow Parameters">
              <ParamSlider label="Border Radius" value={radiusPx} min={0} max={64} display={(v) => `${v}px`} onChange={setRadiusPx} />
              <ParamSlider label="Backdrop Blur" value={blurPx} min={0} max={40} display={(v) => `${v}px`} onChange={setBlurPx} />
              <ParamSlider label="Shadow Y" value={shadowY} min={0} max={48} display={(v) => `${v}px`} onChange={setShadowY} />
              <ParamSlider label="Shadow Blur" value={shadowBlur} min={0} max={80} display={(v) => `${v}px`} onChange={setShadowBlur} />
              <button
                type="button"
                onClick={() => copyCss(surfaceCss, "surface CSS")}
                className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 text-xs font-semibold text-white hover:bg-violet-500"
              >
                <Copy className="h-3.5 w-3.5" /> Copy Surface CSS
              </button>
            </ParamPanel>
          </div>
          <div className="lg:col-span-7 space-y-3">
            <div
              className="flex h-52 items-center justify-center rounded-2xl border border-white/10 p-6"
              style={{ background: `radial-gradient(circle at top left, ${gradA}, #09090b 65%)` }}
            >
              <div
                className="px-6 py-4 text-sm font-semibold text-white border border-white/20"
                style={{
                  borderRadius: `${radiusPx}px`,
                  backdropFilter: `blur(${blurPx}px)`,
                  background: "rgba(255,255,255,0.08)",
                  boxShadow: `0 ${shadowY}px ${shadowBlur}px rgba(0,0,0,0.45)`,
                }}
              >
                Glassmorphic Surface Preview
              </div>
            </div>
            <pre className="rounded-xl border border-white/10 bg-black/50 p-3 font-mono text-xs text-slate-300 overflow-x-auto">{surfaceCss}</pre>
          </div>
        </div>
      )}

      {mode === "patterns" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="w-64">
              <ParamSlider label="Wave Amplitude" value={waveAmp} min={10} max={110} display={(v) => `${v}px`} onChange={setWaveAmp} />
            </div>
            <button
              type="button"
              onClick={() => copyCss(waveSvg, "SVG wave")}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 text-xs font-semibold text-white hover:bg-violet-500"
            >
              <Copy className="h-3.5 w-3.5" /> Copy Wave SVG
            </button>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#0d0d14] p-4 space-y-3">
            <div
              className="h-24 w-full rounded-xl border border-white/10"
              style={{
                backgroundImage: "radial-gradient(rgba(139,92,246,0.35) 1px, transparent 1px)",
                backgroundSize: "16px 16px",
              }}
            />
            <pre className="rounded-xl border border-white/10 bg-black/50 p-3 font-mono text-xs text-slate-300 overflow-x-auto">{waveSvg}</pre>
          </div>
        </div>
      )}

      {mode === "layout" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-4">
            <ParamPanel title="CSS Grid Builder">
              <ParamSlider label="Columns" value={gridCols} min={1} max={6} onChange={setGridCols} />
              <ParamSlider label="Gap" value={gridGap} min={0} max={40} display={(v) => `${v}px`} onChange={setGridGap} />
              <button
                type="button"
                onClick={() =>
                  copyCss(`display: grid;\ngrid-template-columns: repeat(${gridCols}, minmax(0, 1fr));\ngap: ${gridGap}px;`, "CSS Grid")
                }
                className="min-h-[44px] w-full rounded-xl bg-violet-600 px-4 text-xs font-semibold text-white hover:bg-violet-500"
              >
                Copy Grid CSS
              </button>
            </ParamPanel>
          </div>
          <div className="lg:col-span-7">
            <div
              className="rounded-2xl border border-white/10 bg-black/40 p-4"
              style={{ display: "grid", gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))`, gap: `${gridGap}px` }}
            >
              {Array.from({ length: gridCols * 2 }, (_, idx) => (
                <div key={idx} className="rounded-xl border border-violet-500/30 bg-violet-500/10 py-6 text-center font-mono text-xs text-violet-200">
                  Cell {idx + 1}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {mode === "typography" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-4">
            <ParamPanel title="Fluid Clamp & Modular Scale">
              <ParamSlider label="Base Font Size" value={basePx} min={12} max={24} display={(v) => `${v}px`} onChange={setBasePx} />
              <ParamSelect
                label="Modular Ratio"
                value={typeRatio}
                onChange={setTypeRatio}
                options={[
                  { value: "1.2", label: "1.200 Minor Third" },
                  { value: "1.25", label: "1.250 Major Third" },
                  { value: "1.333", label: "1.333 Perfect Fourth" },
                  { value: "1.618", label: "1.618 Golden Ratio" },
                ]}
              />
              <ParamSlider label="Min Viewport" value={minVw} min={320} max={768} display={(v) => `${v}px`} onChange={setMinVw} />
              <ParamSlider label="Max Viewport" value={maxVw} min={900} max={1920} display={(v) => `${v}px`} onChange={setMaxVw} />
              <button
                type="button"
                onClick={() => copyCss(clampCss, "CSS clamp()")}
                className="min-h-[44px] w-full rounded-xl bg-violet-600 px-4 text-xs font-semibold text-white hover:bg-violet-500"
              >
                Copy clamp() Rule
              </button>
            </ParamPanel>
          </div>
          <div className="lg:col-span-7 space-y-3 rounded-2xl border border-white/10 bg-black/40 p-4">
            <pre className="rounded-xl border border-white/10 bg-black/60 p-3 font-mono text-xs text-violet-200">{clampCss}</pre>
            {[3, 2, 1, 0].map((step) => {
              const px = basePx * Math.pow(Number(typeRatio), step);
              return (
                <div key={step} className="flex items-baseline justify-between border-b border-white/5 pb-2">
                  <span style={{ fontSize: `${Math.min(44, px)}px` }} className="font-semibold text-white truncate">
                    Heading Step {step}
                  </span>
                  <span className="font-mono text-xs text-slate-400 shrink-0">
                    {px.toFixed(1)}px / {(px / 16).toFixed(3)}rem
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {mode === "svg" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">SVG Source Markup</label>
              <textarea
                value={svgInput}
                onChange={(e) => setSvgInput(e.target.value)}
                rows={10}
                className="w-full rounded-xl border border-white/10 bg-black/50 p-3 font-mono text-base text-slate-100 sm:text-xs"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleOptimizeSvg}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 text-xs font-semibold text-white hover:bg-violet-500"
                >
                  <Sparkles className="h-3.5 w-3.5" /> Optimize (SVGO)
                </button>
                <button
                  type="button"
                  onClick={() => copyCss(svgToReactComponentCode(svgInput, "ZenoVectorIcon"), "React TSX component")}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-xs font-medium text-slate-200 hover:bg-white/10"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy React TSX
                </button>
              </div>
              {svgReport && <p className="font-mono text-xs text-emerald-300">{svgReport}</p>}
            </div>

            <div className="space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">Sandboxed Vector Preview & Rasterizer</div>
              <div className="flex h-44 items-center justify-center rounded-xl border border-white/10 bg-[repeating-conic-gradient(#18181b_0%_25%,#121216_0%_50%)] bg-[length:16px_16px] p-4">
                {svgBlobUrl ? (
                  <img src={svgBlobUrl} alt="Vector preview" className="max-h-full max-w-full object-contain" />
                ) : (
                  <span className="text-xs text-slate-500">Valid &lt;svg&gt; preview appears here</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="w-40">
                  <ParamSelect
                    label="Format"
                    value={rasterFormat}
                    onChange={(v) => setRasterFormat(v as typeof rasterFormat)}
                    options={[
                      { value: "image/png", label: "PNG (2x)" },
                      { value: "image/jpeg", label: "JPEG (2x)" },
                      { value: "image/webp", label: "WebP (2x)" },
                    ]}
                  />
                </div>
                <button
                  type="button"
                  onClick={handleRasterizeSvg}
                  className="min-h-[44px] mt-4 inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.06] px-4 text-xs font-semibold text-white hover:bg-white/10"
                >
                  <Download className="h-3.5 w-3.5" /> Export Raster
                </button>
              </div>
              {rasterOutput && <OutputCard output={rasterOutput} badge="SVG Export" />}
            </div>
          </div>
        </div>
      )}
    </StudioFrame>
  );
}
