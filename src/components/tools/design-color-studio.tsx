"use client";

import { useState } from "react";
import { Palette, Eye, Sparkles, Copy, Shuffle } from "lucide-react";
import { StudioFrame } from "@/components/tools/studio-frame";
import type { StudioModeOption } from "@/components/tools/studio-mode-bar";
import { ParamPanel, ParamSelect, ParamSlider } from "@/components/audio/param-controls";
import { useStudioMode, reportStudioTelemetry } from "@/hooks/useStudioMode";
import { setClipboardText } from "@/lib/clipboard";
import {
  analyzeColorString,
  buildHarmonicPalette,
  checkPairWcagContrast,
  kelvinToHex,
  mixTwoColors,
} from "@/lib/design/design-color-engine";

type ColorMode = "converter" | "contrast" | "palette";
const VALID_MODES: readonly ColorMode[] = ["converter", "contrast", "palette"];

const MODE_OPTIONS: StudioModeOption<ColorMode>[] = [
  { id: "converter", label: "Convert, Mix & Kelvin", icon: Palette, description: "HEX / RGB / HSL / OKLCH / Display-P3 gamut converter, color mixer & Kelvin swatch." },
  { id: "contrast", label: "WCAG Contrast & Vision", icon: Eye, description: "WCAG 2.1 AA/AAA ratio checker & protanopia / deuteranopia / tritanopia simulation." },
  { id: "palette", label: "Harmonic & Dark Scales", icon: Sparkles, description: "OKLCH complementary, analogous & 6-step dark-mode UI palette generator." },
];

type VisionSim = "normal" | "protanopia" | "deuteranopia" | "tritanopia" | "achromatopsia";

const VISION_FILTERS: Record<VisionSim, string> = {
  normal: "none",
  protanopia: "sepia(0.35) saturate(1.6) hue-rotate(-18deg)",
  deuteranopia: "sepia(0.42) saturate(1.4) hue-rotate(15deg)",
  tritanopia: "sepia(0.28) saturate(1.5) hue-rotate(140deg)",
  achromatopsia: "grayscale(1)",
};

