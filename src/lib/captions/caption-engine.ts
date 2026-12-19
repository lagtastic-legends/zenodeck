/**
 * Offline AI Auto-Caption & Whisper Studio — Pure Caption & ASS Engine
 * =====================================================================
 * Zero React/DOM dependencies so every routine is directly unit-testable in Node.
 * Reuses SubtitleCue & SRT/VTT/TXT converters from media-utilities-engine.ts.
 */

import {
  convertAndShiftSubtitles,
  formatSubtitleTimestamp,
  type SubtitleCue,
} from "@/lib/media/media-utilities-engine";

export type WhisperModelKey = "tiny-en" | "tiny" | "base";

export interface WhisperModelSpec {
  id: WhisperModelKey;
  repoId: string;
  label: string;
  shortLabel: string;
  sizeLabel: string;
  approxBytes: number;
  multilingual: boolean;
  description: string;
}

export const WHISPER_MODELS: Record<WhisperModelKey, WhisperModelSpec> = {
  "tiny-en": {
    id: "tiny-en",
    repoId: "onnx-community/whisper-tiny.en",
    label: "Whisper Tiny EN",
    shortLabel: "Tiny EN",
    sizeLabel: "~40 MB",
    approxBytes: 40 * 1024 * 1024,
    multilingual: false,
    description: "Fastest on-device model. Best for English speech.",
  },
  tiny: {
    id: "tiny",
    repoId: "onnx-community/whisper-tiny",
    label: "Whisper Tiny Multilingual",
    shortLabel: "Tiny Multi",
    sizeLabel: "~40 MB",
    approxBytes: 40 * 1024 * 1024,
    multilingual: true,
    description: "Fast multilingual model covering 99 languages.",
  },
  base: {
    id: "base",
    repoId: "onnx-community/whisper-base",
    label: "Whisper Base Multilingual",
    shortLabel: "Base Multi",
    sizeLabel: "~77 MB",
    approxBytes: 77 * 1024 * 1024,
    multilingual: true,
    description: "Higher accuracy & punctuation across 99 languages.",
  },
};

export const WHISPER_MODEL_LIST: WhisperModelSpec[] = [
  WHISPER_MODELS["tiny-en"],
  WHISPER_MODELS.tiny,
  WHISPER_MODELS.base,
];

export const WHISPER_LANGUAGES = [
  { code: "auto", label: "Auto-detect" },
  { code: "english", label: "English" },
  { code: "spanish", label: "Spanish" },
  { code: "french", label: "French" },
  { code: "german", label: "German" },
  { code: "hindi", label: "Hindi" },
  { code: "nepali", label: "Nepali" },
  { code: "portuguese", label: "Portuguese" },
  { code: "japanese", label: "Japanese" },
  { code: "korean", label: "Korean" },
  { code: "chinese", label: "Chinese" },
  { code: "arabic", label: "Arabic" },
  { code: "russian", label: "Russian" },
  { code: "italian", label: "Italian" },
  { code: "indonesian", label: "Indonesian" },
] as const;

export const CAPTION_FONT_PACK_KEY = "font-dejavu-sans-bold-v1";
export const CAPTION_FONT_NAME = "DejaVu Sans";
export const CAPTION_FONT_VIRTUAL_FILE = "caption.ttf";
export const CAPTION_FONT_MIRRORS: string[] = [
  "https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/DejaVuSans-Bold.ttf",
  "https://unpkg.com/dejavu-fonts-ttf@2.37.3/ttf/DejaVuSans-Bold.ttf",
  "https://cdn.jsdelivr.net/gh/googlefonts/noto-fonts@main/hinted/ttf/NotoSans/NotoSans-Bold.ttf",
];

export type CaptionStylePresetId =
  | "classic"
  | "tiktok-bold"
  | "cyber-neon"
  | "minimal-pill";

export type CaptionAlignment = "bottom" | "center" | "top";

export type CaptionGranularity = "standard" | "reels";

