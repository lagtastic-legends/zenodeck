"use client";

/**
 * ZenoDeck — 100% On-Device Lossless Image Compressor
 * Reduces image size without losing pixel quality (PSNR ∞ / 0 DCT loss)
 * or metadata/color data (EXIF, ICC Profile, XMP, DPI, PNG text preserved).
 */

import { motion, AnimatePresence } from "framer-motion";
import {
  Archive,
  Check,
  Database,
  Download,
  Eye,
  FileImage,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Split,
  Trash2,
  UploadCloud,
  ZoomIn,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { PresetSelectorModal, type PresetItem } from "@/components/ui/preset-selector-modal";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useHaptics } from "@/hooks/use-haptics";
import { useSaveDialogStore } from "@/hooks/useSaveDialogStore";
import { useToast } from "@/hooks/use-toast";
import { useWorkstationStore } from "@/hooks/useWorkstationStore";
import { useFFmpegEngine } from "@/lib/ffmpeg/use-ffmpeg";
import { formatBytes } from "@/lib/format";
import {
  type LosslessCompressionResult,
  type LosslessOutputMode,
} from "@/lib/imaging/lossless-image-compressor";
import {
  runLosslessImageCompression,
  type WebpFfmpegRunner,
} from "@/lib/imaging/lossless-worker-client";
import { buildStoredZipArchive } from "@/lib/imaging/zip-store";
import { useNavStore } from "@/lib/navigation/nav-store";
import { nativeSave } from "@/lib/native-save";
import { cn } from "@/lib/utils";
import { useVault } from "@/lib/vault/vault-context";

interface QueueItem {
  id: string;
  file: File;
  originalUrl: string;
  status: "queued" | "processing" | "done" | "error";
  result?: LosslessCompressionResult & { blob: Blob };
  resultUrl?: string;
  error?: string;
}

const IMAGE_COMPRESSOR_PRESETS: PresetItem[] = [
  {
    id: "lossless-archival",
    name: "Archival Zero-Loss Max (Recommended)",
    title: "Archival Zero-Loss Max (Recommended)",
    subtitle: "Maximum Deflate-9 / Baseline Huffman + exact palette packing with 100% EXIF, ICC & DPI kept",
    description: "Zero pixel alteration and zero metadata loss across PNG, JPEG, and WebP.",
    category: "recommended",
    badge: "ZERO LOSS",
    badgeColor: "emerald",
    engineTier: "Tier 1: Binary Lossless",
    chips: ["PSNR ∞", "Keep EXIF/ICC", "Deflate-9 / DHT", "0% Quality Loss"],
    params: {
      mode: "native-lossless",
      effort: "max",
      preserveMetadata: true,
      allowLosslessPalette: true,
      neverLarger: true,
    },
    config: {
      mode: "native-lossless",
      effort: "max",
      preserveMetadata: true,
      allowLosslessPalette: true,
      neverLarger: true,
    },
  },
  {
    id: "lossless-balanced",
    name: "Fast Instant Lossless",
    title: "Fast Instant Lossless",
    subtitle: "Balanced compression speed in background Web Worker with full metadata & color preservation",
    description: "Instant compression pass ideal for large photo batches.",
    category: "recommended",
    badge: "INSTANT",
    badgeColor: "cyan",
    engineTier: "Tier 1: Binary Lossless",
    chips: ["PSNR ∞", "Worker Turbo", "Keep Metadata"],
    params: {
      mode: "native-lossless",
      effort: "balanced",
      preserveMetadata: true,
      allowLosslessPalette: true,
      neverLarger: true,
    },
    config: {
      mode: "native-lossless",
      effort: "balanced",
      preserveMetadata: true,
      allowLosslessPalette: true,
      neverLarger: true,
    },
  },
  {
    id: "lossless-png-archive",
    name: "Lossless PNG Bit-Exact Archive",
    title: "Lossless PNG Bit-Exact Archive",
    subtitle: "Encodes rasters into exact un-premultiplied PNG preserving portable ICC/EXIF chunks",
    description: "Converts screenshots or BMP/WebP into pure archival PNG without premultiplication.",
    category: "studio",
    badge: "PNG ARCHIVE",
    badgeColor: "violet",
    engineTier: "Tier 1: Binary Lossless",
    chips: ["Native Alpha", "Exact Palette", "Portable EXIF"],
    params: {
      mode: "lossless-png",
      effort: "max",
      preserveMetadata: true,
      allowLosslessPalette: true,
      neverLarger: true,
    },
    config: {
      mode: "lossless-png",
      effort: "max",
      preserveMetadata: true,
      allowLosslessPalette: true,
      neverLarger: true,
    },
  },
  {
    id: "lossless-webp",
    name: "WebP Lossless Vault (VP8L)",
    title: "WebP Lossless Vault (VP8L)",
    subtitle: "VP8L lossless WebP encoding + RIFF ICCP/EXIF/XMP chunk re-injection (uses WASM core)",
    description: "Best lossless ratio for photos/transparency with portable ICC & EXIF retention.",
    category: "studio",
    badge: "VP8L WEBP",
    badgeColor: "emerald",
    engineTier: "Tier 4: Wasm MT",
    chips: ["VP8L Lossless", "RIFF VP8X", "EXIF + ICC"],
    params: {
      mode: "lossless-webp",
      effort: "max",
      preserveMetadata: true,
      allowLosslessPalette: true,
      neverLarger: true,
    },
    config: {
      mode: "lossless-webp",
      effort: "max",
      preserveMetadata: true,
      allowLosslessPalette: true,
      neverLarger: true,
    },
  },
  {
    id: "lossless-privacy",
    name: "Privacy Strip + Max Lossless",
    title: "Privacy Strip + Max Lossless",
    subtitle: "Opt-in mode: strips camera GPS/EXIF/text tags while preserving ICC color profile & pixels 100%",
    description: "Use only when deliberately sanitizing camera GPS before sharing online.",
    category: "social",
    badge: "EXIF STRIP",
    badgeColor: "amber",
    engineTier: "Tier 1: Binary Lossless",
    chips: ["PSNR ∞", "Drop GPS/EXIF", "Keep ICC Color"],
    params: {
      mode: "native-lossless",
      effort: "max",
      preserveMetadata: false,
      allowLosslessPalette: true,
      neverLarger: true,
    },
    config: {
      mode: "native-lossless",
      effort: "max",
      preserveMetadata: false,
      allowLosslessPalette: true,
      neverLarger: true,
    },
  },
];

