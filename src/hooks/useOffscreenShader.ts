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
  const sensoryRef = useRef(sensory);
  useEffect(() => {
    sensoryRef.current = sensory;
  }, [sensory]);

  const isSupportedRef = useRef(true);
  const lastMilestoneRef = useRef<number>(0);

  // Validate environment support once on mount without recreating hook callbacks
  useEffect(() => {
    if (typeof window === "undefined" || typeof Worker === "undefined") {
      isSupportedRef.current = false;
      setIsSupported(false);
      return;
    }
    const hasOffscreen = typeof OffscreenCanvas !== "undefined";
    isSupportedRef.current = hasOffscreen;
    setIsSupported(hasOffscreen);
  }, []);

  // Worker initialization and lifecycle management
  const getOrCreateWorker = useCallback((): Worker => {
    if (!workerRef.current) {
      const worker = new Worker(
        new URL("../workers/visual-render.worker.ts", import.meta.url),
        { type: "module" }
      );

      const failAllPending = (message: string) => {
        setIsProcessing(false);
        sensoryRef.current.triggerError();
        const error = new Error(message);
        pendingRequests.current.forEach(({ reject }) => reject(error));
        pendingRequests.current.clear();
        try {
          worker.terminate();
        } catch {}
        if (workerRef.current === worker) {
          workerRef.current = null;
        }
      };

      worker.onmessage = (e: MessageEvent<WorkerOutboundMessage>) => {
        const msg = e.data;
        if (!msg) return;

        if (msg.type === "PROGRESS") {
          setProgress(msg.progress);

          // Fire haptic detent at 25%, 50%, and 75% milestones
          const milestone = Math.floor(msg.progress / 25) * 25;
          if (milestone > lastMilestoneRef.current && milestone < 100) {
            lastMilestoneRef.current = milestone;
            sensoryRef.current.triggerTap({ hapticOnly: true });
          }
          return;
        }

        if (msg.type === "ASCII_RESULT") {
          const pending = pendingRequests.current.get(msg.id);
          if (pending) {
            pendingRequests.current.delete(msg.id);
            setIsProcessing(false);
            setProgress(100);
            sensoryRef.current.triggerSuccess();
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
            sensoryRef.current.triggerSuccess();
            pending.resolve(msg.blob);
          }
          return;
        }

        if (msg.type === "ERROR") {
          if (msg.id && pendingRequests.current.has(msg.id)) {
            const pending = pendingRequests.current.get(msg.id);
            pendingRequests.current.delete(msg.id);
            setIsProcessing(false);
            sensoryRef.current.triggerError();
            pending?.reject(new Error(msg.error));
          } else {
            setIsProcessing(false);
            sensoryRef.current.triggerError();
          }
        }
      };

      worker.onerror = (err) => {
        console.error("Offscreen visual worker error:", err);
        failAllPending("Offscreen visual worker failed to execute task.");
      };

      worker.onmessageerror = () => {
        failAllPending("Offscreen visual worker received an unreadable message.");
      };

      workerRef.current = worker;
    }

    return workerRef.current;
  }, []);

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
   * Decodes a Blob or ImageBitmap into a drawable source, falling back to HTMLImageElement + canvas
   * when createImageBitmap fails (e.g. SVG, unusual EXIF, or WebView limitations).
   */
  const decodeDrawableSource = async (
    source: Blob | ImageBitmap
  ): Promise<ImageBitmap | HTMLCanvasElement> => {
    if (!(source instanceof Blob)) {
      return source;
    }
    if (typeof createImageBitmap === "function") {
      try {
        return await createImageBitmap(source);
      } catch {
        // Fall through to HTMLImageElement decode fallback
      }
    }

    const objectUrl = URL.createObjectURL(source);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Failed to decode uploaded image."));
        el.src = objectUrl;
      });

      const naturalW = img.naturalWidth || img.width || 1;
      const naturalH = img.naturalHeight || img.height || 1;
      const maxDim = 2048;
      const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));

      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(naturalW * scale));
      canvas.height = Math.max(1, Math.round(naturalH * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("2D Canvas context unavailable for image decode.");
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      if (typeof createImageBitmap === "function") {
        try {
          const bmp = await createImageBitmap(canvas);
          canvas.width = 0;
          canvas.height = 0;
          return bmp;
        } catch {
          return canvas;
        }
      }
      return canvas;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  };

  /**
   * Main-thread canvas fallback when OffscreenCanvas / module Worker is unavailable.
   */
  const renderAsciiOnMainThread = useCallback(
    (drawable: ImageBitmap | HTMLCanvasElement, options: AsciiOptions): AsciiResult => {
      try {
        const { cols, rows } = getAsciiDimensions(
          drawable.width,
          drawable.height,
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
        ctx.drawImage(drawable, 0, 0, sampleWidth, sampleHeight);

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

        setProgress(100);
        sensoryRef.current.triggerSuccess();

        return {
          text: computed.asciiText,
          tokens: computed.tokens,
          width: computed.width,
          height: computed.height,
        };
      } catch (err) {
        sensoryRef.current.triggerError();
        throw err;
      } finally {
        setIsProcessing(false);
        if ("close" in drawable && typeof drawable.close === "function") {
          drawable.close();
        } else if (drawable instanceof HTMLCanvasElement) {
          drawable.width = 0;
          drawable.height = 0;
        }
      }
    },
    []
  );

  /**
   * Renders Image or Video frame to ASCII art string and colored tokens off-thread.
   */
  const renderAscii = useCallback(
    async (source: Blob | ImageBitmap, options: AsciiOptions = { columns: 80 }): Promise<AsciiResult> => {
      setIsProcessing(true);
      setProgress(0);
      lastMilestoneRef.current = 0;

      let drawable: ImageBitmap | HTMLCanvasElement;
      try {
        drawable = await decodeDrawableSource(source);
      } catch (err) {
        setIsProcessing(false);
        sensoryRef.current.triggerError();
        throw err;
      }

      const id = `ascii_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      sensoryRef.current.triggerProcessStart();

      if (
        "getContext" in drawable ||
        typeof Worker === "undefined" ||
        typeof OffscreenCanvas === "undefined" ||
        !isSupportedRef.current
      ) {
        return renderAsciiOnMainThread(drawable, options);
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
            bitmap: drawable,
            options,
          };

          // Transfer bitmap to worker to avoid memory copies
          transferred = true;
          worker.postMessage(msg, [drawable]);
        });
      } catch (err) {
        if (!transferred) {
          console.warn("Worker ASCII dispatch failed, using main-thread fallback:", err);
          return renderAsciiOnMainThread(drawable, options);
        }
        if (source instanceof Blob) {
          console.warn("Worker task errored after transfer, retrying on main thread:", err);
          try {
            const retryDrawable = await decodeDrawableSource(source);
            return renderAsciiOnMainThread(retryDrawable, options);
          } catch (retryErr) {
            setIsProcessing(false);
            throw retryErr;
          }
        }
        setIsProcessing(false);
        throw err;
      }
    },
    [getOrCreateWorker, renderAsciiOnMainThread]
  );

  /**
   * Scales and compresses a frame to WebP/JPEG off-thread.
   */
  const scaleFrame = useCallback(
    async (source: Blob | ImageBitmap, options: ScaleOptions): Promise<Blob> => {
      const worker = getOrCreateWorker();
      const drawable = await decodeDrawableSource(source);
      if (typeof ImageBitmap === "undefined" || !(drawable instanceof ImageBitmap)) {
        throw new Error("ImageBitmap unavailable for offscreen frame scaling.");
      }
      const id = `scale_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      setIsProcessing(true);
      setProgress(0);
      lastMilestoneRef.current = 0;
      sensoryRef.current.triggerProcessStart();

      return new Promise<Blob>((resolve, reject) => {
        pendingRequests.current.set(id, {
          resolve: (res) => resolve(res as Blob),
          reject,
        });

        const msg: WorkerInboundMessage = {
          type: "SCALE_FRAME",
          id,
          bitmap: drawable,
          options,
        };

        worker.postMessage(msg, [drawable]);
      });
    },
    [getOrCreateWorker]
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
