"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import {
  Check,
  Copy,
  Database,
  Download,
  FileUp,
  Film,
  Loader2,
  Merge,
  Minus,
  Plus,
  Search,
  Sparkles,
  Split,
  Square,
  Subtitles,
  Trash2,
  Type,
  Wand2,
} from "lucide-react";
import { StudioFrame } from "@/components/tools/studio-frame";
import { DropZone } from "@/components/media/drop-zone";
import { ProcessingStatus } from "@/components/media/processing-status";
import { OutputCard } from "@/components/media/output-card";
import { useWhisperTranscriber } from "@/hooks/use-whisper-transcriber";
import { useMediaJob, type JobSpec } from "@/hooks/use-media-job";
import { useFFmpegEngine } from "@/lib/ffmpeg/use-ffmpeg";
import { useWorkstationStore } from "@/hooks/useWorkstationStore";
import { useVault } from "@/lib/vault/vault-context";
import { useToast } from "@/hooks/use-toast";
import { nativeSave } from "@/lib/native-save";
import { setClipboardText } from "@/lib/clipboard";
import { formatBytes } from "@/lib/format";
import { baseName, isVideoFile } from "@/lib/media/ffmpeg-jobs";
import { fetchCachedPackFromMirrors } from "@/lib/wasm/on-demand-pack-loader";
import { probeAudioDuration, probeVideo, type VideoMeta } from "@/lib/media/probe";
import {
  formatSubtitleTimestamp,
  parseSubtitles,
  type SubtitleCue,
} from "@/lib/media/media-utilities-engine";
import {
  buildBurnInFfmpegArgs,
  buildStyledAss,
  CAPTION_FONT_MIRRORS,
  CAPTION_FONT_PACK_KEY,
  CAPTION_FONT_VIRTUAL_FILE,
  CAPTION_STYLE_PRESETS,
  chunksToSubtitleCues,
  deleteCue,
  formatCuesToFormat,
  mergeAdjacentCues,
  needsAacTranscode,
  shiftCues,
  splitCueAtMidpoint,
  updateCueText,
  updateCueTiming,
  WHISPER_LANGUAGES,
  WHISPER_MODEL_LIST,
  WHISPER_MODELS,
  type CaptionAlignment,
  type CaptionExportFormat,
  type CaptionGranularity,
  type CaptionStyleConfig,
  type CaptionStylePresetId,
  type WhisperModelKey,
} from "@/lib/captions/caption-engine";
import { cn } from "@/lib/utils";
import type { StudioModeOption } from "@/components/tools/studio-mode-bar";

type StudioMode = "transcribe" | "edit" | "burn";

const EXPORT_MIMES: Record<CaptionExportFormat, string> = {
  srt: "application/x-subrip;charset=utf-8",
  vtt: "text/vtt;charset=utf-8",
  ass: "text/x-ssa;charset=utf-8",
  txt: "text/plain;charset=utf-8",
};

const STUDIO_ACCEPT =
  "video/*,audio/*,.mp4,.mov,.mkv,.webm,.avi,.mp3,.wav,.m4a,.flac,.ogg,.opus";

function sanitizeVirtualFilename(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/_+/g, "_");
  return cleaned.slice(0, 80) || "input_media.mp4";
}

function getActiveCue(cues: SubtitleCue[], currentTimeSec: number): SubtitleCue | null {
  const ms = currentTimeSec * 1000;
  for (let i = 0; i < cues.length; i++) {
    if (ms >= cues[i].startMs && ms <= cues[i].endMs) {
      return cues[i];
    }
  }
  return null;
}