export type CaptionExportFormat = "srt" | "vtt" | "ass" | "txt";

export interface CaptionStyleConfig {
  presetId: CaptionStylePresetId;
  fontSize: number; // Base px at 1080p height (scaled proportionally to PlayResY)
  primaryColor: string; // #RRGGBB
  highlightColor: string; // #RRGGBB (used for karaoke \k highlight)
  outlineColor: string; // #RRGGBB
  backColor: string; // #RRGGBB
  backOpacity: number; // 0 (transparent) .. 1 (opaque)
  bold: boolean;
  uppercase: boolean;
  borderStyle: 1 | 3; // 1 = outline + shadow, 3 = opaque box
  outlineWidth: number;
  shadowDepth: number;
  marginV: number; // Base px at 1080p height
  alignment: CaptionAlignment;
  maxWordsPerLine: number;
  karaoke: boolean;
}

export const CAPTION_STYLE_PRESETS: Record<
  CaptionStylePresetId,
  { label: string; description: string; config: CaptionStyleConfig }
> = {
  classic: {
    label: "Classic Subtitle",
    description: "Clean broadcast white text with subtle dark stroke.",
    config: {
      presetId: "classic",
      fontSize: 54,
      primaryColor: "#FFFFFF",
      highlightColor: "#FDE047",
      outlineColor: "#000000",
      backColor: "#000000",
      backOpacity: 0.45,
      bold: true,
      uppercase: false,
      borderStyle: 1,
      outlineWidth: 3,
      shadowDepth: 2,
      marginV: 72,
      alignment: "bottom",
      maxWordsPerLine: 10,
      karaoke: false,
    },
  },
  "tiktok-bold": {
    label: "TikTok Bold",
    description: "High-impact uppercase Reels style with yellow word sweep.",
    config: {
      presetId: "tiktok-bold",
      fontSize: 72,
      primaryColor: "#FFFFFF",
      highlightColor: "#FACC15",
      outlineColor: "#000000",
      backColor: "#000000",
      backOpacity: 0,
      bold: true,
      uppercase: true,
      borderStyle: 1,
      outlineWidth: 6,
      shadowDepth: 3,
      marginV: 140,
      alignment: "center",
      maxWordsPerLine: 4,
      karaoke: true,
    },
  },
  "cyber-neon": {
    label: "Cyber Neon",
    description: "Electric cyan glow captions with magenta karaoke sweep.",
    config: {
      presetId: "cyber-neon",
      fontSize: 64,
      primaryColor: "#E0F2FE",
      highlightColor: "#22D3EE",
      outlineColor: "#1E1B4B",
      backColor: "#0F172A",
      backOpacity: 0.35,
      bold: true,
      uppercase: true,
      borderStyle: 1,
      outlineWidth: 5,
      shadowDepth: 4,
      marginV: 96,
      alignment: "bottom",
      maxWordsPerLine: 5,
      karaoke: true,
    },
  },
  "minimal-pill": {
    label: "Minimal Pill",
    description: "Crisp boxed dark backdrop with clean sans-serif legibility.",
    config: {
      presetId: "minimal-pill",
      fontSize: 50,
      primaryColor: "#F8FAFC",
      highlightColor: "#A78BFA",
      outlineColor: "#0B0F1A",
      backColor: "#0B0F1A",
      backOpacity: 0.82,
      bold: false,
      uppercase: false,
      borderStyle: 3,
      outlineWidth: 10,
      shadowDepth: 0,
      marginV: 68,
      alignment: "bottom",
      maxWordsPerLine: 9,
      karaoke: false,
    },
  },
};

export interface WhisperRawChunk {
  text: string;
  timestamp: [number | null, number | null];
}

export interface ChunkConversionOptions {
  maxWordsPerLine?: number;
  fallbackDurationSec?: number;
  minCueDurationMs?: number;
}

/**
 * Downmixes multi-channel PCM Float32 arrays and resamples to 16 kHz mono
 * via linear interpolation. Samples are clamped to [-1, 1].
 */
