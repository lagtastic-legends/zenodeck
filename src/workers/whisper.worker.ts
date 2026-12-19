/// <reference lib="webworker" />

/**
 * Dedicated Web Worker for Offline AI Whisper Speech-to-Text
 * ===========================================================
 * Runs @huggingface/transformers v3.8.1 entirely off the main thread.
 * - Feature-detects WebGPU first, falling back seamlessly to WASM (q8).
 * - Clamps ONNX WASM threads to 1 when !crossOriginIsolated (Android WebView).
 * - Streams download byte progress and live partial text chunks.
 */

import {
  env,
  pipeline,
  WhisperTextStreamer,
  type AutomaticSpeechRecognitionPipeline,
  type ProgressInfo,
} from "@huggingface/transformers";
import {
  WHISPER_MODELS,
  type WhisperModelKey,
  type WhisperRawChunk,
} from "@/lib/captions/caption-engine";

export type WhisperBackend = "webgpu" | "wasm";

export type WhisperWorkerRequest =
  | { type: "load-model"; modelKey: WhisperModelKey }
  | {
      type: "transcribe";
      modelKey: WhisperModelKey;
      audio: Float32Array;
      language?: string;
      task?: "transcribe" | "translate";
      chunkLengthS?: number;
      strideLengthS?: number;
    }
  | { type: "clear-cache" }
  | { type: "abort" };

export type WhisperWorkerResponse =
  | { type: "backend-info"; backend: WhisperBackend; threads: number }
  | {
      type: "download-progress";
      file: string;
      status: string;
      loaded: number;
      total: number;
      progress: number;
    }
  | { type: "model-ready"; modelKey: WhisperModelKey; backend: WhisperBackend; threads: number }
  | { type: "transcript-progress"; partialText: string; chunkCount: number }
  | {
      type: "complete";
      text: string;
      chunks: WhisperRawChunk[];
    }
  | { type: "cache-cleared"; deletedKeys: number }
  | { type: "error"; message: string; aborted?: boolean };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

// Strictly client-side CDN + persistent CacheStorage; zero local model bundles.
env.allowLocalModels = false;
env.useBrowserCache = true;

const safeThreads = ctx.crossOriginIsolated
  ? Math.min(4, Math.max(1, ctx.navigator?.hardwareConcurrency || 2))
  : 1;

if (env.backends?.onnx?.wasm) {
  env.backends.onnx.wasm.numThreads = safeThreads;
}

let activePipeline: AutomaticSpeechRecognitionPipeline | null = null;
let loadedModelKey: WhisperModelKey | null = null;
let activeBackend: WhisperBackend = "wasm";
let busy = false;
let aborted = false;

function post(message: WhisperWorkerResponse) {
  ctx.postMessage(message);
}

function emitProgress(info: ProgressInfo) {
  if (!info || typeof info !== "object") return;
  const anyInfo = info as {
    status?: string;
    file?: string;
    loaded?: number;
    total?: number;
    progress?: number;
  };
  if (anyInfo.status === "progress" || anyInfo.status === "download" || anyInfo.status === "done") {
    post({
      type: "download-progress",
      file: anyInfo.file ?? "model",
      status: anyInfo.status,
      loaded: Number(anyInfo.loaded ?? 0),
      total: Number(anyInfo.total ?? 0),
      progress: Number.isFinite(anyInfo.progress) ? Number(anyInfo.progress) : 0,
    });
  }
}

async function ensureModelLoaded(modelKey: WhisperModelKey): Promise<AutomaticSpeechRecognitionPipeline> {
  if (activePipeline && loadedModelKey === modelKey) {
    return activePipeline;
  }

  if (activePipeline) {
    try {
      await activePipeline.dispose();
    } catch {
      // ignore disposal failures when switching models
    }
    activePipeline = null;
    loadedModelKey = null;
  }

  const spec = WHISPER_MODELS[modelKey];
  if (!spec) {
    throw new Error(`Unknown Whisper model key: ${String(modelKey)}`);
  }

  // Use WASM + q8 across all devices: WebGPU q8 corrupts Whisper's merged decoder
  // logits (producing garbled repetition loops), while WebGPU fp32+q4 triples the
  // download size (~120 MB for tiny). WASM SIMD q8 stays ~40 MB and is deterministic
  // across Desktop browsers and Android WebView.
  post({
    type: "backend-info",
    backend: "wasm",
    threads: safeThreads,
  });

  const created = await pipeline("automatic-speech-recognition", spec.repoId, {
    device: "wasm",
    dtype: "q8",
    progress_callback: emitProgress,
  });

  if (aborted) {
    await created.dispose().catch(() => undefined);
    throw new Error("Transcription cancelled.");
  }

  activePipeline = created;
  loadedModelKey = modelKey;
  activeBackend = "wasm";
  post({
    type: "model-ready",
    modelKey,
    backend: activeBackend,
    threads: safeThreads,
  });
  return created;
}

