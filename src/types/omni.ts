import type { LucideIcon } from "lucide-react";

/* ------------------------------------------------------------------ */
/* Engine                                                              */
/* ------------------------------------------------------------------ */

export type EngineState = "idle" | "loading" | "ready" | "error";

export type BootStage = "standby" | "worker" | "fetch" | "compile" | "online";

export type LogSource = "system" | "ffmpeg";

export type LogLevel = "info" | "success" | "warn" | "error" | "ffmpeg";

export interface LogLine {
  id: number;
  ts: number;
  source: LogSource;
  level: LogLevel;
  message: string;
}

export interface DownloadProgress {
  received: number;
  total: number;
  percent: number;
  done: boolean;
}

export interface EngineCapabilities {
  crossOriginIsolated: boolean;
  sharedArrayBuffer: boolean;
  webWorker: boolean;
  mediaRecorder: boolean;
  indexedDB: boolean;
  wasm: boolean;
}

/* ------------------------------------------------------------------ */
/* Tool registry                                                       */
/* ------------------------------------------------------------------ */

export type ToolCategory =
  | "video"
  | "audio"
  | "documents"
  | "imaging"
  | "files"
  | "developer"
  | "data"
  | "security"
  | "design"
  | "text"
  | "utilities"
  | "studio"
  | "system";

export type OpenJellyKitCategory =
  | "pdf"
  | "image"
  | "media"
  | "code"
  | "data"
  | "text"
  | "design"
  | "calc"
  | "security"
  | "business"
  | "social"
  | "files";

export type SuperSectorId =
  | "all"
  | "media-audio"
  | "docs-image-files"
  | "dev-data-security"
  | "design-text-calc"
  | "system";

export interface SuperSectorMeta {
  sectorId: SuperSectorId;
  label: string;
  categories: ToolCategory[];
}

export type ToolStatus = "online" | "locked" | "soon";

export interface ToolMeta {
  id: string;
  name: string;
  description: string;
  category: ToolCategory;
  icon: LucideIcon;
  /** Delivery phase in the build roadmap (1–8+). */
  phase: number;
  status: ToolStatus;
  /** Tailwind-friendly accent key used for the icon tile + glow. */
  accent: "violet" | "cyan" | "fuchsia" | "emerald" | "amber" | "blue" | "red";
  /** false for tools that run without the FFmpeg engine (defaults true). */
  requiresEngine?: boolean;
  /** When true, tool is exclusively available in native Capacitor mobile builds (Android APK). */
  nativeOnly?: boolean;
  /** Optional count of sub-tool modes exposed inside this consolidated workstation. */
  modeCount?: number;
}

export interface SubToolAlias {
  /** OpenJellyKit-compatible slug, e.g. "merge-pdf", "heic-to-jpg", "jwt-decoder" */
  id: string;
  name: string;
  description: string;
  sourceCategory: OpenJellyKitCategory;
  /** Target ZenoDeck consolidated workstation ID inside TOOL_REGISTRY */
  targetToolId: string;
  /** Sub-mode key pre-selected when launching the studio */
  initialMode: string;
  keywords: string[];
  /** True if sub-mode downloads an optional cached WASM/OCR pack on first demand */
  requiresOnDemandPack?: boolean;
  /** Rollout wave: 0 = existing ZenoDeck tool, 1-4 = consolidated studio wave */
  wave: 0 | 1 | 2 | 3 | 4;
}

export interface RuntimeProgress {
  /** 0..1 reported by ffmpeg during exec */
  progress: number;
  /** processed media time in microseconds */
  time: number;
}