export function resampleToMono16k(
  channels: Float32Array[],
  inputSampleRate: number,
  targetSampleRate = 16000,
): Float32Array {
  const numChannels = channels.length;
  const inputLen = channels[0]?.length ?? 0;
  if (numChannels === 0 || inputLen === 0 || !Number.isFinite(inputSampleRate) || inputSampleRate <= 0) {
    return new Float32Array(0);
  }

  const mono = new Float32Array(inputLen);
  for (let i = 0; i < inputLen; i++) {
    let sum = 0;
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = channels[ch][i] ?? 0;
      sum += Number.isFinite(sample) ? sample : 0;
    }
    const avg = sum / numChannels;
    mono[i] = avg < -1 ? -1 : avg > 1 ? 1 : avg;
  }

  if (Math.abs(inputSampleRate - targetSampleRate) < 1) {
    return mono;
  }

  const ratio = inputSampleRate / targetSampleRate;
  const outLen = Math.max(1, Math.round(inputLen / ratio));
  const out = new Float32Array(outLen);

  for (let i = 0; i < outLen; i++) {
    const srcIdx = i * ratio;
    const lo = Math.floor(srcIdx);
    const hi = Math.min(inputLen - 1, lo + 1);
    const frac = srcIdx - lo;
    const sample = mono[lo] + (mono[hi] - mono[lo]) * frac;
    out[i] = sample < -1 ? -1 : sample > 1 ? 1 : sample;
  }
  return out;
}

/**
 * Converts Int16 PCM bytes (FFmpeg -f s16le output) into normalized Float32 [-1, 1].
 */
export function pcm16ToFloat32(bytes: Uint8Array): Float32Array {
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    const v = view.getInt16(i * 2, true);
    out[i] = v < 0 ? v / 0x8000 : v / 0x7fff;
  }
  return out;
}

/**
 * Converts Whisper output chunks into clean, monotonic, non-overlapping SubtitleCue[].
 * Handles null trailing timestamps, empty hallucinations, and Reels short-line splitting.
 */
export function chunksToSubtitleCues(
  chunks: WhisperRawChunk[],
  options: ChunkConversionOptions = {},
): SubtitleCue[] {
  const maxWords = Math.max(1, Math.floor(options.maxWordsPerLine ?? 12));
  const minDurMs = Math.max(100, Math.floor(options.minCueDurationMs ?? 250));
  const fallbackEndMs =
    options.fallbackDurationSec && Number.isFinite(options.fallbackDurationSec) && options.fallbackDurationSec > 0
      ? Math.round(options.fallbackDurationSec * 1000)
      : 0;

  const normalized: SubtitleCue[] = [];
  let cursorMs = 0;

  for (let i = 0; i < chunks.length; i++) {
    const raw = chunks[i];
    const cleanText = (raw?.text ?? "").replace(/\s+/g, " ").trim();
    if (!cleanText) continue;

    const rawStart = raw.timestamp?.[0];
    const rawEnd = raw.timestamp?.[1];

    let startMs =
      typeof rawStart === "number" && Number.isFinite(rawStart)
        ? Math.max(0, Math.round(rawStart * 1000))
        : cursorMs;

    if (startMs < cursorMs) {
      startMs = cursorMs;
    }

    let endMs: number;
    if (typeof rawEnd === "number" && Number.isFinite(rawEnd) && rawEnd * 1000 > startMs) {
      endMs = Math.round(rawEnd * 1000);
    } else if (i + 1 < chunks.length && typeof chunks[i + 1].timestamp?.[0] === "number") {
      const nextStart = Math.round((chunks[i + 1].timestamp[0] as number) * 1000);
      endMs = nextStart > startMs ? nextStart : startMs + minDurMs;
    } else if (fallbackEndMs > startMs) {
      endMs = fallbackEndMs;
    } else {
      endMs = startMs + Math.max(minDurMs, cleanText.split(" ").length * 320);
    }

    if (endMs - startMs < minDurMs) {
      endMs = startMs + minDurMs;
    }

    const words = cleanText.split(" ");
    if (words.length <= maxWords) {
      normalized.push({ startMs, endMs, text: cleanText });
    } else {
      const groups: string[][] = [];
      for (let w = 0; w < words.length; w += maxWords) {
        groups.push(words.slice(w, w + maxWords));
      }
      const totalChars = Math.max(1, words.join("").length);
      let segStart = startMs;
      const totalDur = endMs - startMs;

      for (let g = 0; g < groups.length; g++) {
        const group = groups[g];
        const isLast = g === groups.length - 1;
        const share = group.join("").length / totalChars;
        const segEnd = isLast
          ? endMs
          : Math.min(endMs, Math.max(segStart + 100, Math.round(segStart + totalDur * share)));
        normalized.push({
          startMs: segStart,
          endMs: Math.max(segStart + 100, segEnd),
          text: group.join(" "),
        });
        segStart = Math.max(segStart + 100, segEnd);
      }
    }

    cursorMs = normalized[normalized.length - 1].endMs;
  }

  return normalized;
}

