"use client";

import { useState, useRef, useEffect, useCallback, type ChangeEvent, type DragEvent } from "react";
import {
  Upload,
  Copy,
  Download,
  Image as ImageIcon,
  Library,
  ArrowLeft,
  TerminalSquare,
  Sparkles,
  Palette,
  Grid,
  Check,
  SlidersHorizontal,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useNavStore } from "@/lib/navigation/nav-store";
import { useWorkstationStore } from "@/hooks/useWorkstationStore";
import { useOffscreenShader } from "@/hooks/useOffscreenShader";
import { nativeSave } from "@/lib/native-save";
import { setClipboardText } from "@/lib/clipboard";
import { PresetSelectorModal, type PresetItem } from "@/components/ui/preset-selector-modal";
import { cn } from "@/lib/utils";
import { ASCII_ARCHIVE, type AsciiCategory } from "@/lib/ascii/data";
import {
  ASCII_TERMINAL_THEMES,
  formatAsciiAsAnsi,
  getTerminalThemeById,
  renderAsciiToCanvas,
  type AsciiRampType,
  type AsciiTerminalTheme,
  type AsciiToken,
} from "@/lib/ascii/ascii-engine";

const ASCII_PRESETS: PresetItem[] = [
  {
    id: "terminal-matrix",
    title: "Terminal Matrix Density",
    subtitle: "High-res 140-col TrueColor Katakana glyphs on Phosphor CRT",
    category: "High Res",
    badge: "140 COLS",
    badgeColor: "emerald",
    engineTier: "turbo",
    params: {
      resolution: 140,
      rampType: "matrix",
      dither: false,
      colorMode: "color",
      themeId: "phosphor",
      invert: false,
      removeBg: false,
    },
    config: {
      resolution: 140,
      rampType: "matrix",
      dither: false,
      colorMode: "color",
      themeId: "phosphor",
      invert: false,
      removeBg: false,
    },
  },
  {
    id: "braille-ultra-hd",
    title: "Braille 2×4 Ultra HD",
    subtitle: "90-col 2×4 Unicode Braille matrix with Floyd-Steinberg dithering",
    category: "Fine Detail",
    badge: "8X DOTS",
    badgeColor: "amber",
    engineTier: "ultra",
    params: {
      resolution: 90,
      rampType: "braille",
      dither: true,
      colorMode: "mono",
      themeId: "champagne",
      invert: false,
      removeBg: false,
    },
    config: {
      resolution: 90,
      rampType: "braille",
      dither: true,
      colorMode: "mono",
      themeId: "champagne",
      invert: false,
      removeBg: false,
    },
  },
  {
    id: "mobile-deck-sticker",
    title: "ZenoTap Deck Sticker",
    subtitle: "Compact 64-col shaded blocks with AI background isolation",
    category: "Mobile IME",
    badge: "IME STICKER",
    badgeColor: "cyan",
    engineTier: "high",
    params: {
      resolution: 64,
      rampType: "blocks",
      dither: false,
      colorMode: "mono",
      themeId: "champagne",
      invert: false,
      removeBg: true,
    },
    config: {
      resolution: 64,
      rampType: "blocks",
      dither: false,
      colorMode: "mono",
      themeId: "champagne",
      invert: false,
      removeBg: true,
    },
  },
  {
    id: "balanced-retro",
    title: "Classic BBS 100",
    subtitle: "70-character tonal ramp with Floyd-Steinberg shading & Amber CRT",
    category: "Retro",
    badge: "CLASSIC",
    badgeColor: "violet",
    engineTier: "standard",
    params: {
      resolution: 100,
      rampType: "detailed",
      dither: true,
      colorMode: "mono",
      themeId: "amber",
      invert: false,
      removeBg: false,
    },
    config: {
      resolution: 100,
      rampType: "detailed",
      dither: true,
      colorMode: "mono",
      themeId: "amber",
      invert: false,
      removeBg: false,
    },
  },
  {
    id: "truecolor-poster",
    title: "TrueColor RGB Poster",
    subtitle: "24-bit RGB color-sampled block art built for PNG poster export",
    category: "Color Art",
    badge: "24-BIT RGB",
    badgeColor: "emerald",
    engineTier: "turbo",
    params: {
      resolution: 120,
      rampType: "blocks",
      dither: true,
      colorMode: "color",
      themeId: "champagne",
      invert: false,
      removeBg: false,
    },
    config: {
      resolution: 120,
      rampType: "blocks",
      dither: true,
      colorMode: "color",
      themeId: "champagne",
      invert: false,
      removeBg: false,
    },
  },
];