const ACCEPTED_IMAGE_REGEX = /\.(png|jpe?g|webp|bmp|gif|avif|ico)$/i;

export function ImageCompressor() {
  const { toast } = useToast();
  const haptics = useHaptics();
  const { save } = useVault();
  const { state: ffmpegState, engine: ffmpegEngine, boot: bootFfmpeg } = useFFmpegEngine();

  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isProcessingAll, setIsProcessingAll] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  // Settings
  const [activePresetId, setActivePresetId] = useState("lossless-archival");
  const [isPresetModalOpen, setIsPresetModalOpen] = useState(false);
  const [mode, setMode] = useState<LosslessOutputMode>("native-lossless");
  const [effort, setEffort] = useState<"balanced" | "max">("max");
  const [preserveMetadata, setPreserveMetadata] = useState(true);
  const [allowLosslessPalette, setAllowLosslessPalette] = useState(true);
  const [neverLarger, setNeverLarger] = useState(true);

  // Visual inspector state
  const [viewMode, setViewMode] = useState<"compare" | "after" | "before">("compare");
  const [sliderPos, setSliderPos] = useState(50);
  const [isDraggingSlider, setIsDraggingSlider] = useState(false);
  const [isHoldingOriginal, setIsHoldingOriginal] = useState(false);
  const [zoom200, setZoom200] = useState(false);
  const [vaultSavedIds, setVaultSavedIds] = useState<Set<string>>(new Set());

  const fileInputRef = useRef<HTMLInputElement>(null);
  const compareContainerRef = useRef<HTMLDivElement>(null);
  const queueRef = useRef<QueueItem[]>([]);
  queueRef.current = queue;

  const selectedItem = useMemo(
    () => queue.find((q) => q.id === selectedId) ?? queue[0] ?? null,
    [queue, selectedId],
  );

  const completedItems = useMemo(
    () => queue.filter((q) => q.status === "done" && q.result),
    [queue],
  );

  const batchSummary = useMemo(() => {
    let origTotal = 0;
    let compTotal = 0;
    for (const q of completedItems) {
      origTotal += q.result!.originalSize;
      compTotal += q.result!.compressedSize;
    }
    const saved = Math.max(0, origTotal - compTotal);
    const pct = origTotal > 0 ? Math.round((saved / origTotal) * 1000) / 10 : 0;
    return { count: completedItems.length, origTotal, compTotal, saved, pct };
  }, [completedItems]);

  // Revoke all object URLs on unmount to avoid memory leaks
  useEffect(() => {
    return () => {
      for (const item of queueRef.current) {
        try { URL.revokeObjectURL(item.originalUrl); } catch {}
        if (item.resultUrl) {
          try { URL.revokeObjectURL(item.resultUrl); } catch {}
        }
      }
    };
  }, []);

  // Dirty-navigation guard when unsaved compressed items exist
  useEffect(() => {
    if (completedItems.length === 0) return;
    return useNavStore.getState().registerDirtyGuard(() => ({
      hasUnsaved: true,
      message: `You have ${completedItems.length} compressed lossless image(s). Going back will discard unexported results. Continue?`,
    }));
  }, [completedItems.length]);

  const buildWebpRunner = useCallback(async (): Promise<WebpFfmpegRunner | undefined> => {
    if (mode !== "lossless-webp") return undefined;
    let instance = ffmpegEngine;
    if (!instance || ffmpegState !== "ready") {
      instance = await bootFfmpeg();
    }
    if (!instance) {
      throw new Error("WebP VP8L encoder requires initializing the FFmpeg WASM core.");
    }
    return {
      encodeLosslessWebp: async (inputBytes: Uint8Array, ext: string) => {
        const jobTag = `vp8l_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const inPath = `${jobTag}_in.${ext}`;
        const outPath = `${jobTag}_out.webp`;
        // Pass a fresh Uint8Array clone so @ffmpeg/ffmpeg Transferable writeFile cannot detach caller's buffer.
        await instance!.writeFile(inPath, new Uint8Array(inputBytes));
        try {
          const exitCode = await instance!.exec([
            "-i", inPath,
            "-c:v", "libwebp",
            "-lossless", "1",
            "-compression_level", "6",
            "-preset", "default",
            outPath,
          ]);
          if (exitCode !== 0) {
            throw new Error(`FFmpeg libwebp lossless exited with code ${exitCode}`);
          }
          const raw = await instance!.readFile(outPath);
          return typeof raw === "string" ? new TextEncoder().encode(raw) : new Uint8Array(raw);
        } finally {
          await instance!.deleteFile(inPath).catch(() => {});
          await instance!.deleteFile(outPath).catch(() => {});
        }
      },
    };
  }, [mode, ffmpegEngine, ffmpegState, bootFfmpeg]);

  const compressQueueItems = useCallback(
    async (
      itemsToRun: QueueItem[],
      overrides?: {
        mode?: LosslessOutputMode;
        effort?: "balanced" | "max";
        preserveMetadata?: boolean;
        allowLosslessPalette?: boolean;
        neverLarger?: boolean;
      },
    ) => {
      if (itemsToRun.length === 0) return;
      setIsProcessingAll(true);
      const effectiveMode = overrides?.mode ?? mode;
      const effectiveEffort = overrides?.effort ?? effort;
      const effectiveMeta = overrides?.preserveMetadata ?? preserveMetadata;
      const effectivePalette = overrides?.allowLosslessPalette ?? allowLosslessPalette;
      const effectiveNeverLarger = overrides?.neverLarger ?? neverLarger;

      let webpRunner: WebpFfmpegRunner | undefined;
      if (effectiveMode === "lossless-webp") {
        try {
          webpRunner = await buildWebpRunner();
        } catch (err) {
          toast({
            variant: "destructive",
            title: "WebP Lossless Encoder Unavailable",
            description: err instanceof Error ? err.message : "Could not initialize FFmpeg WASM core.",
          });
          setIsProcessingAll(false);
          return;
        }
      }

      for (const target of itemsToRun) {
        setQueue((prev) =>
          prev.map((q) => (q.id === target.id ? { ...q, status: "processing", error: undefined } : q)),
        );

        try {
          const res = await runLosslessImageCompression(
            target.file,
            target.file.name,
            {
              mode: effectiveMode,
              effort: effectiveEffort,
              preserveMetadata: effectiveMeta,
              allowLosslessPalette: effectivePalette,
              neverLarger: effectiveNeverLarger,
            },
            webpRunner,
          );

          const nextUrl = URL.createObjectURL(res.blob);
          setQueue((prev) =>
            prev.map((q) => {
              if (q.id !== target.id) return q;
              if (q.resultUrl) {
                try { URL.revokeObjectURL(q.resultUrl); } catch {}
              }
              return {
                ...q,
                status: "done",
                result: res,
                resultUrl: nextUrl,
              };
            }),
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Compression failed cleanly";
          setQueue((prev) =>
            prev.map((q) => (q.id === target.id ? { ...q, status: "error", error: msg } : q)),
          );
        }
      }

      void haptics.success();
      setIsProcessingAll(false);
    },
    [mode, effort, preserveMetadata, allowLosslessPalette, neverLarger, buildWebpRunner, haptics, toast],
  );

  const enqueueFiles = useCallback(
    (incoming: FileList | File[]) => {
      const validFiles = Array.from(incoming).filter(
        (f) => f.type.startsWith("image/") || ACCEPTED_IMAGE_REGEX.test(f.name),
      );
      if (validFiles.length === 0) {
        toast({
          variant: "destructive",
          title: "Unsupported file format",
          description: "Select PNG, JPEG, WebP, BMP, or GIF images.",
        });
        return;
      }

      const created: QueueItem[] = validFiles.slice(0, 50).map((f, idx) => ({
        id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
        file: f,
        originalUrl: URL.createObjectURL(f),
        status: "queued",
      }));

      setQueue((prev) => [...prev, ...created]);
      setSelectedId((prevSel) => prevSel ?? created[0].id);
      void haptics.medium();
      void compressQueueItems(created);
    },
    [compressQueueItems, haptics, toast],
  );

  // Receive Workstation handoffs (e.g. from SaveResultModal or WatermarkRemover)
  useEffect(() => {
    const handoff = useWorkstationStore.getState().consumeHandoffFile();
    if (handoff?.file) {
      const f =
        handoff.file instanceof File
          ? handoff.file
          : new File([handoff.file], handoff.filename, { type: handoff.mimeType });
      if (f.type.startsWith("image/") || ACCEPTED_IMAGE_REGEX.test(f.name)) {
        enqueueFiles([f]);
      }
    }
  }, [enqueueFiles]);

  const handleApplyPreset = (preset: PresetItem) => {
    setActivePresetId(preset.id);
    const cfg = preset.config ?? preset.params;
    const nextMode = (cfg.mode as LosslessOutputMode) ?? mode;
    const nextEffort = (cfg.effort as "balanced" | "max") ?? effort;
    const nextMeta = typeof cfg.preserveMetadata === "boolean" ? cfg.preserveMetadata : preserveMetadata;
    const nextPalette = typeof cfg.allowLosslessPalette === "boolean" ? cfg.allowLosslessPalette : allowLosslessPalette;
    const nextNeverLarger = typeof cfg.neverLarger === "boolean" ? cfg.neverLarger : neverLarger;

    setMode(nextMode);
    setEffort(nextEffort);
    setPreserveMetadata(nextMeta);
    setAllowLosslessPalette(nextPalette);
    setNeverLarger(nextNeverLarger);

    if (queue.length > 0) {
      void compressQueueItems(queue, {
        mode: nextMode,
        effort: nextEffort,
        preserveMetadata: nextMeta,
        allowLosslessPalette: nextPalette,
        neverLarger: nextNeverLarger,
      });
    }
  };

  const recompressAll = () => {
    if (queue.length === 0) return;
    void compressQueueItems(queue);
  };

  const handleRemoveItem = (id: string) => {
    setQueue((prev) => {
      const target = prev.find((q) => q.id === id);
      if (target) {
        try { URL.revokeObjectURL(target.originalUrl); } catch {}
        if (target.resultUrl) {
          try { URL.revokeObjectURL(target.resultUrl); } catch {}
        }
      }
      const next = prev.filter((q) => q.id !== id);
      if (selectedId === id) {
        setSelectedId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  const handleClearAll = () => {
    for (const item of queue) {
      try { URL.revokeObjectURL(item.originalUrl); } catch {}
      if (item.resultUrl) {
        try { URL.revokeObjectURL(item.resultUrl); } catch {}
      }
    }
    setQueue([]);
    setSelectedId(null);
    setVaultSavedIds(new Set());
  };

  const handleSaveSingle = (item: QueueItem) => {
    if (!item.result) return;
    void haptics.success();
    void nativeSave(item.result.blob, item.result.filename);
    useSaveDialogStore.getState().showSuccess({
      filename: item.result.filename,
      directory: "Pictures",
      fileSize: item.result.blob.size,
      blob: item.result.blob,
    });
  };

  const handleSaveToVault = async (item: QueueItem) => {
    if (!item.result) return;
    const saved = await save({
      name: item.result.filename,
      blob: item.result.blob,
      mime: item.result.mime,
      size: item.result.blob.size,
    });
    if (saved) {
      void haptics.success();
      setVaultSavedIds((prev) => new Set(prev).add(item.id));
    }
  };

  const handleDownloadBatchZip = () => {
    if (completedItems.length === 0) return;
    void haptics.success();
    const entries = completedItems.map((q) => ({
      name: q.result!.filename,
      bytes: q.result!.bytes,
    }));
    const zipBytes = buildStoredZipArchive(entries);
    const zipBlob = new Blob([zipBytes as unknown as BlobPart], { type: "application/zip" });
    const zipName = `zenodeck-lossless-${completedItems.length}-images.zip`;
    void nativeSave(zipBlob, zipName);
  };

  const updateSliderFromClientX = (clientX: number) => {
    if (!compareContainerRef.current) return;
    const rect = compareContainerRef.current.getBoundingClientRect();
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSliderPos(Math.max(2, Math.min(98, pct)));
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      enqueueFiles(e.target.files);
    }
    e.target.value = "";
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      enqueueFiles(e.dataTransfer.files);
    }
  };

  return (
    <div className="w-full max-w-full min-w-0 space-y-5">
      {/* Control Ribbon & Batch Summary */}
      <div className="panel-hud flex flex-col gap-3 rounded-2xl border border-border/70 bg-card/60 p-3.5 sm:p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setIsPresetModalOpen(true)}
            className="flex min-h-11 items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 font-mono text-xs font-bold text-emerald-500 dark:text-emerald-300 transition-all hover:bg-emerald-500/20 cursor-pointer"
          >
            <SlidersHorizontal className="size-3.5 shrink-0" />
            <span className="truncate">
              {IMAGE_COMPRESSOR_PRESETS.find((p) => p.id === activePresetId)?.name ?? "Lossless Profiles"}
            </span>
          </button>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 font-mono text-[10px] font-semibold text-emerald-500 dark:text-emerald-300">
            <ShieldCheck className="size-3 shrink-0" />
            <span>ZERO QUALITY LOSS · PSNR ∞</span>
          </span>

          {preserveMetadata ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-1 font-mono text-[10px] font-semibold text-cyan-600 dark:text-cyan-300">
              <Lock className="size-3 shrink-0" />
              <span>ZERO DATA LOSS (EXIF/ICC/XMP LOCKED)</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 font-mono text-[10px] font-semibold text-amber-600 dark:text-amber-300">
              <span>PRIVACY STRIP ACTIVE (ICC KEPT)</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex min-h-11 items-center gap-1.5 rounded-xl border border-border/80 bg-background/70 px-3.5 py-2 font-mono text-xs font-semibold text-foreground transition-colors hover:border-primary/50 cursor-pointer"
          >
            <Plus className="size-3.5" />
            <span>Add Images</span>
          </button>

          {queue.length > 0 && (
            <button
              type="button"
              onClick={recompressAll}
              disabled={isProcessingAll}
              className="flex min-h-11 items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-2 font-display text-xs font-bold tracking-wider text-zinc-950 transition-all hover:opacity-95 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={cn("size-3.5", isProcessingAll && "animate-spin")} />
              <span>{isProcessingAll ? "OPTIMIZING…" : "RE-RUN ALL"}</span>
            </button>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/bmp,image/gif,image/avif,.png,.jpg,.jpeg,.webp,.bmp,.gif"
          multiple
          className="hidden"
          onChange={handleFileChange}
        />
      </div>

      {/* Main Responsive Workspace Grid */}
      <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        {/* Left Column: DropZone + Lossless Parameter Matrix + Batch Queue */}
        <div className="space-y-4 min-w-0">
          {/* Compact Drop Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={cn(
              "flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-5 text-center transition-all cursor-pointer",
              isDragOver
                ? "border-emerald-400 bg-emerald-500/10"
                : "border-border/70 bg-card/50 hover:border-emerald-500/50 hover:bg-card/70",
            )}
          >
            <div className="grid size-11 place-items-center rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-500 dark:text-emerald-300">
              <UploadCloud className="size-5" />
            </div>
            <div>
              <p className="font-display text-xs sm:text-sm font-bold text-foreground">
                Drop PNG, JPEG, WebP or Screenshots
              </p>
              <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                100% On-Device · Batch up to 50 files · Zero Quality &amp; Metadata Loss
              </p>
            </div>
          </div>

          {/* Lossless Engine Controls */}
          <div className="panel-hud space-y-3.5 rounded-2xl border border-border/70 bg-card/60 p-4">
            <div className="space-y-1.5">
              <label className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Output Container Strategy
              </label>
              <Select
                value={mode}
                onValueChange={(v) => setMode(v as LosslessOutputMode)}
              >
                <SelectTrigger className="min-h-11 font-mono text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="native-lossless">Keep Original Format (Strict Zero-Loss)</SelectItem>
                  <SelectItem value="lossless-png">Convert to Lossless PNG (Bit-Exact)</SelectItem>
                  <SelectItem value="lossless-webp">Convert to Lossless WebP (VP8L · WASM)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Deflate / Scanline Effort
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(["balanced", "max"] as const).map((level) => (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setEffort(level)}
                    className={cn(
                      "min-h-10 rounded-xl border px-3 font-mono text-xs font-semibold transition-all cursor-pointer",
                      effort === level
                        ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                        : "border-border/70 bg-background/50 text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {level === "max" ? "Max Archival (LZ77-9)" : "Balanced Fast"}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 pt-1 border-t border-border/50">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-mono text-xs font-semibold text-foreground">Preserve All Metadata</p>
                  <p className="font-mono text-[10px] text-muted-foreground">
                    Keeps EXIF, ICC Profile, XMP, IPTC &amp; DPI (Zero Data Loss)
                  </p>
                </div>
                <Switch
                  checked={preserveMetadata}
                  onCheckedChange={setPreserveMetadata}
                  aria-label="Preserve All Metadata"
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-mono text-xs font-semibold text-foreground">Exact ≤256 Palette Packing</p>
                  <p className="font-mono text-[10px] text-muted-foreground">
                    Lossless PLTE indexing when PNG has ≤256 exact colors
                  </p>
                </div>
                <Switch
                  checked={allowLosslessPalette}
                  onCheckedChange={setAllowLosslessPalette}
                  aria-label="Exact Palette Packing"
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-mono text-xs font-semibold text-foreground">Never-Larger Guard</p>
                  <p className="font-mono text-[10px] text-muted-foreground">
                    Keeps original file if output would be larger
                  </p>
                </div>
                <Switch
                  checked={neverLarger}
                  onCheckedChange={setNeverLarger}
                  aria-label="Never-Larger Guard"
                />
              </div>
            </div>
          </div>

          {/* Queue & Batch ZIP Actions */}
          {queue.length > 0 && (
            <div className="panel-hud space-y-3 rounded-2xl border border-border/70 bg-card/60 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
                  Batch Queue ({queue.length})
                </span>
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="font-mono text-[10px] text-muted-foreground hover:text-destructive cursor-pointer"
                >
                  Clear All
                </button>
              </div>

              <ul className="scroll-hud max-h-64 space-y-2 overflow-y-auto pr-1">
                {queue.map((item) => {
                  const active = selectedItem?.id === item.id;
                  const res = item.result;
                  return (
                    <li key={item.id}>
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedId(item.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedId(item.id);
                          }
                        }}
                        className={cn(
                          "flex items-center gap-2.5 rounded-xl border p-2.5 transition-all cursor-pointer",
                          active
                            ? "border-emerald-500/60 bg-emerald-500/10"
                            : "border-border/60 bg-background/40 hover:border-border",
                        )}
                      >
                        <img
                          src={item.resultUrl || item.originalUrl}
                          alt={item.file.name}
                          className="size-10 shrink-0 rounded-lg border border-border/50 object-cover bg-black/20"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-mono text-[11px] font-semibold text-foreground">
                            {item.file.name}
                          </p>
                          <p className="font-mono text-[10px] text-muted-foreground">
                            {item.status === "processing" && "Optimizing bitstreams…"}
                            {item.status === "queued" && "Queued…"}
                            {item.status === "error" && (item.error || "Error")}
                            {item.status === "done" && res && (
                              res.retainedOriginal
                                ? `${formatBytes(res.originalSize)} · Already Optimal`
                                : `${formatBytes(res.originalSize)} → ${formatBytes(res.compressedSize)} (−${res.savedPercent}%)`
                            )}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveItem(item.id);
                          }}
                          aria-label={`Remove ${item.file.name}`}
                          className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {batchSummary.count >= 2 && (
                <button
                  type="button"
                  onClick={handleDownloadBatchZip}
                  className="flex w-full min-h-11 items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 font-display text-xs font-bold tracking-wider text-emerald-600 dark:text-emerald-300 transition-all hover:bg-emerald-500/25 cursor-pointer"
                >
                  <Archive className="size-4" />
                  <span>
                    DOWNLOAD ALL ZIP ({batchSummary.count} FILES · SAVED {formatBytes(batchSummary.saved)})
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Right Column: Visual Verification, Savings Proof & Metadata Preservation Report */}
        <div className="space-y-4 min-w-0">
          {!selectedItem ? (
            <div className="panel-hud grid min-h-[340px] place-items-center rounded-2xl border border-dashed border-border/70 bg-card/40 p-8 text-center">
              <div className="max-w-md space-y-2.5">
                <div className="mx-auto grid size-12 place-items-center rounded-2xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-500 dark:text-emerald-300">
                  <FileImage className="size-6" />
                </div>
                <h2 className="font-display text-sm sm:text-base font-bold text-foreground">
                  Mathematical Zero-Loss Compression Lab
                </h2>
                <p className="font-mono text-xs leading-relaxed text-muted-foreground">
                  Drop screenshots, UI exports, PNG graphics, or camera JPEGs. Every compressed file is
                  verified bit-exact (`Max Pixel Δ = 0`) with EXIF, ICC color profiles, and XMP/DPI chunks retained intact.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Metrics & Verification Scorecard */}
              {selectedItem.result && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="panel-hud space-y-3 rounded-2xl border border-emerald-500/35 bg-card/65 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-emerald-500/40 bg-emerald-500/15 text-emerald-500 dark:text-emerald-300">
                        <ShieldCheck className="size-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-mono text-xs font-bold text-foreground">
                          {selectedItem.result.filename}
                        </p>
                        <p className="font-mono text-[10px] text-muted-foreground">
                          {selectedItem.result.width > 0
                            ? `${selectedItem.result.width} × ${selectedItem.result.height} px · `
                            : ""}
                          {selectedItem.result.format.toUpperCase()} · {selectedItem.result.verification.psnrLabel}
                        </p>
                      </div>
                    </div>

                    <span
                      className={cn(
                        "rounded-full border px-3 py-1 font-mono text-[11px] font-bold",
                        selectedItem.result.savedBytes > 0
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                          : "border-cyan-500/40 bg-cyan-500/15 text-cyan-600 dark:text-cyan-300",
                      )}
                    >
                      {selectedItem.result.savedBytes > 0
                        ? `−${selectedItem.result.savedPercent}% (${formatBytes(selectedItem.result.savedBytes)} saved)`
                        : "Already at Lossless Floor"}
                    </span>
                  </div>

                  {/* 4-cell Proof Row */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="rounded-xl border border-border/60 bg-background/50 p-2.5">
                      <p className="font-mono text-[9px] uppercase text-muted-foreground">Original</p>
                      <p className="font-mono text-xs font-bold text-foreground">
                        {formatBytes(selectedItem.result.originalSize)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-border/60 bg-background/50 p-2.5">
                      <p className="font-mono text-[9px] uppercase text-muted-foreground">Compressed</p>
                      <p className="font-mono text-xs font-bold text-emerald-500 dark:text-emerald-300">
                        {formatBytes(selectedItem.result.compressedSize)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-border/60 bg-background/50 p-2.5">
                      <p className="font-mono text-[9px] uppercase text-muted-foreground">Pixel Diff</p>
                      <p className="font-mono text-xs font-bold text-foreground">
                        Max Δ = {selectedItem.result.verification.maxChannelDelta} ({selectedItem.result.verification.alteredPixels} px)
                      </p>
                    </div>
                    <div className="rounded-xl border border-border/60 bg-background/50 p-2.5">
                      <p className="font-mono text-[9px] uppercase text-muted-foreground">Metadata</p>
                      <p className="font-mono text-xs font-bold text-cyan-600 dark:text-cyan-300">
                        {selectedItem.result.metadataReport.filter((m) => m.preserved).length}/
                        {selectedItem.result.metadataReport.length} Chunks Kept
                      </p>
                    </div>
                  </div>

                  {/* Applied Optimization Techniques */}
                  <div className="flex flex-wrap gap-1.5">
                    {selectedItem.result.optimizationsApplied.map((note, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-background/60 px-2 py-0.5 font-mono text-[10px] text-muted-foreground"
                      >
                        <Sparkles className="size-2.5 text-emerald-500 shrink-0" />
                        <span>{note}</span>
                      </span>
                    ))}
                  </div>

                  {/* Primary Export Actions */}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleSaveSingle(selectedItem)}
                      className="flex flex-1 min-h-11 min-w-[160px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-4 font-display text-xs font-bold tracking-wider text-zinc-950 transition-all hover:opacity-95 cursor-pointer"
                    >
                      <Download className="size-4" />
                      <span>SAVE LOSSLESS IMAGE</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleSaveToVault(selectedItem)}
                      className={cn(
                        "flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 font-mono text-xs font-semibold transition-all cursor-pointer",
                        vaultSavedIds.has(selectedItem.id)
                          ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-500"
                          : "border-border/80 bg-background/60 text-foreground hover:border-primary/40",
                      )}
                    >
                      {vaultSavedIds.has(selectedItem.id) ? (
                        <>
                          <Check className="size-3.5" />
                          <span>Saved in Vault</span>
                        </>
                      ) : (
                        <>
                          <Database className="size-3.5" />
                          <span>Save to Vault</span>
                        </>
                      )}
                    </button>
                  </div>
                </motion.div>
              )}

              {/* Visual Split & Pixel Inspection Viewport */}
              <div className="panel-hud space-y-3 rounded-2xl border border-border/70 bg-card/60 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {(["compare", "after", "before"] as const).map((vm) => (
                      <button
                        key={vm}
                        type="button"
                        onClick={() => setViewMode(vm)}
                        className={cn(
                          "min-h-9 rounded-lg border px-2.5 font-mono text-[11px] font-semibold uppercase cursor-pointer",
                          viewMode === vm
                            ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                            : "border-border/60 bg-background/40 text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {vm === "compare" ? "Split Compare" : vm === "after" ? "Compressed" : "Original"}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onPointerDown={() => setIsHoldingOriginal(true)}
                      onPointerUp={() => setIsHoldingOriginal(false)}
                      onPointerLeave={() => setIsHoldingOriginal(false)}
                      className="flex min-h-9 items-center gap-1 rounded-lg border border-border/60 bg-background/50 px-2.5 font-mono text-[10px] font-semibold text-foreground hover:border-primary/40 cursor-pointer select-none"
                    >
                      <Eye className="size-3" />
                      <span>Hold = Before</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setZoom200((z) => !z)}
                      className={cn(
                        "flex min-h-9 items-center gap-1 rounded-lg border px-2.5 font-mono text-[10px] font-semibold cursor-pointer",
                        zoom200
                          ? "border-cyan-500/50 bg-cyan-500/15 text-cyan-600 dark:text-cyan-300"
                          : "border-border/60 bg-background/50 text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <ZoomIn className="size-3" />
                      <span>{zoom200 ? "200% Pixel Loupe" : "Fit"}</span>
                    </button>
                  </div>
                </div>

                <div
                  ref={compareContainerRef}
                  onPointerDown={(e) => {
                    if (viewMode === "compare") {
                      setIsDraggingSlider(true);
                      updateSliderFromClientX(e.clientX);
                    }
                  }}
                  onPointerMove={(e) => {
                    if (isDraggingSlider && viewMode === "compare") {
                      updateSliderFromClientX(e.clientX);
                    }
                  }}
                  onPointerUp={() => setIsDraggingSlider(false)}
                  onPointerLeave={() => setIsDraggingSlider(false)}
                  className={cn(
                    "relative flex min-h-[260px] max-h-[60vh] w-full items-center justify-center overflow-hidden rounded-xl border border-border/60 bg-zinc-950/90",
                    viewMode === "compare" && "cursor-ew-resize touch-none select-none",
                  )}
                >
                  <AnimatePresence mode="wait">
                    <img
                      src={
                        isHoldingOriginal || viewMode === "before"
                          ? selectedItem.originalUrl
                          : selectedItem.resultUrl || selectedItem.originalUrl
                      }
                      alt={selectedItem.file.name}
                      style={{
                        transform: zoom200 ? "scale(2)" : "scale(1)",
                        imageRendering: zoom200 ? "pixelated" : "auto",
                      }}
                      className="max-h-[56vh] w-auto object-contain transition-transform duration-150"
                    />
                  </AnimatePresence>

                  {viewMode === "compare" && selectedItem.resultUrl && !isHoldingOriginal && (
                    <>
                      <div
                        className="absolute inset-0 overflow-hidden pointer-events-none flex items-center justify-center"
                        style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
                      >
                        <img
                          src={selectedItem.originalUrl}
                          alt="Original"
                          style={{
                            transform: zoom200 ? "scale(2)" : "scale(1)",
                            imageRendering: zoom200 ? "pixelated" : "auto",
                          }}
                          className="max-h-[56vh] w-auto object-contain"
                        />
                        <span className="absolute top-3 left-3 rounded bg-black/80 px-2 py-0.5 font-mono text-[9px] font-bold text-white">
                          BEFORE ({formatBytes(selectedItem.file.size)})
                        </span>
                      </div>

                      <span className="absolute top-3 right-3 rounded bg-emerald-600/90 px-2 py-0.5 font-mono text-[9px] font-bold text-white pointer-events-none">
                        AFTER ({selectedItem.result ? formatBytes(selectedItem.result.compressedSize) : ""})
                      </span>

                      <div
                        className="absolute top-0 bottom-0 z-10 w-0.5 bg-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.9)]"
                        style={{ left: `${sliderPos}%` }}
                      >
                        <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 grid size-7 place-items-center rounded-full border-2 border-white bg-emerald-600 text-white shadow-lg">
                          <Split className="size-3.5" />
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Metadata & Color Profile Audit Table */}
              {selectedItem.result && selectedItem.result.metadataReport.length > 0 && (
                <div className="panel-hud space-y-2.5 rounded-2xl border border-border/70 bg-card/60 p-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Layers className="size-4 text-cyan-500" />
                      <h3 className="font-display text-xs font-bold uppercase tracking-wider text-foreground">
                        Embedded Data &amp; Color Profile Audit
                      </h3>
                    </div>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {selectedItem.result.metadataReport.length} segment(s) detected
                    </span>
                  </div>

                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {selectedItem.result.metadataReport.map((seg, i) => (
                      <div
                        key={`${seg.type}-${i}`}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border/50 bg-background/50 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-mono text-[11px] font-semibold text-foreground">
                            {seg.label}
                          </p>
                          <p className="font-mono text-[9px] text-muted-foreground">
                            {seg.type} · {formatBytes(seg.bytes)}
                          </p>
                        </div>
                        <span
                          className={cn(
                            "shrink-0 rounded px-2 py-0.5 font-mono text-[9px] font-bold uppercase",
                            seg.preserved
                              ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                              : "border border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-300",
                          )}
                        >
                          {seg.preserved ? "PRESERVED" : "STRIPPED"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <PresetSelectorModal
        isOpen={isPresetModalOpen}
        onClose={() => setIsPresetModalOpen(false)}
        toolId="image-compressor"
        toolTitle="Lossless Image Compressor Profiles"
        subtitle="Zero quality loss & full metadata preservation configurations"
        builtinPresets={IMAGE_COMPRESSOR_PRESETS}
        activePresetId={activePresetId}
        onSelectPreset={handleApplyPreset}
        currentSettings={{
          mode,
          effort,
          preserveMetadata,
          allowLosslessPalette,
          neverLarger,
        }}
      />
    </div>
  );
}