export function AutoCaptionStudio() {
  const { toast } = useToast();
  const { save: saveToVault } = useVault();
  const { engine, boot, state: engineState } = useFFmpegEngine();
  const mediaJob = useMediaJob();
  const whisper = useWhisperTranscriber();

  const [activeMode, setActiveMode] = useState<StudioMode>("transcribe");
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaMeta, setMediaMeta] = useState<VideoMeta>({ durationSec: 0, width: 0, height: 0 });
  const [currentTimeSec, setCurrentTimeSec] = useState(0);

  // Transcription configuration
  const [modelKey, setModelKey] = useState<WhisperModelKey>("tiny-en");
  const [language, setLanguage] = useState<string>("auto");
  const [task, setTask] = useState<"transcribe" | "translate">("transcribe");
  const [granularity, setGranularity] = useState<CaptionGranularity>("standard");

  // Cue editing tools
  const [findQuery, setFindQuery] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [shiftDeltaInput, setShiftDeltaInput] = useState("0");
  const [copiedTranscript, setCopiedTranscript] = useState(false);
  const [vaultSaved, setVaultSaved] = useState(false);

  // Burn-in style & font pack state
  const [style, setStyle] = useState<CaptionStyleConfig>(
    () => ({ ...CAPTION_STYLE_PRESETS.classic.config }),
  );
  const [fontLoading, setFontLoading] = useState(false);
  const [fontPercent, setFontPercent] = useState(0);
  const [burnError, setBurnError] = useState<string | null>(null);

  const importInputRef = useRef<HTMLInputElement>(null);
  const playerRef = useRef<HTMLMediaElement | null>(null);
  const pendingBurnSpecRef = useRef<JobSpec | null>(null);
  const prevWhisperPhaseRef = useRef(whisper.phase);

  const modelSpec = WHISPER_MODELS[modelKey];
  const hasVideo = mediaFile ? isVideoFile(mediaFile) : false;

  // Derived object URL for live synced playback preview (always revoked on cleanup)
  const mediaUrl = useMemo(
    () => (mediaFile ? URL.createObjectURL(mediaFile) : null),
    [mediaFile],
  );
  useEffect(
    () => () => {
      if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    },
    [mediaUrl],
  );

  // Consume one-shot cross-tool handoff payload (Downloader, Converter, Recorder)
  useEffect(() => {
    const payload = useWorkstationStore.getState().consumeHandoffFile();
    if (!payload) return;
    const incoming =
      payload.file instanceof File
        ? payload.file
        : new File([payload.file], payload.filename, {
            type: payload.mimeType || "video/mp4",
          });
    setMediaFile(incoming);
    toast({
      title: "Media Loaded",
      description: `Ready to transcribe "${incoming.name}" offline.`,
    });
  }, [toast]);

  // Probe duration/dimensions natively without booting FFmpeg
  useEffect(() => {
    if (!mediaFile) {
      setMediaMeta({ durationSec: 0, width: 0, height: 0 });
      return;
    }
    let cancelled = false;
    const taskPromise = isVideoFile(mediaFile)
      ? probeVideo(mediaFile)
      : probeAudioDuration(mediaFile).then((d) => ({ durationSec: d, width: 0, height: 0 }));
    taskPromise
      .then((meta) => {
        if (!cancelled) setMediaMeta(meta);
      })
      .catch(() => {
        if (!cancelled) setMediaMeta({ durationSec: 0, width: 0, height: 0 });
      });
    return () => {
      cancelled = true;
    };
  }, [mediaFile]);

  // Automatically jump into Edit mode once transcription finishes with cues
  useEffect(() => {
    if (
      prevWhisperPhaseRef.current !== "done" &&
      whisper.phase === "done" &&
      whisper.cues.length > 0
    ) {
      setActiveMode("edit");
      toast({
        title: "Captions Ready",
        description: `Generated ${whisper.cues.length} timestamped cues on-device.`,
      });
    }
    prevWhisperPhaseRef.current = whisper.phase;
  }, [whisper.phase, whisper.cues.length, toast]);

  // Execute deferred burn-in job once lazy FFmpeg boot resolves into context
  useEffect(() => {
    if (engine && pendingBurnSpecRef.current) {
      const spec = pendingBurnSpecRef.current;
      pendingBurnSpecRef.current = null;
      void mediaJob.run(spec);
    }
  }, [engine, mediaJob]);

  const modes: StudioModeOption<StudioMode>[] = useMemo(
    () => [
      {
        id: "transcribe",
        label: "Transcribe",
        shortLabel: "Transcribe",
        icon: Sparkles,
        description: "On-device Whisper AI speech-to-text",
      },
      {
        id: "edit",
        label: "Edit & Export",
        shortLabel: "Edit",
        icon: Subtitles,
        badge: whisper.cues.length > 0 ? String(whisper.cues.length) : undefined,
        description: "Edit cues, re-time, export SRT/VTT/ASS/TXT",
      },
      {
        id: "burn",
        label: "Burn-In MP4",
        shortLabel: "Burn",
        icon: Film,
        description: "Hardcode styled captions via FFmpeg libass",
      },
    ],
    [whisper.cues.length],
  );

  const packStatusLabel = useMemo(() => {
    if (whisper.backend === "webgpu") return "WebGPU Accelerated";
    if (whisper.backend === "wasm") {
      return `WASM · ${whisper.threads} Thread${whisper.threads === 1 ? "" : "s"}`;
    }
    if (whisper.loadedModel) return `Cached: ${WHISPER_MODELS[whisper.loadedModel].shortLabel}`;
    return "On-Demand Model";
  }, [whisper.backend, whisper.loadedModel, whisper.threads]);

  const activeError = burnError || mediaJob.error || whisper.error;

  const dismissError = useCallback(() => {
    setBurnError(null);
    whisper.clearError();
  }, [whisper]);

  const handleSelectFile = useCallback((file: File) => {
    setMediaFile(file);
    setCurrentTimeSec(0);
    setBurnError(null);
    setVaultSaved(false);
    mediaJob.reset();
  }, [mediaJob]);

  const handleClearFile = useCallback(() => {
    setMediaFile(null);
    setMediaMeta({ durationSec: 0, width: 0, height: 0 });
    setCurrentTimeSec(0);
    setBurnError(null);
    mediaJob.reset();
  }, [mediaJob]);

  const handleStartTranscription = useCallback(async () => {
    if (!mediaFile) return;
    setBurnError(null);
    setVaultSaved(false);
    await whisper.transcribeFile(mediaFile, {
      modelKey,
      language: modelSpec.multilingual ? language : undefined,
      task: modelSpec.multilingual ? task : "transcribe",
      maxWordsPerLine: granularity === "reels" ? 4 : 10,
      durationHintSec: mediaMeta.durationSec || undefined,
    });
  }, [
    mediaFile,
    whisper,
    modelKey,
    modelSpec.multilingual,
    language,
    task,
    granularity,
    mediaMeta.durationSec,
  ]);

  const handleGranularityRechunk = useCallback(
    (next: CaptionGranularity) => {
      setGranularity(next);
      if (whisper.rawChunks.length > 0) {
        const rechunked = chunksToSubtitleCues(whisper.rawChunks, {
          maxWordsPerLine: next === "reels" ? 4 : 10,
          fallbackDurationSec: mediaMeta.durationSec || undefined,
        });
        whisper.setCues(rechunked);
      }
    },
    [whisper, mediaMeta.durationSec],
  );

  const handleImportSubtitles = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = parseSubtitles(text);
        if (parsed.length === 0) {
          throw new Error("No valid SRT, VTT, or ASS cues found in that file.");
        }
        whisper.setCues(parsed);
        setActiveMode("edit");
        toast({
          title: "Subtitles Imported",
          description: `Loaded ${parsed.length} cues from "${file.name}".`,
        });
      } catch (err) {
        toast({
          title: "Import Failed",
          description: err instanceof Error ? err.message : "Could not parse subtitle file.",
          variant: "destructive",
        });
      }
    },
    [whisper, toast],
  );

  const handleSeek = useCallback((ms: number) => {
    const targetSec = Math.max(0, ms / 1000);
    setCurrentTimeSec(targetSec);
    if (playerRef.current) {
      playerRef.current.currentTime = targetSec;
    }
  }, []);

  const handleFindReplaceAll = useCallback(() => {
    if (!findQuery) return;
    let count = 0;
    const next = whisper.cues.map((c) => {
      if (!c.text.includes(findQuery)) return c;
      count += 1;
      return { ...c, text: c.text.split(findQuery).join(replaceText) };
    });
    whisper.setCues(next);
    toast({
      title: count > 0 ? "Replaced Text" : "No Matches",
      description: count > 0 ? `Updated ${count} caption cue${count === 1 ? "" : "s"}.` : `No cues contained "${findQuery}".`,
    });
  }, [findQuery, replaceText, whisper, toast]);

  const handleGlobalShift = useCallback(
    (deltaMs: number) => {
      if (!Number.isFinite(deltaMs) || deltaMs === 0) return;
      whisper.setCues((prev) => shiftCues(prev, deltaMs));
    },
    [whisper],
  );

  const handleAddCue = useCallback(() => {
    const lastEnd = whisper.cues.length > 0 ? whisper.cues[whisper.cues.length - 1].endMs : 0;
    whisper.setCues((prev) => [
      ...prev,
      { startMs: lastEnd, endMs: lastEnd + 2000, text: "New caption line" },
    ]);
  }, [whisper]);

  const resolution = useMemo(
    () => ({
      width: mediaMeta.width > 0 ? mediaMeta.width : 1920,
      height: mediaMeta.height > 0 ? mediaMeta.height : 1080,
    }),
    [mediaMeta.width, mediaMeta.height],
  );

  const exportStem = useMemo(
    () => (mediaFile ? baseName(mediaFile.name) : "zenodeck-captions"),
    [mediaFile],
  );

  const handleExport = useCallback(
    async (format: CaptionExportFormat) => {
      if (whisper.cues.length === 0) return;
      const content = formatCuesToFormat(whisper.cues, format, style, resolution);
      const blob = new Blob([content], { type: EXPORT_MIMES[format] });
      await nativeSave(blob, `${exportStem}.${format}`);
    },
    [whisper.cues, style, resolution, exportStem],
  );

  const handleCopyTranscript = useCallback(async () => {
    if (whisper.cues.length === 0) return;
    const text = formatCuesToFormat(whisper.cues, "txt");
    const ok = await setClipboardText(text);
    if (ok) {
      setCopiedTranscript(true);
      setTimeout(() => setCopiedTranscript(false), 1800);
      toast({ title: "Copied!", description: "Plain transcript copied to clipboard." });
    }
  }, [whisper.cues, toast]);

  const handleSaveTranscriptToVault = useCallback(async () => {
    if (whisper.cues.length === 0) return;
    const content = formatCuesToFormat(whisper.cues, "srt");
    const blob = new Blob([content], { type: EXPORT_MIMES.srt });
    const item = await saveToVault({
      name: `${exportStem}.srt`,
      blob,
      mime: "application/x-subrip",
      size: blob.size,
    });
    if (item) {
      setVaultSaved(true);
      toast({ title: "Saved to Vault", description: `Stored "${exportStem}.srt" locally.` });
    }
  }, [whisper.cues, exportStem, saveToVault, toast]);

  const handleSelectStylePreset = useCallback((presetId: CaptionStylePresetId) => {
    const preset = CAPTION_STYLE_PRESETS[presetId];
    setStyle({ ...preset.config });
  }, []);

  const handleBurnCaptions = useCallback(async () => {
    setBurnError(null);
    if (!mediaFile || !isVideoFile(mediaFile)) {
      setBurnError("Burn-in requires a video file (MP4, MOV, MKV, or WebM).");
      return;
    }
    if (whisper.cues.length === 0) {
      setBurnError("Generate or import caption cues before burning them into video.");
      return;
    }

    try {
      setFontLoading(true);
      setFontPercent(0);
      const pack = await fetchCachedPackFromMirrors(
        CAPTION_FONT_PACK_KEY,
        CAPTION_FONT_MIRRORS,
        {
          onProgress: (p) => setFontPercent(p.percent),
        },
      );
      setFontLoading(false);

      const assString = buildStyledAss(whisper.cues, style, resolution);
      const encoder = new TextEncoder();
      const safeName = sanitizeVirtualFilename(mediaFile.name);
      const outName = `${exportStem}-captioned.mp4`;
      const outVirtual = "captioned_out.mp4";
      const assVirtual = "captions.ass";

      const spec: JobSpec = {
        inputFiles: [{ file: mediaFile, name: safeName, mountPoint: "/mnt_0" }],
        write: [
          { path: assVirtual, data: encoder.encode(assString) },
          { path: CAPTION_FONT_VIRTUAL_FILE, data: new Uint8Array(pack.buffer) },
        ],
        passes: [
          {
            exec: buildBurnInFfmpegArgs({
              inputPath: `/mnt_0/${safeName}`,
              assPath: assVirtual,
              outputPath: outVirtual,
              fontsDir: ".",
              audioMode: needsAacTranscode(mediaFile.name) ? "aac" : "copy",
            }),
            label: "Burning styled captions (libass)",
          },
        ],
        read: [{ path: outVirtual, mime: "video/mp4", name: outName }],
        cleanup: [assVirtual, CAPTION_FONT_VIRTUAL_FILE, outVirtual],
      };

      if (engine) {
        await mediaJob.run(spec);
      } else {
        pendingBurnSpecRef.current = spec;
        const booted = await boot();
        if (!booted) {
          pendingBurnSpecRef.current = null;
          setBurnError("Failed to initialize FFmpeg WASM engine for video burn-in.");
        }
      }
    } catch (err) {
      pendingBurnSpecRef.current = null;
      setFontLoading(false);
      setBurnError(
        err instanceof Error
          ? err.message
          : "Unable to download the caption font pack or prepare FFmpeg burn-in.",
      );
    }
  }, [mediaFile, whisper.cues, style, resolution, exportStem, engine, boot, mediaJob]);

  const activeCue = useMemo(
    () => getActiveCue(whisper.cues, currentTimeSec),
    [whisper.cues, currentTimeSec],
  );

  const previewOverlayStyle = useMemo(() => {
    const positionClass =
      style.alignment === "top"
        ? "top-4 items-start"
        : style.alignment === "center"
          ? "inset-y-0 items-center"
          : "bottom-14 items-end";
    return positionClass;
  }, [style.alignment]);

  const previewTextBoxStyle = useMemo(() => {
    const isBoxed = style.borderStyle === 3;
    const clampedPx = Math.max(13, Math.min(34, Math.round(style.fontSize * 0.34)));
    return {
      color: style.karaoke ? style.highlightColor : style.primaryColor,
      fontSize: `${clampedPx}px`,
      fontWeight: style.bold ? 800 : 500,
      textTransform: style.uppercase ? ("uppercase" as const) : ("none" as const),
      backgroundColor: isBoxed
        ? `${style.backColor}${Math.round(Math.max(0, Math.min(1, style.backOpacity)) * 255)
            .toString(16)
            .padStart(2, "0")}`
        : "transparent",
      textShadow: isBoxed
        ? "none"
        : `0 2px 6px ${style.outlineColor}, 1px 1px 0 ${style.outlineColor}, -1px -1px 0 ${style.outlineColor}, 1px -1px 0 ${style.outlineColor}, -1px 1px 0 ${style.outlineColor}`,
      padding: isBoxed ? "6px 12px" : "2px 6px",
      borderRadius: isBoxed ? "10px" : "4px",
    };
  }, [style]);

  const handoffPayload = useMemo(
    () =>
      mediaFile
        ? {
            file: mediaFile,
            filename: mediaFile.name,
            mimeType: mediaFile.type || "video/mp4",
            sourceTool: "auto-caption-studio",
          }
        : null,
    [mediaFile],
  );

  return (
    <StudioFrame<StudioMode>
      modes={modes}
      activeMode={activeMode}
      onChangeMode={setActiveMode}
      engineLabel="100% On-Device · Zero Cloud Uploads"
      packStatusLabel={packStatusLabel}
      error={activeError}
      onDismissError={dismissError}
      handoffPayload={handoffPayload}
      handoffTargets={[
        { toolId: "video-compressor", label: "Compress Video" },
        { toolId: "slowed-reverb", label: "Slowed + Reverb" },
        { toolId: "gif-maker", label: "Make GIF" },
      ]}
      headerExtra={
        <>
          <input
            ref={importInputRef}
            type="file"
            accept=".srt,.vtt,.ass,.ssa,.txt"
            className="hidden"
            onChange={(e) => void handleImportSubtitles(e)}
          />
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-border/70 bg-secondary/60 px-3 font-mono text-[10px] font-semibold uppercase tracking-wider text-foreground hover:border-primary/50 hover:bg-secondary cursor-pointer"
          >
            <FileUp className="size-3.5" aria-hidden="true" />
            <span>Import SRT/VTT</span>
          </button>
          <button
            type="button"
            onClick={() => void whisper.clearModelCache()}
            disabled={whisper.busy}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-border/70 bg-card/60 px-3 font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground hover:border-red-400/50 hover:text-red-300 cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            <span>Clear Cache</span>
          </button>
        </>
      }
    >
      {/* ---------------- MODE 1: TRANSCRIBE ---------------- */}
      {activeMode === "transcribe" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-4">
            <DropZone
              accept={STUDIO_ACCEPT}
              file={mediaFile}
              onFile={handleSelectFile}
              onClear={handleClearFile}
              preview={hasVideo ? "video" : mediaFile ? "audio" : "none"}
              label="Drop video or audio to caption offline"
              hint="MP4, MOV, MKV, WebM, MP3, WAV, M4A, FLAC, OGG · Processed locally"
              disabled={whisper.busy}
              onProbed={setMediaMeta}
            />

            {(whisper.busy || whisper.partialText || whisper.statusNote) && (
              <div
                aria-live="polite"
                className="rounded-xl border border-primary/30 bg-card/65 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-mono text-xs font-semibold text-foreground">
                    {whisper.busy ? (
                      <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
                    ) : (
                      <Check className="size-4 text-emerald-400" aria-hidden="true" />
                    )}
                    <span>
                      {whisper.phase === "decoding-audio"
                        ? "Decoding 16 kHz Mono Audio"
                        : whisper.phase === "loading-model"
                          ? `Loading ${modelSpec.label} (${modelSpec.sizeLabel})`
                          : whisper.phase === "transcribing"
                            ? `Transcribing (${whisper.chunkCount} chunk${whisper.chunkCount === 1 ? "" : "s"} done)`
                            : whisper.statusNote ?? "Ready"}
                    </span>
                  </div>
                  {whisper.busy && (
                    <button
                      type="button"
                      onClick={whisper.cancel}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 font-mono text-[10px] font-semibold uppercase text-red-300 hover:bg-red-500/20 cursor-pointer"
                    >
                      <Square className="size-3 fill-current" aria-hidden="true" />
                      <span>Cancel</span>
                    </button>
                  )}
                </div>

                {whisper.download && (
                  <div className="space-y-1.5">
                    <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-primary via-plasma to-neon transition-all duration-200"
                        style={{ width: `${whisper.download.percent}%` }}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-muted-foreground">
                      <span className="truncate max-w-[65%]">{whisper.download.activeFile}</span>
                      <span>
                        {whisper.download.totalBytes > 0
                          ? `${formatBytes(whisper.download.loadedBytes)} / ${formatBytes(whisper.download.totalBytes)} (${whisper.download.percent}%)`
                          : `${whisper.download.percent}%`}
                      </span>
                    </div>
                  </div>
                )}

                {whisper.statusNote && whisper.busy && (
                  <p className="font-mono text-[11px] text-muted-foreground">{whisper.statusNote}</p>
                )}

                {whisper.partialText && (
                  <div className="max-h-36 overflow-y-auto rounded-lg border border-border/60 bg-background/70 p-3 font-mono text-xs leading-relaxed text-foreground">
                    {whisper.partialText}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-xl border border-border/60 bg-card/60 p-4 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-foreground flex items-center gap-2">
                  <Wand2 className="size-4 text-primary" aria-hidden="true" />
                  <span>Whisper Engine Settings</span>
                </h2>
                <span className="rounded-full border border-border/70 bg-secondary/70 px-2.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                  One-time cache
                </span>
              </div>

              <div className="space-y-2">
                <span className="block font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Model Size
                </span>
                <div className="grid grid-cols-1 gap-2">
                  {WHISPER_MODEL_LIST.map((m) => {
                    const selected = modelKey === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        disabled={whisper.busy}
                        onClick={() => setModelKey(m.id)}
                        className={cn(
                          "flex min-h-[56px] w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer disabled:opacity-60",
                          selected
                            ? "border-primary/70 bg-primary/15 text-foreground"
                            : "border-border/60 bg-background/40 text-muted-foreground hover:border-primary/40 hover:text-foreground",
                        )}
                      >
                        <div className="min-w-0">
                          <p className="font-mono text-xs font-bold text-foreground truncate">
                            {m.label}
                          </p>
                          <p className="font-mono text-[10px] text-muted-foreground">
                            {m.description}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-lg border border-border/70 bg-secondary/80 px-2 py-1 font-mono text-[10px] font-bold text-foreground">
                          {m.sizeLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1.5">
                  <span className="block font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    Spoken Language
                  </span>
                  <select
                    value={modelSpec.multilingual ? language : "english"}
                    disabled={!modelSpec.multilingual || whisper.busy}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-xs text-foreground disabled:opacity-60"
                  >
                    {WHISPER_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1.5">
                  <span className="block font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    Task
                  </span>
                  <select
                    value={modelSpec.multilingual ? task : "transcribe"}
                    disabled={!modelSpec.multilingual || whisper.busy}
                    onChange={(e) => setTask(e.target.value as "transcribe" | "translate")}
                    className="min-h-[44px] w-full rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-xs text-foreground disabled:opacity-60"
                  >
                    <option value="transcribe">Transcribe</option>
                    <option value="translate">Translate → English</option>
                  </select>
                </label>
              </div>

              <div className="space-y-1.5">
                <span className="block font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Caption Granularity
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: "standard", label: "Standard Lines", hint: "Up to 10 words" },
                      { id: "reels", label: "Reels / Shorts", hint: "3–5 word punchy" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleGranularityRechunk(opt.id)}
                      className={cn(
                        "flex min-h-[44px] flex-col items-center justify-center rounded-xl border px-3 py-2 font-mono transition-colors cursor-pointer",
                        granularity === opt.id
                          ? "border-primary/70 bg-primary/15 text-foreground"
                          : "border-border/60 bg-background/40 text-muted-foreground hover:border-primary/40",
                      )}
                    >
                      <span className="text-[11px] font-bold">{opt.label}</span>
                      <span className="text-[9px] text-muted-foreground">{opt.hint}</span>
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={!mediaFile || whisper.busy}
                onClick={() => void handleStartTranscription()}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-primary via-plasma to-neon px-5 font-display text-xs font-bold uppercase tracking-[0.16em] text-primary-foreground shadow-elevation2 transition-opacity hover:opacity-95 cursor-pointer disabled:cursor-not-allowed disabled:opacity-45"
              >
                {whisper.busy ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    <span>Transcribing Locally…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="size-4" aria-hidden="true" />
                    <span>Start Offline Transcription</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- MODE 2: EDIT & EXPORT ---------------- */}
      {activeMode === "edit" && (
        <div className="space-y-4">
          {mediaUrl && (
            <div className="relative overflow-hidden rounded-xl border border-border/60 bg-black">
              {hasVideo ? (
                <video
                  ref={(el) => {
                    playerRef.current = el;
                  }}
                  src={mediaUrl}
                  controls
                  playsInline
                  onTimeUpdate={(e) => setCurrentTimeSec(e.currentTarget.currentTime)}
                  className="mx-auto max-h-[360px] w-full object-contain"
                />
              ) : (
                <div className="flex flex-col items-center gap-3 p-5">
                  <audio
                    ref={(el) => {
                      playerRef.current = el;
                    }}
                    src={mediaUrl}
                    controls
                    onTimeUpdate={(e) => setCurrentTimeSec(e.currentTarget.currentTime)}
                    className="w-full max-w-2xl"
                  />
                </div>
              )}
              {activeCue && hasVideo && (
                <div
                  aria-hidden="true"
                  className={cn(
                    "pointer-events-none absolute inset-x-4 flex justify-center text-center",
                    previewOverlayStyle,
                  )}
                >
                  <span style={previewTextBoxStyle}>{activeCue.text}</span>
                </div>
              )}
              {activeCue && !hasVideo && (
                <div className="border-t border-border/40 bg-background/80 px-4 py-2 text-center font-mono text-xs text-foreground">
                  {activeCue.text}
                </div>
              )}
            </div>
          )}

          {/* Export & Timing Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-card/60 p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              {(["srt", "vtt", "ass", "txt"] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  disabled={whisper.cues.length === 0}
                  onClick={() => void handleExport(fmt)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-primary/40 bg-primary/15 px-3 font-mono text-[11px] font-bold uppercase text-primary hover:bg-primary/25 cursor-pointer disabled:opacity-40"
                >
                  <Download className="size-3.5" aria-hidden="true" />
                  <span>.{fmt}</span>
                </button>
              ))}
              <button
                type="button"
                disabled={whisper.cues.length === 0}
                onClick={() => void handleCopyTranscript()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-border/70 bg-secondary/60 px-3 font-mono text-[11px] font-semibold text-foreground hover:bg-secondary cursor-pointer disabled:opacity-40"
              >
                {copiedTranscript ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
                <span>Copy Text</span>
              </button>
              <button
                type="button"
                disabled={whisper.cues.length === 0}
                onClick={() => void handleSaveTranscriptToVault()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-border/70 bg-secondary/60 px-3 font-mono text-[11px] font-semibold text-foreground hover:bg-secondary cursor-pointer disabled:opacity-40"
              >
                {vaultSaved ? <Check className="size-3.5 text-emerald-400" /> : <Database className="size-3.5" />}
                <span>Vault</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleAddCue}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-border/70 bg-card/80 px-3 font-mono text-[11px] font-semibold text-foreground hover:border-primary/50 cursor-pointer"
            >
              <Plus className="size-3.5" aria-hidden="true" />
              <span>Add Cue</span>
            </button>
          </div>

          {/* Search/Replace & Global Shift */}
          {whisper.cues.length > 0 && (
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-border/60 bg-card/50 p-3.5 lg:grid-cols-12">
              <div className="flex flex-wrap items-center gap-2 lg:col-span-7">
                <div className="relative flex-1 min-w-[140px]">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="text"
                    value={findQuery}
                    onChange={(e) => setFindQuery(e.target.value)}
                    placeholder="Find word…"
                    aria-label="Find text in captions"
                    className="min-h-[40px] w-full rounded-xl border border-border/70 bg-background/70 pl-9 pr-3 font-mono text-xs text-foreground"
                  />
                </div>
                <input
                  type="text"
                  value={replaceText}
                  onChange={(e) => setReplaceText(e.target.value)}
                  placeholder="Replace with…"
                  aria-label="Replace caption text"
                  className="min-h-[40px] flex-1 min-w-[140px] rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-xs text-foreground"
                />
                <button
                  type="button"
                  onClick={handleFindReplaceAll}
                  className="min-h-[40px] rounded-xl border border-border/70 bg-secondary/70 px-3.5 font-mono text-[11px] font-semibold text-foreground hover:bg-secondary cursor-pointer"
                >
                  Replace All
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 lg:col-span-5">
                <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Shift All
                </span>
                <button
                  type="button"
                  onClick={() => handleGlobalShift(-250)}
                  className="min-h-[36px] rounded-lg border border-border/70 bg-secondary/60 px-2.5 font-mono text-[10px] font-bold hover:bg-secondary cursor-pointer"
                >
                  -250ms
                </button>
                <button
                  type="button"
                  onClick={() => handleGlobalShift(250)}
                  className="min-h-[36px] rounded-lg border border-border/70 bg-secondary/60 px-2.5 font-mono text-[10px] font-bold hover:bg-secondary cursor-pointer"
                >
                  +250ms
                </button>
                <input
                  type="number"
                  value={shiftDeltaInput}
                  onChange={(e) => setShiftDeltaInput(e.target.value)}
                  aria-label="Custom shift milliseconds"
                  className="min-h-[36px] w-20 rounded-lg border border-border/70 bg-background/70 px-2 font-mono text-[11px] text-foreground"
                />
                <button
                  type="button"
                  onClick={() => handleGlobalShift(Number(shiftDeltaInput))}
                  className="min-h-[36px] rounded-lg border border-primary/40 bg-primary/15 px-2.5 font-mono text-[10px] font-bold text-primary hover:bg-primary/25 cursor-pointer"
                >
                  Apply ms
                </button>
              </div>
            </div>
          )}

          {/* Cue List */}
          {whisper.cues.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border/70 bg-card/40 p-10 text-center">
              <Subtitles className="size-8 text-muted-foreground" aria-hidden="true" />
              <p className="font-display text-sm font-bold text-foreground">No Caption Cues Yet</p>
              <p className="max-w-md font-mono text-xs text-muted-foreground">
                Run offline Whisper transcription on a video/audio file, import an existing
                .SRT/.VTT/.ASS file, or click Add Cue to author captions manually.
              </p>
              <button
                type="button"
                onClick={() => setActiveMode("transcribe")}
                className="min-h-[44px] rounded-xl border border-primary/40 bg-primary/15 px-4 font-mono text-xs font-bold text-primary hover:bg-primary/25 cursor-pointer"
              >
                Go to Transcribe
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {whisper.cues.map((cue, idx) => {
                const isPlaying =
                  currentTimeSec * 1000 >= cue.startMs && currentTimeSec * 1000 <= cue.endMs;
                return (
                  <div
                    key={`${idx}-${cue.startMs}`}
                    className={cn(
                      "rounded-xl border p-3.5 transition-colors space-y-2.5",
                      isPlaying
                        ? "border-primary/70 bg-primary/10"
                        : "border-border/60 bg-card/55",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                        <button
                          type="button"
                          onClick={() => handleSeek(cue.startMs)}
                          aria-label={`Jump to cue ${idx + 1} start`}
                          className="rounded-lg border border-primary/40 bg-primary/15 px-2.5 py-1 font-bold text-primary hover:bg-primary/25 cursor-pointer"
                        >
                          #{idx + 1} · {formatSubtitleTimestamp(cue.startMs, ",")} →{" "}
                          {formatSubtitleTimestamp(cue.endMs, ",")}
                        </button>
                        <button
                          type="button"
                          aria-label={`Nudge cue ${idx + 1} start earlier`}
                          onClick={() =>
                            whisper.setCues((prev) =>
                              updateCueTiming(prev, idx, { startMs: cue.startMs - 100 }),
                            )
                          }
                          className="inline-flex min-h-[28px] items-center gap-0.5 rounded border border-border/70 bg-secondary/60 px-1.5 hover:bg-secondary cursor-pointer"
                        >
                          <Minus className="size-3" />S
                        </button>
                        <button
                          type="button"
                          aria-label={`Nudge cue ${idx + 1} start later`}
                          onClick={() =>
                            whisper.setCues((prev) =>
                              updateCueTiming(prev, idx, { startMs: cue.startMs + 100 }),
                            )
                          }
                          className="inline-flex min-h-[28px] items-center gap-0.5 rounded border border-border/70 bg-secondary/60 px-1.5 hover:bg-secondary cursor-pointer"
                        >
                          <Plus className="size-3" />S
                        </button>
                        <button
                          type="button"
                          aria-label={`Nudge cue ${idx + 1} end later`}
                          onClick={() =>
                            whisper.setCues((prev) =>
                              updateCueTiming(prev, idx, { endMs: cue.endMs + 100 }),
                            )
                          }
                          className="inline-flex min-h-[28px] items-center gap-0.5 rounded border border-border/70 bg-secondary/60 px-1.5 hover:bg-secondary cursor-pointer"
                        >
                          <Plus className="size-3" />E
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`Split cue ${idx + 1}`}
                          onClick={() => whisper.setCues((prev) => splitCueAtMidpoint(prev, idx))}
                          className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-border/70 bg-secondary/60 px-2 font-mono text-[10px] hover:bg-secondary cursor-pointer"
                        >
                          <Split className="size-3" />
                          <span>Split</span>
                        </button>
                        <button
                          type="button"
                          disabled={idx >= whisper.cues.length - 1}
                          aria-label={`Merge cue ${idx + 1} with next`}
                          onClick={() => whisper.setCues((prev) => mergeAdjacentCues(prev, idx))}
                          className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-border/70 bg-secondary/60 px-2 font-mono text-[10px] hover:bg-secondary cursor-pointer disabled:opacity-40"
                        >
                          <Merge className="size-3" />
                          <span>Merge</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete cue ${idx + 1}`}
                          onClick={() => whisper.setCues((prev) => deleteCue(prev, idx))}
                          className="inline-flex min-h-[30px] items-center rounded-lg border border-red-500/30 bg-red-500/10 px-2 text-red-300 hover:bg-red-500/20 cursor-pointer"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </div>
                    </div>

                    <textarea
                      value={cue.text}
                      rows={2}
                      aria-label={`Caption cue ${idx + 1} text`}
                      onChange={(e) =>
                        whisper.setCues((prev) => updateCueText(prev, idx, e.target.value))
                      }
                      className="w-full resize-y rounded-lg border border-border/70 bg-background/70 px-3 py-2 font-mono text-xs text-foreground focus:border-primary/60 focus:outline-none"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ---------------- MODE 3: BURN-IN MP4 ---------------- */}
      {activeMode === "burn" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-4">
            {!mediaFile ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border/70 bg-card/40 p-10 text-center">
                <Film className="size-8 text-muted-foreground" aria-hidden="true" />
                <p className="font-display text-sm font-bold text-foreground">No Video Selected</p>
                <p className="font-mono text-xs text-muted-foreground">
                  Upload a video in Transcribe mode first, then come back to burn styled captions.
                </p>
              </div>
            ) : !hasVideo ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-8 text-center">
                <p className="font-display text-sm font-bold text-amber-200">
                  Audio-Only File Loaded
                </p>
                <p className="max-w-md font-mono text-xs text-amber-100/80">
                  Caption burn-in writes directly into video frames (MP4/MOV/MKV/WebM). For audio
                  tracks, export .SRT, .VTT, .ASS, or .TXT from Edit &amp; Export.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveMode("edit")}
                  className="min-h-[44px] rounded-xl border border-amber-400/40 bg-amber-500/20 px-4 font-mono text-xs font-bold text-amber-100 hover:bg-amber-500/30 cursor-pointer"
                >
                  Back to Edit &amp; Export
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="relative overflow-hidden rounded-xl border border-border/60 bg-black">
                  <video
                    src={mediaUrl ?? undefined}
                    controls
                    playsInline
                    onTimeUpdate={(e) => setCurrentTimeSec(e.currentTarget.currentTime)}
                    className="mx-auto max-h-[420px] w-full object-contain"
                  />
                  <div
                    aria-hidden="true"
                    className={cn(
                      "pointer-events-none absolute inset-x-4 flex justify-center text-center",
                      previewOverlayStyle,
                    )}
                  >
                    <span style={previewTextBoxStyle}>
                      {activeCue?.text ??
                        whisper.cues[0]?.text ??
                        "Preview styled caption look"}
                    </span>
                  </div>
                </div>

                {(mediaJob.busy || mediaJob.phase === "error") && (
                  <ProcessingStatus
                    phase={mediaJob.phase}
                    progress={mediaJob.progress}
                    passIndex={mediaJob.passIndex}
                    passCount={mediaJob.passCount}
                    passLabel={mediaJob.passLabel}
                    elapsedMs={mediaJob.elapsedMs}
                    error={mediaJob.error}
                    passNames={["Burning styled captions (libass)"]}
                  />
                )}

                {mediaJob.outputs[0] && (
                  <OutputCard
                    output={mediaJob.outputs[0]}
                    badge="libass Burn-In"
                    badgeTone="neon"
                    onClear={mediaJob.reset}
                  />
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-xl border border-border/60 bg-card/60 p-4 space-y-4">
              <h2 className="font-display text-sm font-bold text-foreground flex items-center gap-2">
                <Type className="size-4 text-primary" aria-hidden="true" />
                <span>Caption Style Presets</span>
              </h2>

              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(CAPTION_STYLE_PRESETS) as CaptionStylePresetId[]).map((presetId) => {
                  const preset = CAPTION_STYLE_PRESETS[presetId];
                  const active = style.presetId === presetId;
                  return (
                    <button
                      key={presetId}
                      type="button"
                      onClick={() => handleSelectStylePreset(presetId)}
                      className={cn(
                        "flex min-h-[60px] flex-col items-start justify-center rounded-xl border p-3 text-left transition-colors cursor-pointer",
                        active
                          ? "border-primary/70 bg-primary/15 text-foreground"
                          : "border-border/60 bg-background/40 text-muted-foreground hover:border-primary/40",
                      )}
                    >
                      <span className="font-mono text-[11px] font-bold text-foreground">
                        {preset.label}
                      </span>
                      <span className="mt-0.5 font-mono text-[9px] text-muted-foreground line-clamp-2">
                        {preset.description}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-3 border-t border-border/50 pt-3">
                <label className="block space-y-1">
                  <div className="flex justify-between font-mono text-[10px] text-muted-foreground">
                    <span>Font Size (1080p ref)</span>
                    <span className="text-foreground">{style.fontSize}px</span>
                  </div>
                  <input
                    type="range"
                    min={28}
                    max={96}
                    value={style.fontSize}
                    onChange={(e) => setStyle((s) => ({ ...s, fontSize: Number(e.target.value) }))}
                    className="w-full accent-primary"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between font-mono text-[10px] text-muted-foreground">
                    <span>Outline / Padding</span>
                    <span className="text-foreground">{style.outlineWidth}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={14}
                    value={style.outlineWidth}
                    onChange={(e) =>
                      setStyle((s) => ({ ...s, outlineWidth: Number(e.target.value) }))
                    }
                    className="w-full accent-primary"
                  />
                </label>

                <div className="space-y-1.5">
                  <span className="block font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    Position
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {(["top", "center", "bottom"] as CaptionAlignment[]).map((pos) => (
                      <button
                        key={pos}
                        type="button"
                        onClick={() => setStyle((s) => ({ ...s, alignment: pos }))}
                        className={cn(
                          "min-h-[40px] rounded-xl border font-mono text-[11px] font-bold uppercase cursor-pointer",
                          style.alignment === pos
                            ? "border-primary/70 bg-primary/15 text-primary"
                            : "border-border/60 bg-background/40 text-muted-foreground hover:border-primary/40",
                        )}
                      >
                        {pos}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <label className="flex min-h-[40px] items-center gap-2 rounded-xl border border-border/60 bg-background/40 px-3 font-mono text-[11px] text-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={style.karaoke}
                      onChange={(e) => setStyle((s) => ({ ...s, karaoke: e.target.checked }))}
                      className="accent-primary"
                    />
                    <span>Karaoke \k</span>
                  </label>
                  <label className="flex min-h-[40px] items-center gap-2 rounded-xl border border-border/60 bg-background/40 px-3 font-mono text-[11px] text-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={style.uppercase}
                      onChange={(e) => setStyle((s) => ({ ...s, uppercase: e.target.checked }))}
                      className="accent-primary"
                    />
                    <span>Uppercase</span>
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <label className="space-y-1 font-mono text-[10px] text-muted-foreground">
                    <span>Text</span>
                    <input
                      type="color"
                      value={style.primaryColor}
                      onChange={(e) => setStyle((s) => ({ ...s, primaryColor: e.target.value }))}
                      className="h-9 w-full rounded-lg border border-border/60 bg-transparent cursor-pointer"
                    />
                  </label>
                  <label className="space-y-1 font-mono text-[10px] text-muted-foreground">
                    <span>Highlight</span>
                    <input
                      type="color"
                      value={style.highlightColor}
                      onChange={(e) => setStyle((s) => ({ ...s, highlightColor: e.target.value }))}
                      className="h-9 w-full rounded-lg border border-border/60 bg-transparent cursor-pointer"
                    />
                  </label>
                  <label className="space-y-1 font-mono text-[10px] text-muted-foreground">
                    <span>Outline</span>
                    <input
                      type="color"
                      value={style.outlineColor}
                      onChange={(e) => setStyle((s) => ({ ...s, outlineColor: e.target.value }))}
                      className="h-9 w-full rounded-lg border border-border/60 bg-transparent cursor-pointer"
                    />
                  </label>
                </div>
              </div>

              <p className="font-mono text-[10px] text-muted-foreground">
                Resolution target: {resolution.width}×{resolution.height} · Font pack (DejaVu Sans Bold)
                downloads once and caches in IndexedDB.
                {engineState !== "ready" ? " FFmpeg WASM boots automatically on burn." : ""}
              </p>

              <button
                type="button"
                disabled={!hasVideo || whisper.cues.length === 0 || fontLoading || mediaJob.busy}
                onClick={() => void handleBurnCaptions()}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-primary via-plasma to-neon px-5 font-display text-xs font-bold uppercase tracking-[0.16em] text-primary-foreground shadow-elevation2 transition-opacity hover:opacity-95 cursor-pointer disabled:cursor-not-allowed disabled:opacity-45"
              >
                {fontLoading ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    <span>Caching Font ({fontPercent}%)…</span>
                  </>
                ) : mediaJob.busy ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    <span>Burning MP4…</span>
                  </>
                ) : (
                  <>
                    <Film className="size-4" aria-hidden="true" />
                    <span>Burn Captions into MP4</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </StudioFrame>
  );
}