export function shiftCues(cues: SubtitleCue[], deltaMs: number): SubtitleCue[] {
  const delta = Math.round(deltaMs);
  return cues.map((c) => {
    const dur = Math.max(100, c.endMs - c.startMs);
    const startMs = Math.max(0, c.startMs + delta);
    return {
      startMs,
      endMs: Math.max(startMs + Math.min(dur, 100), c.endMs + delta),
      text: c.text,
    };
  });
}

export function updateCueText(cues: SubtitleCue[], index: number, text: string): SubtitleCue[] {
  if (index < 0 || index >= cues.length) return cues;
  return cues.map((c, i) => (i === index ? { ...c, text } : c));
}

export function updateCueTiming(
  cues: SubtitleCue[],
  index: number,
  patch: { startMs?: number; endMs?: number },
): SubtitleCue[] {
  if (index < 0 || index >= cues.length) return cues;
  return cues.map((c, i) => {
    if (i !== index) return c;
    const startMs = Math.max(0, Math.round(patch.startMs ?? c.startMs));
    const endMs = Math.max(startMs + 100, Math.round(patch.endMs ?? c.endMs));
    return { ...c, startMs, endMs };
  });
}

export function splitCueAtMidpoint(cues: SubtitleCue[], index: number): SubtitleCue[] {
  const target = cues[index];
  if (!target) return cues;

  const words = target.text.trim().split(/\s+/).filter(Boolean);
  const midMs = Math.round((target.startMs + target.endMs) / 2);
  if (target.endMs - target.startMs < 200 || words.length < 2) {
    return cues;
  }

  const splitIdx = Math.ceil(words.length / 2);
  const first: SubtitleCue = {
    startMs: target.startMs,
    endMs: midMs,
    text: words.slice(0, splitIdx).join(" "),
  };
  const second: SubtitleCue = {
    startMs: midMs,
    endMs: target.endMs,
    text: words.slice(splitIdx).join(" "),
  };
  return [...cues.slice(0, index), first, second, ...cues.slice(index + 1)];
}

export function mergeAdjacentCues(cues: SubtitleCue[], index: number): SubtitleCue[] {
  if (index < 0 || index >= cues.length - 1) return cues;
  const a = cues[index];
  const b = cues[index + 1];
  const merged: SubtitleCue = {
    startMs: Math.min(a.startMs, b.startMs),
    endMs: Math.max(a.endMs, b.endMs),
    text: [a.text.trim(), b.text.trim()].filter(Boolean).join(" "),
  };
  return [...cues.slice(0, index), merged, ...cues.slice(index + 2)];
}

export function deleteCue(cues: SubtitleCue[], index: number): SubtitleCue[] {
  if (index < 0 || index >= cues.length) return cues;
  return [...cues.slice(0, index), ...cues.slice(index + 1)];
}