export function DesignColorStudio() {
  const [mode, setMode] = useStudioMode<ColorMode>(VALID_MODES, "converter");
  const [colorInput, setColorInput] = useState("#8b5cf6");
  const [fgColor, setFgColor] = useState("#f8fafc");
  const [bgColor, setBgColor] = useState("#1e1b4b");
  const [mixColorB, setMixColorB] = useState("#22d3ee");
  const [mixRatio, setMixRatio] = useState(35);
  const [kelvin, setKelvin] = useState(5500);
  const [vision, setVision] = useState<VisionSim>("normal");
  const [error, setError] = useState<string | null>(null);

  let analysis: ReturnType<typeof analyzeColorString> | null = null;
  let contrast: ReturnType<typeof checkPairWcagContrast> | null = null;
  try {
    analysis = analyzeColorString(colorInput);
  } catch (err) {
    if (!error) analysis = null;
    void err;
  }
  try {
    contrast = checkPairWcagContrast(fgColor, bgColor);
  } catch {
    contrast = null;
  }

  const activeHex = analysis?.hex ?? "#8b5cf6";
  const mixedHex = mixTwoColors(activeHex, mixColorB, mixRatio / 100);
  const kelvinHex = kelvinToHex(kelvin);
  const palette = buildHarmonicPalette(activeHex);

  const copyColor = (value: string, tag: string) => {
    setError(null);
    setClipboardText(value);
    reportStudioTelemetry({ toolId: "design-color-studio", mode, status: "done" }, `Copied ${tag}: ${value}`);
  };

  const handleRandomColor = () => {
    const rand = `#${Math.floor(Math.random() * 0xffffff)
      .toString(16)
      .padStart(6, "0")}`;
    setColorInput(rand);
    reportStudioTelemetry({ toolId: "design-color-studio", mode, status: "done" }, `Generated random color ${rand}`);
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
      engineLabel="culori OKLCH & Display-P3 Gamut Engine"
      error={error}
      onDismissError={() => setError(null)}
    >
      {mode === "converter" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <ParamPanel title="Color Inspector">
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  aria-label="Pick primary color"
                  value={activeHex}
                  onChange={(e) => setColorInput(e.target.value)}
                  className="h-11 w-14 cursor-pointer rounded-lg border border-white/15 bg-black/40 p-1"
                />
                <input
                  type="text"
                  value={colorInput}
                  onChange={(e) => setColorInput(e.target.value)}
                  placeholder="#8b5cf6 or oklch(60% 0.22 290)"
                  className="min-h-[44px] flex-1 rounded-xl border border-white/10 bg-black/50 px-3 font-mono text-base text-slate-100 sm:text-xs"
                />
                <button
                  type="button"
                  onClick={handleRandomColor}
                  aria-label="Randomize color"
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10"
                >
                  <Shuffle className="h-4 w-4" />
                </button>
              </div>
              <ParamSlider label={`Mix With ${mixColorB}`} value={mixRatio} min={0} max={100} display={(v) => `${v}%`} onChange={setMixRatio} />
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Pick second mix color"
                  value={mixColorB}
                  onChange={(e) => setMixColorB(e.target.value)}
                  className="h-9 w-11 cursor-pointer rounded border border-white/15 bg-black/40"
                />
                <div className="h-9 flex-1 rounded-lg border border-white/10" style={{ background: mixedHex }} />
                <button
                  type="button"
                  onClick={() => copyColor(mixedHex, "mixed HEX")}
                  className="min-h-[36px] rounded-lg border border-white/10 px-2.5 font-mono text-xs text-slate-200 hover:bg-white/10"
                >
                  {mixedHex}
                </button>
              </div>
              <ParamSlider label="Kelvin Temp" value={kelvin} min={1500} max={14000} step={100} display={(v) => `${v}K`} onChange={setKelvin} />
              <div className="flex items-center justify-between rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="h-5 w-5 rounded border border-white/20" style={{ backgroundColor: kelvinHex }} />
                  <span className="font-mono text-slate-300">{kelvin}K → {kelvinHex}</span>
                </div>
                <button type="button" onClick={() => copyColor(kelvinHex, "Kelvin HEX")} className="text-violet-300 hover:underline">
                  Copy
                </button>
              </div>
            </ParamPanel>
          </div>

          <div className="space-y-4 lg:col-span-7">
            <div
              className="flex min-h-[120px] items-end justify-between rounded-2xl border border-white/10 p-4 shadow-inner"
              style={{ backgroundColor: activeHex }}
            >
              <span className="rounded-lg bg-black/70 px-2.5 py-1 font-mono text-xs text-white backdrop-blur">
                Luminance {analysis?.luminance ?? "—"} · sRGB {analysis?.inSrgbGamut ? "Yes" : "Clipped"} · P3 {analysis?.inP3Gamut ? "Yes" : "No"}
              </span>
              <span className="rounded-lg bg-black/70 px-2.5 py-1 font-mono text-xs text-white backdrop-blur">
                vs White {analysis?.contrastVsWhite ?? "—"}:1 · vs Black {analysis?.contrastVsBlack ?? "—"}:1
              </span>
            </div>

            {analysis ? (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {[
                  ["HEX", analysis.hex],
                  ["RGB", analysis.rgbCss],
                  ["HSL", analysis.hslCss],
                  ["OKLCH", analysis.oklchCss],
                ].map(([label, val]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => copyColor(val, label)}
                    className="flex min-h-[44px] items-center justify-between rounded-xl border border-white/10 bg-black/40 px-3.5 py-2 text-left hover:border-violet-400/40"
                  >
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</div>
                      <div className="font-mono text-xs text-slate-200">{val}</div>
                    </div>
                    <Copy className="h-3.5 w-3.5 text-slate-400" />
                  </button>
                ))}
              </div>
            ) : (
              <p className="rounded-xl border border-amber-500/30 bg-amber-950/30 p-3 text-xs text-amber-300">
                Enter any valid CSS color (e.g. #8b5cf6, rgb(34 211 238), hsl(210 90% 55%), oklch(65% 0.2 280)).
              </p>
            )}
          </div>
        </div>
      )}

      {mode === "contrast" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <ParamPanel title="Foreground & Background">
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 text-xs text-slate-400">
                  Foreground Text
                  <div className="flex items-center gap-2">
                    <input type="color" value={fgColor} onChange={(e) => setFgColor(e.target.value)} className="h-10 w-10 rounded border border-white/15 bg-black/40" />
                    <input type="text" value={fgColor} onChange={(e) => setFgColor(e.target.value)} className="min-h-[44px] w-full rounded-lg border border-white/10 bg-black/50 px-2 font-mono text-base text-slate-200 sm:text-xs" />
                  </div>
                </label>
                <label className="space-y-1 text-xs text-slate-400">
                  Background Surface
                  <div className="flex items-center gap-2">
                    <input type="color" value={bgColor} onChange={(e) => setBgColor(e.target.value)} className="h-10 w-10 rounded border border-white/15 bg-black/40" />
                    <input type="text" value={bgColor} onChange={(e) => setBgColor(e.target.value)} className="min-h-[44px] w-full rounded-lg border border-white/10 bg-black/50 px-2 font-mono text-base text-slate-200 sm:text-xs" />
                  </div>
                </label>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFgColor(bgColor);
                  setBgColor(fgColor);
                }}
                className="min-h-[44px] w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-slate-200 hover:bg-white/10"
              >
                Swap Foreground / Background
              </button>
              <ParamSelect
                label="Vision Simulator"
                value={vision}
                onChange={(v) => setVision(v as VisionSim)}
                options={[
                  { value: "normal", label: "Trichromatic (Normal)" },
                  { value: "protanopia", label: "Protanopia (Red-Blind Sim)" },
                  { value: "deuteranopia", label: "Deuteranopia (Green-Blind Sim)" },
                  { value: "tritanopia", label: "Tritanopia (Blue-Yellow Sim)" },
                  { value: "achromatopsia", label: "Achromatopsia (Monochrome)" },
                ]}
              />
            </ParamPanel>
          </div>

          <div className="space-y-4 lg:col-span-7">
            <div
              className="rounded-2xl border border-white/10 p-6 space-y-2 transition-all"
              style={{ backgroundColor: bgColor, color: fgColor, filter: VISION_FILTERS[vision] }}
            >
              <div className="text-xs font-semibold uppercase tracking-wider opacity-80">
                Simulated Reading Surface ({vision})
              </div>
              <h3 className="text-2xl font-bold">Accessible Typography Specimen</h3>
              <p className="text-sm leading-relaxed">
                WCAG 2.1 requires 4.5:1 for normal body text and 3.0:1 for large display headings (18pt or 14pt bold).
              </p>
            </div>

            {contrast && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-white/10 bg-black/40 p-3">
                  <div className="text-[10px] uppercase text-slate-500">Contrast Ratio</div>
                  <div className="text-xl font-bold font-mono text-white">{contrast.ratio}:1</div>
                </div>
                {[
                  ["AA Normal", contrast.aaNormal],
                  ["AA Large", contrast.aaLarge],
                  ["AAA Normal", contrast.aaaNormal],
                ].map(([label, pass]) => (
                  <div key={String(label)} className="rounded-xl border border-white/10 bg-black/40 p-3">
                    <div className="text-[10px] uppercase text-slate-500">{label}</div>
                    <div className={`text-sm font-bold ${pass ? "text-emerald-400" : "text-rose-400"}`}>
                      {pass ? "PASS" : "FAIL"}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {mode === "palette" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="color"
              aria-label="Palette seed color"
              value={activeHex}
              onChange={(e) => setColorInput(e.target.value)}
              className="h-11 w-14 rounded-lg border border-white/15 bg-black/40 p-1"
            />
            <input
              type="text"
              value={colorInput}
              onChange={(e) => setColorInput(e.target.value)}
              className="min-h-[44px] w-44 rounded-xl border border-white/10 bg-black/50 px-3 font-mono text-base text-slate-100 sm:text-xs"
            />
            <button
              type="button"
              onClick={handleRandomColor}
              className="min-h-[44px] rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-xs font-medium text-slate-200 hover:bg-white/10"
            >
              Randomize Seed
            </button>
          </div>

          {[
            { title: "Complementary Pair", swatches: palette.complementary },
            { title: "Analogous Triad (-30° / 0° / +30°)", swatches: palette.analogous },
            { title: "OKLCH Dark-Mode Ramp (Light -> Obsidian)", swatches: palette.darkScale },
          ].map((group) => (
            <div key={group.title} className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">{group.title}</div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-6">
                {group.swatches.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => copyColor(hex, "swatch")}
                    className="group overflow-hidden rounded-xl border border-white/10 bg-black/40 text-left transition hover:border-violet-400/50"
                  >
                    <div className="h-14 w-full" style={{ backgroundColor: hex }} />
                    <div className="px-2.5 py-1.5 font-mono text-xs text-slate-200 group-hover:text-white">{hex}</div>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </StudioFrame>
  );
}