async function clearTransformersCache(): Promise<number> {
  if (activePipeline) {
    try {
      await activePipeline.dispose();
    } catch {
      // ignore
    }
    activePipeline = null;
    loadedModelKey = null;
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
  return deleted;
}

ctx.addEventListener("message", async (event: MessageEvent<WhisperWorkerRequest>) => {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === "abort") {
    aborted = true;
    return;
  }

  if (msg.type === "clear-cache") {
    try {
      const deletedKeys = await clearTransformersCache();
      post({ type: "cache-cleared", deletedKeys });
    } catch (err) {
      post({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to clear Whisper model cache.",
      });
    }
    return;
  }

  if (busy) {
    post({ type: "error", message: "Whisper worker is already processing a job." });
    return;
  }

  busy = true;
  aborted = false;

  try {
    if (msg.type === "load-model") {
      await ensureModelLoaded(msg.modelKey);
      return;
    }

    if (msg.type === "transcribe") {
      const transcriber = await ensureModelLoaded(msg.modelKey);
      if (aborted) {
        post({ type: "error", message: "Transcription cancelled.", aborted: true });
        return;
      }

      const spec = WHISPER_MODELS[msg.modelKey];
      let partialText = "";
      let chunkCount = 0;
      let lastEmitAt = 0;

      const streamer = new WhisperTextStreamer(
        transcriber.tokenizer as unknown as ConstructorParameters<typeof WhisperTextStreamer>[0],
        {
          skip_prompt: true,
          skip_special_tokens: true,
          callback_function: (tokenText: string) => {
            if (aborted) return;
            partialText += tokenText;
            const now = Date.now();
            if (now - lastEmitAt > 120) {
              lastEmitAt = now;
              post({
                type: "transcript-progress",
                partialText: partialText.trim(),
                chunkCount,
              });
            }
          },
          on_chunk_end: () => {
            chunkCount += 1;
            post({
              type: "transcript-progress",
              partialText: partialText.trim(),
              chunkCount,
            });
          },
        },
      );

      const options: Record<string, unknown> = {
        return_timestamps: true,
        chunk_length_s: msg.chunkLengthS ?? 30,
        stride_length_s: msg.strideLengthS ?? 5,
        streamer,
      };

      if (spec.multilingual) {
        if (msg.language && msg.language !== "auto") {
          options.language = msg.language;
        }
        if (msg.task) {
          options.task = msg.task;
        }
      }

      const rawOutput = await transcriber(msg.audio, options);
      if (aborted) {
        post({ type: "error", message: "Transcription cancelled.", aborted: true });
        return;
      }

      const result = Array.isArray(rawOutput) ? rawOutput[0] : rawOutput;
      const chunks: WhisperRawChunk[] = Array.isArray(result?.chunks)
        ? result.chunks.map((c) => ({
            text: String(c.text ?? ""),
            timestamp: [
              typeof c.timestamp?.[0] === "number" ? c.timestamp[0] : null,
              typeof c.timestamp?.[1] === "number" ? c.timestamp[1] : null,
            ],
          }))
        : result?.text
          ? [{ text: String(result.text), timestamp: [0, null] }]
          : [];

      post({
        type: "complete",
        text: String(result?.text ?? ""),
        chunks,
      });
    }
  } catch (err) {
    post({
      type: "error",
      message: err instanceof Error ? err.message : String(err ?? "Whisper transcription failed."),
      aborted,
    });
  } finally {
    busy = false;
  }
});