export function cuesToSrt(cues: SubtitleCue[]): string {
  if (cues.length === 0) return "";
  return (
    cues
      .map(
        (c, idx) =>
          `${idx + 1}\n${formatSubtitleTimestamp(c.startMs, ",")} --> ${formatSubtitleTimestamp(c.endMs, ",")}\n${c.text}`,
      )
      .join("\n\n") + "\n"
  );
}

/**
 * Exports cues to SRT, VTT, TXT, or styled ASS by reusing convertAndShiftSubtitles
 * for standard formats and buildStyledAss for ASS.
 */
export function formatCuesToFormat(
  cues: SubtitleCue[],
  format: CaptionExportFormat,
  style?: CaptionStyleConfig,
  resolution?: { width: number; height: number },
): string {
  if (format === "ass") {
    return buildStyledAss(cues, style ?? CAPTION_STYLE_PRESETS.classic.config, resolution);
  }
  const srt = cuesToSrt(cues);
  if (format === "srt") return srt;
  return convertAndShiftSubtitles(srt, format, 0);
}

/**
 * Converts #RRGGBB + opacity (0 transparent .. 1 opaque) into ASS &HAABBGGRR.
 * In ASS alpha semantics, 00 = fully opaque and FF = fully transparent.
 */
export function hexToAssColor(hex: string, opacity = 1): string {
  const clean = hex.trim().replace(/^#/, "");
  const normalized =
    clean.length === 3
      ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`
      : clean.padEnd(6, "F").slice(0, 6);
  const valid = /^[0-9a-fA-F]{6}$/.test(normalized) ? normalized.toUpperCase() : "FFFFFF";
  const r = valid.slice(0, 2);
  const g = valid.slice(2, 4);
  const b = valid.slice(4, 6);
  const alphaByte = Math.max(0, Math.min(255, Math.round((1 - Math.max(0, Math.min(1, opacity))) * 255)));
  const aa = alphaByte.toString(16).toUpperCase().padStart(2, "0");
  return `&H${aa}${b}${g}${r}`;
}

export function formatAssTimestamp(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const h = Math.floor(clamped / 3_600_000);
  const m = Math.floor((clamped % 3_600_000) / 60_000);
  const s = Math.floor((clamped % 60_000) / 1000);
  const cs = Math.floor((clamped % 1000) / 10);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

/**
 * Escapes user text for ASS Dialogue events so braces or backslashes cannot
 * inject override tags inside libass, while mapping line breaks to \N.
 */
export function escapeAssText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\\/g, "/")
    .replace(/\{/g, "(")
    .replace(/\}/g, ")")
    .replace(/\n/g, "\\N");
}

function alignmentToAssNum(alignment: CaptionAlignment): number {
  if (alignment === "top") return 8;
  if (alignment === "center") return 5;
  return 2;
}

function buildKaraokeDialogue(text: string, durationMs: number): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const allWords = lines.flatMap((line) => line.trim().split(/\s+/).filter(Boolean));
  if (allWords.length === 0) return "";

  const totalCs = Math.max(allWords.length, Math.round(Math.max(100, durationMs) / 10));
  const totalChars = Math.max(1, allWords.reduce((sum, w) => sum + w.length, 0));
  let assignedCs = 0;
  let globalIdx = 0;

  return lines
    .map((line) => {
      const words = line.trim().split(/\s+/).filter(Boolean);
      return words
        .map((word) => {
          globalIdx += 1;
          const isLast = globalIdx === allWords.length;
          const remainingWords = allWords.length - globalIdx;
          const proportional = Math.max(1, Math.round((word.length / totalChars) * totalCs));
          const cs = isLast
            ? Math.max(1, totalCs - assignedCs)
            : Math.min(proportional, Math.max(1, totalCs - assignedCs - remainingWords));
          assignedCs += cs;
          return `{\\k${cs}}${escapeAssText(word)}`;
        })
        .join(" ");
    })
    .join("\\N");
}

export function buildStyledAss(
  cues: SubtitleCue[],
  style: CaptionStyleConfig,
  resolution?: { width: number; height: number },
): string {
  const playResX = resolution?.width && resolution.width > 0 ? Math.round(resolution.width) : 1920;
  const playResY = resolution?.height && resolution.height > 0 ? Math.round(resolution.height) : 1080;
  const scale = playResY / 1080;

  const fontSize = Math.max(14, Math.round(style.fontSize * scale));
  const marginV = Math.max(10, Math.round(style.marginV * scale));
  const marginLR = Math.max(20, Math.round(playResX * 0.05));
  const outline = Math.max(0, Math.round(style.outlineWidth * scale));
  const shadow = Math.max(0, Math.round(style.shadowDepth * scale));

  // For ASS karaoke (\kf / \k), SecondaryColour is the pre-sweep fill and PrimaryColour is the swept highlight.
  const primaryCol = style.karaoke
    ? hexToAssColor(style.highlightColor, 1)
    : hexToAssColor(style.primaryColor, 1);
  const secondaryCol = style.karaoke
    ? hexToAssColor(style.primaryColor, 1)
    : hexToAssColor(style.highlightColor, 1);
  const outlineCol =
    style.borderStyle === 3
      ? hexToAssColor(style.backColor, style.backOpacity)
      : hexToAssColor(style.outlineColor, 1);
  const backCol = hexToAssColor(style.backColor, style.backOpacity);
  const boldFlag = style.bold ? -1 : 0;
  const assAlign = alignmentToAssNum(style.alignment);

  const header = [
    "[Script Info]",
    "Title: ZenoDeck Auto-Captions",
    "ScriptType: v4.00+",
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    `PlayResX: ${playResX}`,
    `PlayResY: ${playResY}`,
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Default,${CAPTION_FONT_NAME},${fontSize},${primaryCol},${secondaryCol},${outlineCol},${backCol},${boldFlag},0,0,0,100,100,0,0,${style.borderStyle},${outline},${shadow},${assAlign},${marginLR},${marginLR},${marginV},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ].join("\n");

  const events = cues
    .filter((c) => c.text.trim().length > 0)
    .map((c) => {
      const start = formatAssTimestamp(c.startMs);
      const end = formatAssTimestamp(Math.max(c.startMs + 100, c.endMs));
      const renderedText = style.uppercase ? c.text.toUpperCase() : c.text;
      const body = style.karaoke
        ? buildKaraokeDialogue(renderedText, c.endMs - c.startMs)
        : escapeAssText(renderedText);
      return `Dialogue: 0,${start},${end},Default,,0,0,0,,${body}`;
    });

  return `${header}\n${events.join("\n")}\n`;
}

export function needsAacTranscode(filename: string): boolean {
  return !/\.(mp4|m4v|mov)$/i.test(filename);
}

export function escapeFfmpegFilterPath(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

export interface BurnInArgsInput {
  inputPath: string;
  assPath: string;
  outputPath: string;
  fontsDir?: string;
  audioMode?: "copy" | "aac";
}

export function buildBurnInFfmpegArgs({
  inputPath,
  assPath,
  outputPath,
  fontsDir = ".",
  audioMode = "copy",
}: BurnInArgsInput): string[] {
  const safeAss = escapeFfmpegFilterPath(assPath);
  const safeFonts = escapeFfmpegFilterPath(fontsDir);
  const audioArgs =
    audioMode === "aac" ? ["-c:a", "aac", "-b:a", "192k"] : ["-c:a", "copy"];

  return [
    "-i",
    inputPath,
    "-vf",
    `ass=${safeAss}:fontsdir=${safeFonts}`,
    "-c:v",
    "libx264",
    "-preset",
    "fast",
    "-crf",
    "20",
    "-pix_fmt",
    "yuv420p",
    ...audioArgs,
    "-movflags",
    "+faststart",
    outputPath,
  ];
}
