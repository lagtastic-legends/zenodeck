"use client";

/**
 * ZenoDeck — Typed OffscreenCanvas Worker Bridge Hook
 *
 * Bridges the UI thread with visual-render.worker.ts. Dispatches visual frame
 * transforms off-thread, streams live progress, and triggers synchronized
 * audio-haptic sensory feedback at milestone checkpoints.
 */

import { useState, useEffect, useRef, useCallback } from "react";
import { useSensoryFeedback } from "./useSensoryFeedback";
import { computeAsciiFromRgba, getAsciiDimensions } from "@/lib/ascii/ascii-engine";
import type {
  AsciiOptions,
  ScaleOptions,
  AsciiToken,
  WorkerInboundMessage,
  WorkerOutboundMessage,
} from "@/workers/visual-render.worker";

export interface AsciiResult {
  text: string;
  tokens?: AsciiToken[];
  width: number;
  height: number;
}

export interface UseOffscreenShaderReturn {
  isSupported: boolean;
  isProcessing: boolean;
  progress: number;
  renderAscii: (source: Blob | ImageBitmap, options?: AsciiOptions) => Promise<AsciiResult>;
  scaleFrame: (source: Blob | ImageBitmap, options: ScaleOptions) => Promise<Blob>;
  cancelCurrentTask: () => void;
}

