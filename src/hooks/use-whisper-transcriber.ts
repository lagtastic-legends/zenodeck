"use client";

/**
 * useWhisperTranscriber — lazy Web Worker controller for offline Whisper STT.
 * ============================================================================
 * - Spawns whisper.worker.ts only on first load/transcribe (zero idle RAM).
 * - Two-tier 16 kHz mono PCM extraction:
 *     1. WebAudio fast path for files < 150 MB (instant, zero FFmpeg boot).
 *     2. Shared FFmpeg WASM fallback for large files or unsupported containers.
 * - Hard-terminates the worker on cancel so CPU/RAM release immediately.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useFFmpegEngine } from "@/lib/ffmpeg/use-ffmpeg";
import {
  chunksToSubtitleCues,
  pcm16ToFloat32,
  resampleToMono16k,
  type WhisperModelKey,
  type WhisperRawChunk,
} from "@/lib/captions/caption-engine";
import type { SubtitleCue } from "@/lib/media/media-utilities-engine";
import type {
  WhisperBackend,
  WhisperWorkerRequest,
  WhisperWorkerResponse,
} from "@/workers/whisper.worker";

export type WhisperPhase =
  | "idle"
  | "decoding-audio"
  | "loading-model"
  | "transcribing"
  | "done"
  | "error";

export interface TranscribeOptions {
  modelKey: WhisperModelKey;
  language?: string;
  task?: "transcribe" | "translate";
  maxWordsPerLine?: number;
  durationHintSec?: number;
}

export interface WhisperDownloadProgress {
  percent: number;
  loadedBytes: number;
  totalBytes: number;
  activeFile: string;
}

const WEBAUDIO_MAX_BYTES = 150 * 1024 * 1024;

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  const win = window as Window & { webkitAudioContext?: typeof AudioContext };
  return window.AudioContext ?? win.webkitAudioContext ?? null;
}

async function decodeViaWebAudio(file: File): Promise<{ pcm: Float32Array; durationSec: number }> {
  const Ctor = getAudioContextCtor();
  if (!Ctor) {
    throw new Error("WebAudio API is unavailable in this browser.");
  }
  const arrayBuffer = await file.arrayBuffer();
  const audioCtx = new Ctor();
  try {
    const decoded = await audioCtx.decodeAudioData(arrayBuffer);
    const channels: Float32Array[] = [];
    for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
      channels.push(decoded.getChannelData(ch));
    }
    return {
      pcm: resampleToMono16k(channels, decoded.sampleRate, 16000),
      durationSec: decoded.duration,
    };
  } finally {
    await audioCtx.close().catch(() => undefined);
  }
}

export function useWhisperTranscriber() {
  const { engine, boot } = useFFmpegEngine();
  const workerRef = useRef<Worker | null>(null);
  const fileProgressRef = useRef<Map<string, { loaded: number; total: number }>>(new Map());
  const resolveMetaRef = useRef<{ maxWordsPerLine: number; durationSec: number }>({
    maxWordsPerLine: 10,
    durationSec: 0,
  });

  const [phase, setPhase] = useState<WhisperPhase>("idle");
  const [backend, setBackend] = useState<WhisperBackend | null>(null);
  const [threads, setThreads] = useState<number>(1);
  const [loadedModel, setLoadedModel] = useState<WhisperModelKey | null>(null);
  const [download, setDownload] = useState<WhisperDownloadProgress | null>(null);
  const [partialText, setPartialText] = useState("");
  const [chunkCount, setChunkCount] = useState(0);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cues, setCues] = useState<SubtitleCue[]>([]);
  const [rawChunks, setRawChunks] = useState<WhisperRawChunk[]>([]);
  const [transcriptText, setTranscriptText] = useState("");

  const busy =
    phase === "decoding-audio" || phase === "loading-model" || phase === "transcribing";

  const terminateWorker = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    setLoadedModel(null);
  }, []);

  useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
    };
  }, []);

  const ensureWorker = useCallback(() => {
    if (workerRef.current) return workerRef.current;

    const worker = new Worker(
      new URL("../workers/whisper.worker.ts", import.meta.url),
      { type: "module" },
    );

    worker.addEventListener("message", (event: MessageEvent<WhisperWorkerResponse>) => {
      const msg = event.data;
      if (!msg) return;

      if (msg.type === "backend-info") {
        setBackend(msg.backend);
        setThreads(msg.threads);
        return;
      }

      if (msg.type === "download-progress") {
        if (msg.total > 0) {
          fileProgressRef.current.set(msg.file, { loaded: msg.loaded, total: msg.total });
        } else if (msg.status === "done") {
          const prev = fileProgressRef.current.get(msg.file);
          if (prev) {
            fileProgressRef.current.set(msg.file, { loaded: prev.total, total: prev.total });
          }
        }
        let loadedBytes = 0;
        let totalBytes = 0;
        fileProgressRef.current.forEach((v) => {
          loadedBytes += v.loaded;
          totalBytes += v.total;
        });
        const percent =
          totalBytes > 0
            ? Math.min(100, Math.round((loadedBytes / totalBytes) * 100))
            : Math.min(100, Math.round(msg.progress));
        setDownload({
          percent,
          loadedBytes,
          totalBytes,
          activeFile: msg.file,
        });
        return;
      }

      if (msg.type === "model-ready") {
        setLoadedModel(msg.modelKey);
        setBackend(msg.backend);
        setThreads(msg.threads);
        setDownload(null);
        setPhase((prev) => (prev === "loading-model" ? "transcribing" : prev));
        setStatusNote(
          msg.backend === "webgpu"
            ? "Whisper model ready on WebGPU"
            : `Whisper model ready on WASM (${msg.threads} thread${msg.threads === 1 ? "" : "s"})`,
        );
        return;
      }

      if (msg.type === "transcript-progress") {
        setPhase("transcribing");
        setPartialText(msg.partialText);
        setChunkCount(msg.chunkCount);
        return;
      }

      if (msg.type === "complete") {
        const nextCues = chunksToSubtitleCues(msg.chunks, {
          maxWordsPerLine: resolveMetaRef.current.maxWordsPerLine,
          fallbackDurationSec: resolveMetaRef.current.durationSec,
        });
        setRawChunks(msg.chunks);
        setTranscriptText(msg.text);
        setCues(nextCues);
        setPartialText("");
        setDownload(null);
        setStatusNote(
          nextCues.length > 0
            ? `Generated ${nextCues.length} caption cues locally.`
            : "No speech detected in this clip.",
        );
        setPhase("done");
        return;
      }

      if (msg.type === "cache-cleared") {
        setLoadedModel(null);
        setDownload(null);
        setStatusNote(
          msg.deletedKeys > 0
            ? "Cleared cached Whisper model files from device storage."
            : "Model cache was already empty.",
        );
        return;
      }

      if (msg.type === "error") {
        setDownload(null);
        setPartialText("");
        if (msg.aborted) {
          setStatusNote("Transcription cancelled.");
          setPhase("idle");
        } else {
          setError(msg.message);
          setPhase("error");
        }
      }
    });

    worker.addEventListener("error", (ev) => {
      setDownload(null);
      setError(ev.message || "Whisper Web Worker encountered an unexpected error.");
      setPhase("error");
    });

    workerRef.current = worker;
    return worker;
  }, []);

  const extractViaFfmpeg = useCallback(
    async (file: File): Promise<{ pcm: Float32Array; durationSec: number }> => {
      const ff = engine ?? (await boot());
      if (!ff) {
        throw new Error("Unable to boot FFmpeg WASM engine for audio extraction.");
      }

      const mountDir = "/whisper_mnt";
      const safeName = file.name.replace(/[\\/]/g, "_") || "input.media";
      const inputPath = `${mountDir}/${safeName}`;
      const rawOut = "whisper_pcm_16k.raw";
      let mounted = false;

      try {
        try {
          await ff.mount(
            "WORKERFS" as never,
            { blobs: [{ name: safeName, data: file }] } as never,
            mountDir as never,
          );
          mounted = true;
        } catch {
          const buf = new Uint8Array(await file.arrayBuffer());
          await ff.writeFile(safeName, buf);
        }

        const effectiveIn = mounted ? inputPath : safeName;
        const ret = await ff.exec([
          "-y",
          "-i",
          effectiveIn,
          "-vn",
          "-ac",
          "1",
          "-ar",
          "16000",
          "-f",
          "s16le",
          rawOut,
        ]);
        if (ret !== 0) {
          throw new Error(
            "FFmpeg could not extract an audio track. Make sure the file contains audio.",
          );
        }

        const data = await ff.readFile(rawOut, "binary");
        if (!(data instanceof Uint8Array) || data.byteLength === 0) {
          throw new Error("Extracted audio track is empty.");
        }
        const pcm = pcm16ToFloat32(data);
        return { pcm, durationSec: pcm.length / 16000 };
      } finally {
        await ff.deleteFile(rawOut).catch(() => undefined);
        if (mounted) {
          await ff.unmount(mountDir as never).catch(() => undefined);
          await ff.deleteDir(mountDir).catch(() => undefined);
        } else {
          await ff.deleteFile(safeName).catch(() => undefined);
        }
      }
    },
    [engine, boot],
  );

  const transcribeFile = useCallback(
    async (file: File, options: TranscribeOptions) => {
      setError(null);
      setPartialText("");
      setChunkCount(0);
      setDownload(null);
      fileProgressRef.current.clear();
      setPhase("decoding-audio");
      setStatusNote("Extracting 16 kHz mono audio locally…");

      try {
        let extracted: { pcm: Float32Array; durationSec: number };
        if (file.size < WEBAUDIO_MAX_BYTES) {
          try {
            extracted = await decodeViaWebAudio(file);
          } catch {
            setStatusNote("WebAudio could not decode container — switching to FFmpeg WASM…");
            extracted = await extractViaFfmpeg(file);
          }
        } else {
          setStatusNote("Large file detected — streaming audio via FFmpeg WASM…");
          extracted = await extractViaFfmpeg(file);
        }

        if (extracted.pcm.length === 0) {
          throw new Error("No audio samples found in this file.");
        }

        resolveMetaRef.current = {
          maxWordsPerLine: options.maxWordsPerLine ?? 10,
          durationSec: options.durationHintSec || extracted.durationSec,
        };

        const worker = ensureWorker();
        const needsModel = loadedModel !== options.modelKey;
        setPhase(needsModel ? "loading-model" : "transcribing");
        setStatusNote(
          needsModel
            ? "Downloading Whisper model once into browser cache…"
            : "Running on-device Whisper speech recognition…",
        );

        const req: WhisperWorkerRequest = {
          type: "transcribe",
          modelKey: options.modelKey,
          audio: extracted.pcm,
          language: options.language,
          task: options.task,
          chunkLengthS: 30,
          strideLengthS: 5,
        };
        // Transfer PCM buffer zero-copy into worker
        worker.postMessage(req, [extracted.pcm.buffer]);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to prepare audio for Whisper.");
        setPhase("error");
      }
    },
    [ensureWorker, extractViaFfmpeg, loadedModel],
  );

  const cancel = useCallback(() => {
    terminateWorker();
    setDownload(null);
    setPartialText("");
    setStatusNote("Cancelled and released worker memory.");
    setPhase("idle");
  }, [terminateWorker]);

  const clearModelCache = useCallback(async () => {
    if (workerRef.current) {
      workerRef.current.postMessage({ type: "clear-cache" } satisfies WhisperWorkerRequest);
      return;
    }
    let deleted = 0;
    if (typeof caches !== "undefined") {
      const names = await caches.keys();
      for (const name of names) {
        if (/transformers|huggingface/i.test(name)) {
          const ok = await caches.delete(name);
          if (ok) deleted += 1;
        }
      }
    }
    setLoadedModel(null);
    setStatusNote(
      deleted > 0
        ? "Cleared cached Whisper model files from device storage."
        : "Model cache was already empty.",
    );
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return {
    phase,
    busy,
    backend,
    threads,
    loadedModel,
    download,
    partialText,
    chunkCount,
    statusNote,
    error,
    cues,
    rawChunks,
    transcriptText,
    setCues,
    transcribeFile,
    cancel,
    clearModelCache,
    clearError,
  };
}