const ENGINE_MODES: Array<{ id: AsciiRampType; label: string; hint: string }> = [
  { id: "detailed", label: "Detailed", hint: "70-glyph shading" },
  { id: "braille", label: "Braille HD", hint: "2×4 dot matrix" },
  { id: "standard", label: "Standard", hint: "Classic 10-char" },
  { id: "blocks", label: "Blocks", hint: "░▒▓█ shading" },
  { id: "matrix", label: "Matrix", hint: "Katakana rain" },
];

const PREVIEW_ZOOM_LEVELS = [
  { id: "s", label: "S", fontPx: 7, className: "text-[7px] leading-[8px]" },
  { id: "m", label: "M", fontPx: 10, className: "text-[10px] leading-[12px]" },
  { id: "l", label: "L", fontPx: 13, className: "text-[13px] leading-[16px]" },
] as const;

type PreviewZoomId = (typeof PREVIEW_ZOOM_LEVELS)[number]["id"];

function deriveBaseName(filename?: string): string {
  if (!filename) return "zenodeck";
  return filename.replace(/\.[^/.]+$/, "").replace(/[^a-zA-Z0-9_-]+/g, "_") || "zenodeck";
}

export function AsciiGenerator() {
  const [activeTab, setActiveTab] = useState<"generator" | "archive">("generator");
  const [activeCategory, setActiveCategory] = useState<AsciiCategory | null>(null);

  const [sourceBlob, setSourceBlob] = useState<Blob | null>(null);
  const [activeBlob, setActiveBlob] = useState<Blob | null>(null);
  const [sourceName, setSourceName] = useState<string>("zenodeck");
  const [isDragging, setIsDragging] = useState(false);

  const [removeBgEnabled, setRemoveBgEnabled] = useState(false);
  const [isRemovingBg, setIsRemovingBg] = useState(false);

  const [resolution, setResolution] = useState<number>(100);
  const [rampType, setRampType] = useState<AsciiRampType>("detailed");
  const [contrast, setContrast] = useState<number>(100); // % (50..200)
  const [brightness, setBrightness] = useState<number>(0); // % (-40..+40)
  const [dither, setDither] = useState<boolean>(false);
  const [invert, setInvert] = useState<boolean>(false);
  const [colorMode, setColorMode] = useState<"mono" | "color">("mono");
  const [themeId, setThemeId] = useState<AsciiTerminalTheme["id"]>("champagne");
  const [zoomId, setZoomId] = useState<PreviewZoomId>("s");

  const [asciiArt, setAsciiArt] = useState<string>("");
  const [asciiTokens, setAsciiTokens] = useState<AsciiToken[] | undefined>(undefined);
  const [dimensions, setDimensions] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const [renderError, setRenderError] = useState<string | null>(null);
  const [isPresetModalOpen, setIsPresetModalOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const colorCanvasRef = useRef<HTMLCanvasElement>(null);
  const renderSeqRef = useRef(0);

  const { toast } = useToast();
  const { renderAscii, isProcessing, progress, cancelCurrentTask } = useOffscreenShader();

  const activeTheme = getTerminalThemeById(themeId);
  const activeZoom = PREVIEW_ZOOM_LEVELS.find((z) => z.id === zoomId) ?? PREVIEW_ZOOM_LEVELS[0];

  const loadImageBlob = useCallback(
    (blob: Blob, filename?: string) => {
      const hasImageExt = Boolean(
        filename && /\.(png|jpe?g|webp|gif|bmp|svg|avif|ico|tiff?)$/i.test(filename)
      );
      const isGenericBinary = !blob.type || blob.type === "application/octet-stream";
      if (!blob.type.startsWith("image/") && !(isGenericBinary && hasImageExt)) {
        toast({ title: "Invalid file", description: "Please upload an image file.", variant: "destructive" });
        return;
      }
      setRenderError(null);
      setSourceName(deriveBaseName(filename));
      setSourceBlob(blob);
      setActiveTab("generator");
    },
    [toast]
  );

  // Consume incoming workstation handoff once on mount
  useEffect(() => {
    const handoff = useWorkstationStore.getState().consumeHandoffFile();
    if (handoff?.file) {
      const f =
        handoff.file instanceof File
          ? handoff.file
          : new File([handoff.file], handoff.filename || "handoff.png", {
              type: handoff.mimeType || "image/png",
            });
      if (f.type.startsWith("image/") || !f.type) {
        queueMicrotask(() => {
          loadImageBlob(f, f.name);
        });
      }
    }
  }, [loadImageBlob]);

  // Apply or clear AI background removal whenever sourceBlob or removeBgEnabled changes
  useEffect(() => {
    if (!sourceBlob) {
      queueMicrotask(() => setActiveBlob(null));
      return;
    }

    if (!removeBgEnabled) {
      queueMicrotask(() => {
        setIsRemovingBg(false);
        setActiveBlob(sourceBlob);
      });
      return;
    }

    let cancelled = false;
    queueMicrotask(() => setIsRemovingBg(true));

    import("@imgly/background-removal")
      .then(({ removeBackground }) => removeBackground(sourceBlob))
      .then((cutoutBlob) => {
        if (!cancelled) {
          setActiveBlob(cutoutBlob);
          setIsRemovingBg(false);
        }
      })
      .catch((err) => {
        console.error(err);
        if (!cancelled) {
          toast({ title: "AI Error", description: "Failed to remove background.", variant: "destructive" });
          setActiveBlob(sourceBlob);
          setIsRemovingBg(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [sourceBlob, removeBgEnabled, toast]);

  // Execute off-thread ASCII conversion on parameter or source changes
  useEffect(() => {
    if (!activeBlob) return;
    const seq = ++renderSeqRef.current;

    const timer = setTimeout(() => {
      setRenderError(null);
      renderAscii(activeBlob, {
        columns: resolution,
        rampType,
        contrast: contrast / 100,
        brightness: brightness / 100,
        dither,
        invert,
        colorSampling: colorMode === "color",
      })
        .then((res) => {
          if (seq !== renderSeqRef.current) return;
          setRenderError(null);
          setAsciiArt(res.text);
          setAsciiTokens(res.tokens);
          setDimensions({ width: res.width, height: res.height });
        })
        .catch((err) => {
          if (seq !== renderSeqRef.current) return;
          if (err instanceof Error && /canceled/i.test(err.message)) return;
          const msg = "Could not decode this image into ASCII. Try a PNG, JPG, or WebP photo.";
          setAsciiArt("");
          setAsciiTokens(undefined);
          setDimensions({ width: 0, height: 0 });
          setRenderError(msg);
          toast({
            title: "Render Error",
            description: msg,
            variant: "destructive",
          });
        });
    }, 35);

    return () => {
      clearTimeout(timer);
    };
  }, [activeBlob, resolution, rampType, contrast, brightness, dither, invert, colorMode, renderAscii, toast]);

  // Render high-DPI 24-bit TrueColor Canvas preview without spawning thousands of DOM spans
  useEffect(() => {
    if (colorMode !== "color" || !asciiArt || !colorCanvasRef.current) return;
    renderAsciiToCanvas(colorCanvasRef.current, {
      text: asciiArt,
      tokens: asciiTokens,
      cols: dimensions.width,
      rows: dimensions.height,
      colorMode: "color",
      theme: activeTheme,
      fontSize: activeZoom.fontPx,
      padding: 16,
    });
  }, [colorMode, asciiArt, asciiTokens, dimensions, activeTheme, activeZoom.fontPx]);

  useEffect(() => {
    return () => {
      cancelCurrentTask();
    };
  }, [cancelCurrentTask]);

  /* Step back: Return from category view in archive */
  useEffect(() => {
    if (activeCategory) {
      return useNavStore.getState().registerStepHandler(() => {
        setActiveCategory(null);
        return true;
      });
    }
  }, [activeCategory]);

  /* Guard loaded image from accidental discard */
  useEffect(() => {
    if (sourceBlob) {
      return useNavStore.getState().registerDirtyGuard(() => ({
        hasUnsaved: true,
        message: "You have an image loaded for ASCII generation. Going back will discard your progress. Are you sure you want to proceed?",
      }));
    }
  }, [sourceBlob]);

  const handleImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    loadImageBlob(file, file.name);
    e.target.value = "";
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    loadImageBlob(file, file.name);
  };

  const handleApplyPreset = (p: PresetItem) => {
    const cfg = p.config ?? {};
    if (typeof cfg.resolution === "number") setResolution(cfg.resolution);
    if (typeof cfg.rampType === "string") setRampType(cfg.rampType as AsciiRampType);
    if (typeof cfg.contrast === "number") setContrast(cfg.contrast);
    if (typeof cfg.brightness === "number") setBrightness(cfg.brightness);
    if (typeof cfg.dither === "boolean") setDither(cfg.dither);
    if (typeof cfg.invert === "boolean") setInvert(cfg.invert);
    if (typeof cfg.removeBg === "boolean") setRemoveBgEnabled(cfg.removeBg);
    if (cfg.colorMode === "mono" || cfg.colorMode === "color") setColorMode(cfg.colorMode);
    if (typeof cfg.themeId === "string") {
      setThemeId(cfg.themeId as AsciiTerminalTheme["id"]);
    }
  };

  const handleCopyText = async () => {
    if (!asciiArt) return;
    const ok = await setClipboardText(asciiArt);
    if (ok) {
      toast({ title: "Copied!", description: "ASCII art copied to clipboard." });
    } else {
      toast({ title: "Error", description: "Clipboard permission unavailable.", variant: "destructive" });
    }
  };

  const handleCopyAnsi = async () => {
    if (!asciiTokens?.length || dimensions.width <= 0 || dimensions.height <= 0) return;
    const ansi = formatAsciiAsAnsi(asciiTokens, dimensions.width, dimensions.height);
    const ok = await setClipboardText(ansi);
    if (ok) {
      toast({ title: "Copied ANSI!", description: "24-bit TrueColor ANSI escape sequence copied." });
    } else {
      toast({ title: "Error", description: "Clipboard permission unavailable.", variant: "destructive" });
    }
  };

  const handleSaveTxt = async () => {
    if (!asciiArt) return;
    const blob = new Blob([asciiArt], { type: "text/plain;charset=utf-8" });
    await nativeSave(blob, `${sourceName}_ascii.txt`);
  };

  const handleSavePng = async () => {
    if (!asciiArt || dimensions.width <= 0 || dimensions.height <= 0) return;
    const exportCanvas = document.createElement("canvas");
    renderAsciiToCanvas(exportCanvas, {
      text: asciiArt,
      tokens: asciiTokens,
      cols: dimensions.width,
      rows: dimensions.height,
      colorMode,
      theme: activeTheme,
      fontSize: 14,
      padding: 24,
    });
    const pngBlob = await new Promise<Blob | null>((resolve) =>
      exportCanvas.toBlob((blob) => resolve(blob), "image/png")
    );
    if (!pngBlob) {
      toast({ title: "Export Error", description: "Failed to encode HD PNG poster.", variant: "destructive" });
      return;
    }
    await nativeSave(pngBlob, `${sourceName}_ascii.png`);
  };

  const selectedPresetId = ASCII_PRESETS.find(
    (p) =>
      p.config?.resolution === resolution &&
      p.config?.rampType === rampType &&
      Boolean(p.config?.removeBg) === removeBgEnabled &&
      Boolean(p.config?.dither) === dither &&
      p.config?.colorMode === colorMode
  )?.id;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-4 space-y-5">
      {/* Top Bar: Mode Switcher + Global Upload / Presets Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3.5">
        <div className="inline-flex items-center gap-1.5 rounded-xl border border-border/60 bg-card/60 p-1">
          <button
            type="button"
            aria-pressed={activeTab === "generator"}
            onClick={() => setActiveTab("generator")}
            className={cn(
              "relative flex items-center gap-2 rounded-lg px-3.5 py-2 font-display text-xs sm:text-sm font-semibold tracking-wide transition-colors cursor-pointer",
              activeTab === "generator"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-foreground hover:bg-secondary/60"
            )}
          >
            <ImageIcon className="size-4" aria-hidden="true" />
            <span>GENERATOR</span>
            {activeTab === "generator" && (
              <span aria-hidden="true" className="absolute inset-x-3 bottom-0.5 h-[2px] rounded-full bg-primary-foreground/80" />
            )}
          </button>
          <button
            type="button"
            aria-pressed={activeTab === "archive"}
            onClick={() => {
              setActiveTab("archive");
              setActiveCategory(null);
            }}
            className={cn(
              "relative flex items-center gap-2 rounded-lg px-3.5 py-2 font-display text-xs sm:text-sm font-semibold tracking-wide transition-colors cursor-pointer",
              activeTab === "archive"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-foreground hover:bg-secondary/60"
            )}
          >
            <Library className="size-4" aria-hidden="true" />
            <span>ARCHIVE</span>
            {activeTab === "archive" && (
              <span aria-hidden="true" className="absolute inset-x-3 bottom-0.5 h-[2px] rounded-full bg-primary-foreground/80" />
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            id="ascii-image-upload"
            type="file"
            accept="image/*"
            className="hidden"
            ref={fileInputRef}
            onChange={handleImageUpload}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex h-10 items-center justify-center gap-2 rounded-xl bg-primary px-4 font-display text-xs font-semibold tracking-wide text-primary-foreground transition-transform hover:scale-[1.02] cursor-pointer"
          >
            <Upload className="size-4" aria-hidden="true" />
            <span>{sourceBlob ? "CHANGE IMAGE" : "UPLOAD IMAGE"}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsPresetModalOpen(true)}
            className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-primary/40 bg-primary/10 px-3.5 font-mono text-xs font-bold text-primary hover:bg-primary/20 transition-all cursor-pointer"
          >
            <Sparkles className="size-3.5" aria-hidden="true" />
            <span>PRESETS</span>
          </button>
        </div>
      </div>

      {activeTab === "generator" && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!isDragging) setIsDragging(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
              setIsDragging(false);
            }
          }}
          onDrop={handleDrop}
          className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
        >
          {/* Left Rail: Organized Studio Controls */}
          <div className="lg:col-span-4 space-y-4">
            {/* Character Engine Card */}
            <div className="rounded-xl border border-border/60 bg-card/60 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground flex items-center gap-1.5">
                  <Grid className="size-3.5 text-primary" aria-hidden="true" />
                  <span>Character Engine</span>
                </span>
                <span className="font-mono text-[10px] font-semibold text-primary">
                  {ENGINE_MODES.find((m) => m.id === rampType)?.hint}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="ASCII Character Engine">
                {ENGINE_MODES.map((engine, idx) => {
                  const active = rampType === engine.id;
                  return (
                    <button
                      key={engine.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setRampType(engine.id)}
                      className={cn(
                        "flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 font-mono text-[11px] font-semibold transition-all cursor-pointer",
                        idx === 0 && "col-span-2",
                        active
                          ? "border-primary bg-primary/15 text-primary shadow-xs"
                          : "border-border/60 bg-secondary/40 text-foreground hover:bg-secondary/70"
                      )}
                    >
                      {active && <Check className="size-3 shrink-0" aria-hidden="true" />}
                      <span>{engine.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Color & Terminal Theme Card */}
            <div className="rounded-xl border border-border/60 bg-card/60 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground flex items-center gap-1.5">
                  <Palette className="size-3.5 text-primary" aria-hidden="true" />
                  <span>Display &amp; Theme</span>
                </span>
                <span className="font-mono text-[10px] text-muted-foreground">
                  {activeTheme.name}
                </span>
              </div>

              <div className="grid grid-cols-2 rounded-lg border border-border/60 bg-secondary/40 p-0.5" role="group" aria-label="Color Mode">
                <button
                  type="button"
                  aria-pressed={colorMode === "mono"}
                  onClick={() => setColorMode("mono")}
                  className={cn(
                    "rounded-md py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer",
                    colorMode === "mono"
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Mono Text
                </button>
                <button
                  type="button"
                  aria-pressed={colorMode === "color"}
                  onClick={() => setColorMode("color")}
                  className={cn(
                    "rounded-md py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer",
                    colorMode === "color"
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  TrueColor RGB
                </button>
              </div>

              <div className="grid grid-cols-5 gap-2" role="group" aria-label="Terminal Theme">
                {ASCII_TERMINAL_THEMES.map((t) => {
                  const selected = themeId === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-label={t.name}
                      aria-pressed={selected}
                      onClick={() => setThemeId(t.id)}
                      className={cn(
                        "flex h-8 w-full items-center justify-center rounded-lg border text-[10px] font-mono font-bold transition-transform cursor-pointer",
                        selected
                          ? "ring-2 ring-primary ring-offset-1 ring-offset-background scale-[1.03] border-primary"
                          : "border-border/70 opacity-85 hover:opacity-100"
                      )}
                      style={{ backgroundColor: t.bgHex, color: t.fgHex }}
                    >
                      Aa
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sliders & Processing Card */}
            <div className="rounded-xl border border-border/60 bg-card/60 p-4 space-y-3.5">
              <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground flex items-center gap-1.5">
                <SlidersHorizontal className="size-3.5 text-primary" aria-hidden="true" />
                <span>Tone &amp; Density</span>
              </span>

              <div className="space-y-3">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="ascii-columns-range" className="flex justify-between font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                    <span>Columns</span>
                    <span className="font-bold text-primary">{resolution} cols</span>
                  </label>
                  <input
                    id="ascii-columns-range"
                    type="range"
                    min="40"
                    max="220"
                    value={resolution}
                    onChange={(e) => setResolution(Number(e.target.value))}
                    disabled={!sourceBlob || isRemovingBg}
                    style={{ colorScheme: "light dark" }}
                    className="w-full accent-primary cursor-pointer"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="ascii-contrast-range" className="flex justify-between font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                    <span>Contrast</span>
                    <span className="font-bold text-primary">{contrast}%</span>
                  </label>
                  <input
                    id="ascii-contrast-range"
                    type="range"
                    min="50"
                    max="200"
                    value={contrast}
                    onChange={(e) => setContrast(Number(e.target.value))}
                    disabled={!sourceBlob || isRemovingBg}
                    style={{ colorScheme: "light dark" }}
                    className="w-full accent-primary cursor-pointer"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="ascii-brightness-range" className="flex justify-between font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                    <span>Brightness</span>
                    <span className="font-bold text-primary">
                      {brightness > 0 ? `+${brightness}%` : `${brightness}%`}
                    </span>
                  </label>
                  <input
                    id="ascii-brightness-range"
                    type="range"
                    min="-40"
                    max="40"
                    value={brightness}
                    onChange={(e) => setBrightness(Number(e.target.value))}
                    disabled={!sourceBlob || isRemovingBg}
                    style={{ colorScheme: "light dark" }}
                    className="w-full accent-primary cursor-pointer"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5 pt-1">
                <button
                  type="button"
                  aria-pressed={dither}
                  onClick={() => setDither((v) => !v)}
                  disabled={!sourceBlob || isRemovingBg}
                  className={cn(
                    "flex h-8 items-center justify-center rounded-lg border font-mono text-[10px] font-bold tracking-wider transition-colors cursor-pointer",
                    dither
                      ? "border-primary bg-primary/20 text-primary"
                      : "border-border/60 bg-secondary/40 text-foreground hover:bg-secondary/70"
                  )}
                >
                  DITHER
                </button>
                <button
                  type="button"
                  aria-pressed={invert}
                  onClick={() => setInvert((v) => !v)}
                  disabled={!sourceBlob || isRemovingBg}
                  className={cn(
                    "flex h-8 items-center justify-center rounded-lg border font-mono text-[10px] font-bold tracking-wider transition-colors cursor-pointer",
                    invert
                      ? "border-primary bg-primary/20 text-primary"
                      : "border-border/60 bg-secondary/40 text-foreground hover:bg-secondary/70"
                  )}
                >
                  INVERT
                </button>
                <button
                  type="button"
                  aria-pressed={removeBgEnabled}
                  onClick={() => setRemoveBgEnabled((v) => !v)}
                  disabled={!sourceBlob || isRemovingBg}
                  className={cn(
                    "flex h-8 items-center justify-center rounded-lg border font-mono text-[10px] font-bold tracking-wider transition-colors cursor-pointer",
                    removeBgEnabled
                      ? "border-primary bg-primary/20 text-primary"
                      : "border-border/60 bg-secondary/40 text-foreground hover:bg-secondary/70"
                  )}
                >
                  {isRemovingBg ? "AI..." : "NO-BG"}
                </button>
              </div>
            </div>
          </div>

          {/* Right Stage: Persistent Preview Canvas / Interactive Dropzone */}
          <div className="lg:col-span-8 rounded-xl border border-border/60 bg-card/60 p-4 flex flex-col gap-3 min-h-[420px] lg:min-h-[540px]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-sm font-bold tracking-wide text-foreground">
                  OUTPUT STAGE
                </h2>
                <span
                  aria-live="polite"
                  className="rounded-md border border-border/60 bg-secondary/50 px-2 py-0.5 font-mono text-[10px] text-muted-foreground"
                >
                  {!sourceBlob
                    ? "Ready for image"
                    : isProcessing || isRemovingBg
                    ? `Rendering ${progress}%…`
                    : `${dimensions.width} × ${dimensions.height} glyphs`}
                </span>

                <div className="inline-flex items-center rounded-md border border-border/60 bg-secondary/40 p-0.5" role="group" aria-label="Preview Font Size">
                  {PREVIEW_ZOOM_LEVELS.map((lvl) => (
                    <button
                      key={lvl.id}
                      type="button"
                      aria-pressed={zoomId === lvl.id}
                      onClick={() => setZoomId(lvl.id)}
                      className={cn(
                        "min-h-6 min-w-6 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold transition-colors cursor-pointer",
                        zoomId === lvl.id
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {lvl.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={!asciiArt}
                  onClick={handleCopyText}
                  className="flex items-center gap-1.5 rounded-lg border border-border/60 bg-secondary/60 px-2.5 py-1.5 font-mono text-[10px] font-bold tracking-wider text-foreground transition-colors hover:bg-secondary disabled:opacity-40 cursor-pointer"
                >
                  <Copy className="size-3.5" aria-hidden="true" />
                  <span>COPY TEXT</span>
                </button>
                {colorMode === "color" && asciiTokens && asciiTokens.length > 0 && (
                  <button
                    type="button"
                    onClick={handleCopyAnsi}
                    className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 font-mono text-[10px] font-bold tracking-wider text-emerald-300 transition-colors hover:bg-emerald-500/25 cursor-pointer"
                  >
                    <TerminalSquare className="size-3.5" aria-hidden="true" />
                    <span>COPY ANSI</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={!asciiArt}
                  onClick={handleSaveTxt}
                  className="flex items-center gap-1.5 rounded-lg border border-border/60 bg-secondary/60 px-2.5 py-1.5 font-mono text-[10px] font-bold tracking-wider text-foreground transition-colors hover:bg-secondary disabled:opacity-40 cursor-pointer"
                >
                  <Download className="size-3.5" aria-hidden="true" />
                  <span>SAVE .TXT</span>
                </button>
                <button
                  type="button"
                  disabled={!asciiArt}
                  onClick={handleSavePng}
                  className="flex items-center gap-1.5 rounded-lg border border-primary/50 bg-primary/15 px-2.5 py-1.5 font-mono text-[10px] font-bold tracking-wider text-primary transition-colors hover:bg-primary/25 disabled:opacity-40 cursor-pointer"
                >
                  <Download className="size-3.5" aria-hidden="true" />
                  <span>SAVE .PNG</span>
                </button>
              </div>
            </div>

            {asciiArt ? (
              <div
                className="relative flex-1 overflow-auto rounded-xl border border-border/60 p-4 shadow-inner min-h-[340px] lg:min-h-[460px]"
                style={{ backgroundColor: activeTheme.bgHex }}
              >
                {colorMode === "color" ? (
                  <canvas
                    ref={colorCanvasRef}
                    aria-label="TrueColor ASCII art preview canvas"
                    className={cn(
                      "block rounded-md",
                      (isProcessing || isRemovingBg) && "opacity-50"
                    )}
                  />
                ) : (
                  <pre
                    style={{ color: activeTheme.fgHex }}
                    className={cn(
                      "font-mono select-all whitespace-pre",
                      activeZoom.className,
                      (isProcessing || isRemovingBg) && "opacity-50"
                    )}
                  >
                    {asciiArt}
                  </pre>
                )}
              </div>
            ) : isProcessing || isRemovingBg ? (
              <div className="flex-1 rounded-xl border border-border/60 bg-background/40 p-8 flex flex-col items-center justify-center text-center gap-3 min-h-[340px] lg:min-h-[460px]">
                <div className="flex size-12 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 text-primary animate-pulse">
                  <Sparkles className="size-5" aria-hidden="true" />
                </div>
                <p className="font-display text-sm font-bold text-foreground">
                  {isRemovingBg ? "Removing Background with AI…" : `Generating ASCII Matrix (${progress}%)…`}
                </p>
                <p className="font-mono text-[11px] text-muted-foreground">
                  Processing {sourceName} locally on device
                </p>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={cn(
                  "flex-1 rounded-xl border-2 border-dashed p-8 flex flex-col items-center justify-center text-center gap-3 transition-colors cursor-pointer min-h-[340px] lg:min-h-[460px]",
                  isDragging
                    ? "border-primary bg-primary/10"
                    : "border-border/70 bg-background/40 hover:border-primary/50 hover:bg-card/80"
                )}
              >
                <div className="flex size-14 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 text-primary">
                  <Upload className="size-6" aria-hidden="true" />
                </div>
                <div className="space-y-1 max-w-sm">
                  <p className="font-display text-sm sm:text-base font-bold text-foreground">
                    Drop an Image or Click to Upload
                  </p>
                  <p className="font-mono text-[11px] text-muted-foreground leading-relaxed">
                    Convert portraits, logos, anime, or screenshots into Detailed ASCII, 2×4 Braille HD, Shaded Blocks, or 24-bit TrueColor posters 100% locally.
                  </p>
                  {renderError && (
                    <p role="alert" className="pt-2 font-mono text-[11px] text-destructive font-semibold">
                      {renderError}
                    </p>
                  )}
                </div>
              </button>
            )}
          </div>
        </div>
      )}

      {activeTab === "archive" && (
        <div className="space-y-5">
          {!activeCategory ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-display text-lg font-bold text-foreground">
                  <Library className="size-5 text-primary" aria-hidden="true" />
                  <span>ASCII Art Gallery</span>
                </h2>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {ASCII_ARCHIVE.length} Collections
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-4 gap-4">
                {ASCII_ARCHIVE.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategory(cat)}
                    className="group flex flex-col items-stretch justify-between rounded-xl border border-border/50 bg-card/60 p-4 transition-all hover:border-primary/60 hover:bg-secondary/50 cursor-pointer"
                  >
                    <div className="flex h-28 w-full items-center justify-center overflow-hidden rounded-lg bg-[#090D0C] p-3 border border-[#A79277]/25">
                      <div className="inline-block text-left">
                        <pre className="text-xs leading-tight font-mono font-bold text-[#F7E7CE] whitespace-pre">
                          {cat.thumbnail}
                        </pre>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2 px-0.5">
                      <span className="font-display text-xs sm:text-sm font-bold tracking-wide text-foreground">
                        {cat.name}
                      </span>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        {cat.items.length} art
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-4 border-b border-border/50 pb-3.5">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label="Back to ASCII gallery categories"
                    onClick={() => setActiveCategory(null)}
                    className="flex items-center justify-center rounded-lg border border-border/60 bg-secondary/60 p-2 text-foreground hover:bg-secondary cursor-pointer"
                  >
                    <ArrowLeft className="size-4" aria-hidden="true" />
                  </button>
                  <h2 className="font-display text-lg font-bold text-foreground">
                    {activeCategory.name}
                  </h2>
                </div>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {activeCategory.items.length} items
                </span>
              </div>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {activeCategory.items.map((item) => (
                  <div key={item.id} className="flex flex-col gap-3 rounded-xl border border-border/50 bg-card/60 p-4 sm:p-5">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-display text-sm font-semibold text-foreground flex items-center gap-2">
                        <TerminalSquare className="size-4 text-primary" aria-hidden="true" />
                        <span>{item.name}</span>
                      </h4>
                      <button
                        type="button"
                        aria-label={`Copy ${item.name} ASCII art`}
                        onClick={async () => {
                          const ok = await setClipboardText(item.art);
                          if (ok) {
                            toast({ title: "Copied!", description: "ASCII art copied to clipboard." });
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-border/60 bg-secondary/60 min-h-7 px-2.5 py-1 font-mono text-[10px] font-semibold text-foreground hover:bg-secondary cursor-pointer"
                      >
                        <Copy className="size-3" aria-hidden="true" />
                        <span>COPY</span>
                      </button>
                    </div>
                    <div className="flex flex-1 min-h-[160px] items-center justify-center overflow-auto rounded-lg bg-[#090D0C] border border-[#A79277]/20 p-4">
                      <div className="inline-block text-left">
                        <pre className="text-xs leading-tight font-mono font-bold text-[#F7E7CE] whitespace-pre">
                          {item.art}
                        </pre>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      <PresetSelectorModal
        isOpen={isPresetModalOpen}
        onClose={() => setIsPresetModalOpen(false)}
        toolId="ascii-generator"
        toolTitle="ASCII Terminal Presets"
        subtitle="Resolution density, 2×4 Braille matrix, dithering & terminal theme profiles"
        presets={ASCII_PRESETS}
        selectedPresetId={selectedPresetId}
        onSelectPreset={handleApplyPreset}
        currentConfig={{
          resolution,
          rampType,
          contrast,
          brightness,
          dither,
          invert,
          colorMode,
          themeId,
          removeBg: removeBgEnabled,
        }}
      />
    </div>
  );
}