export function useOffscreenShader(): UseOffscreenShaderReturn {
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [isSupported, setIsSupported] = useState(true);

  const workerRef = useRef<Worker | null>(null);
  const pendingRequests = useRef<
    Map<
      string,
      {
        resolve: (val: unknown) => void;
        reject: (err: Error) => void;
      }
    >
  >(new Map());

  const sensory = useSensoryFeedback();
  const lastMilestoneRef = useRef<number>(0);

  // Validate environment support
  useEffect(() => {
    if (typeof window === "undefined" || typeof Worker === "undefined") {
      setIsSupported(false);
      return;
    }
    const hasOffscreen = typeof OffscreenCanvas !== "undefined";
    setIsSupported(hasOffscreen);
  }, []);

  // Worker initialization and lifecycle management
  const getOrCreateWorker = useCallback((): Worker => {
    if (!workerRef.current) {
      const worker = new Worker(
        new URL("../workers/visual-render.worker.ts", import.meta.url),
        { type: "module" }
      );

      worker.onmessage = (e: MessageEvent<WorkerOutboundMessage>) => {
        const msg = e.data;
        if (!msg) return;

        if (msg.type === "PROGRESS") {
          setProgress(msg.progress);

          // Fire haptic detent at 25%, 50%, and 75% milestones
          const milestone = Math.floor(msg.progress / 25) * 25;
          if (milestone > lastMilestoneRef.current && milestone < 100) {
            lastMilestoneRef.current = milestone;
            sensory.triggerTap({ hapticOnly: true });
          }
          return;
        }

        if (msg.type === "ASCII_RESULT") {
          const pending = pendingRequests.current.get(msg.id);
          if (pending) {
            pendingRequests.current.delete(msg.id);
            setIsProcessing(false);
            setProgress(100);
            sensory.triggerSuccess();
            pending.resolve({
              text: msg.asciiText,
              tokens: msg.tokens,
              width: msg.width,
              height: msg.height,
            } as AsciiResult);
          }
          return;
        }

        if (msg.type === "FRAME_RESULT") {
          const pending = pendingRequests.current.get(msg.id);
          if (pending) {
            pendingRequests.current.delete(msg.id);
            setIsProcessing(false);
            setProgress(100);
            sensory.triggerSuccess();
            pending.resolve(msg.blob);
          }
          return;
        }

        if (msg.type === "ERROR") {
          if (msg.id && pendingRequests.current.has(msg.id)) {
            const pending = pendingRequests.current.get(msg.id);
            pendingRequests.current.delete(msg.id);
            setIsProcessing(false);
            sensory.triggerError();
            pending?.reject(new Error(msg.error));
          } else {
            setIsProcessing(false);
            sensory.triggerError();
          }
        }
      };

      worker.onerror = (err) => {
        console.error("Offscreen visual worker error:", err);
        setIsProcessing(false);
        sensory.triggerError();
        const error = new Error("Offscreen visual worker failed to execute task.");
        pendingRequests.current.forEach(({ reject }) => reject(error));
        pendingRequests.current.clear();
        try {
          worker.terminate();
        } catch {}
        if (workerRef.current === worker) {
          workerRef.current = null;
        }
      };

      workerRef.current = worker;
    }

    return workerRef.current;
  }, [sensory]);

  // Teardown worker on unmount
  useEffect(() => {
    const pending = pendingRequests.current;
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
      pending.clear();
    };
  }, []);

  /**
   * Helper to convert Blob to ImageBitmap
   */
  const ensureBitmap = async (source: Blob | ImageBitmap): Promise<ImageBitmap> => {
    if (source instanceof ImageBitmap) {
      return source;
    }
    return await createImageBitmap(source);
  };

  /**
   * Main-thread canvas fallback when OffscreenCanvas / module Worker is unavailable.
   */
  const renderAsciiOnMainThread = useCallback(
    (bitmap: ImageBitmap, options: AsciiOptions): AsciiResult => {
      try {
        const { cols, rows } = getAsciiDimensions(
          bitmap.width,
          bitmap.height,
          options.columns || 80,
          options.charAspect ?? 0.5
        );
        const isBraille = options.rampType === "braille";
        const sampleWidth = isBraille ? cols * 2 : cols;
        const sampleHeight = isBraille ? rows * 4 : rows;

        const canvas = document.createElement("canvas");
        canvas.width = sampleWidth;
        canvas.height = sampleHeight;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          throw new Error("2D Canvas context unavailable for ASCII processing.");
        }
        ctx.clearRect(0, 0, sampleWidth, sampleHeight);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(bitmap, 0, 0, sampleWidth, sampleHeight);

        const imgData = ctx.getImageData(0, 0, sampleWidth, sampleHeight);
        const computed = computeAsciiFromRgba({
          data: imgData.data,
          sampleWidth,
          sampleHeight,
          cols,
          rows,
          options,
          onProgress: (pct) => setProgress(pct),
        });

        setIsProcessing(false);
        setProgress(100);
        sensory.triggerSuccess();

        return {
          text: computed.asciiText,
          tokens: computed.tokens,
          width: computed.width,
          height: computed.height,
        };
      } finally {
        bitmap.close();
      }
    },
    [sensory]
  );

  /**
   * Renders Image or Video frame to ASCII art string and colored tokens off-thread.
   */
  const renderAscii = useCallback(
    async (source: Blob | ImageBitmap, options: AsciiOptions = { columns: 80 }): Promise<AsciiResult> => {
      const bitmap = await ensureBitmap(source);
      const id = `ascii_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      setIsProcessing(true);
      setProgress(0);
      lastMilestoneRef.current = 0;
      sensory.triggerProcessStart();

      const canUseWorker =
        typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined" && isSupported;

      if (!canUseWorker) {
        return renderAsciiOnMainThread(bitmap, options);
      }

      let transferred = false;
      try {
        const worker = getOrCreateWorker();
        return await new Promise<AsciiResult>((resolve, reject) => {
          pendingRequests.current.set(id, {
            resolve: (res) => resolve(res as AsciiResult),
            reject,
          });

          const msg: WorkerInboundMessage = {
            type: "RENDER_ASCII",
            id,
            bitmap,
            options,
          };

          // Transfer bitmap to worker to avoid memory copies
          transferred = true;
          worker.postMessage(msg, [bitmap]);
        });
      } catch (err) {
        if (!transferred) {
          console.warn("Worker ASCII dispatch failed, using main-thread fallback:", err);
          return renderAsciiOnMainThread(bitmap, options);
        }
        if (source instanceof Blob) {
          console.warn("Worker task errored after transfer, retrying on main thread:", err);
          const retryBitmap = await ensureBitmap(source);
          return renderAsciiOnMainThread(retryBitmap, options);
        }
        throw err;
      }
    },
    [getOrCreateWorker, isSupported, renderAsciiOnMainThread, sensory]
  );

  /**
   * Scales and compresses a frame to WebP/JPEG off-thread.
   */
  const scaleFrame = useCallback(
    async (source: Blob | ImageBitmap, options: ScaleOptions): Promise<Blob> => {
      const worker = getOrCreateWorker();
      const bitmap = await ensureBitmap(source);
      const id = `scale_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      setIsProcessing(true);
      setProgress(0);
      lastMilestoneRef.current = 0;
      sensory.triggerProcessStart();

      return new Promise<Blob>((resolve, reject) => {
        pendingRequests.current.set(id, {
          resolve: (res) => resolve(res as Blob),
          reject,
        });

        const msg: WorkerInboundMessage = {
          type: "SCALE_FRAME",
          id,
          bitmap,
          options,
        };

        worker.postMessage(msg, [bitmap]);
      });
    },
    [getOrCreateWorker, sensory]
  );

  const cancelCurrentTask = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    pendingRequests.current.forEach(({ reject }) => {
      reject(new Error("Offscreen visual render task canceled by user."));
    });
    pendingRequests.current.clear();
    setIsProcessing(false);
    setProgress(0);
  }, []);

  return {
    isSupported,
    isProcessing,
    progress,
    renderAscii,
    scaleFrame,
    cancelCurrentTask,
  };
}
