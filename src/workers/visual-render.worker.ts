/**
 * ZenoDeck — Off-Thread WebGL Video & ASCII Shader Worker
 *
 * Runs exclusively in a dedicated Web Worker via OffscreenCanvas to guarantee
 * that the main browser thread remains locked at 120fps during compute-heavy
 * frame scaling, color quantization, and ASCII luminance matrix generation.
 */

import {
  computeAsciiFromRgba,
  getAsciiDimensions,
  type AsciiOptions,
  type AsciiRampType,
  type AsciiToken,
} from "../lib/ascii/ascii-engine";

export type { AsciiOptions, AsciiRampType, AsciiToken };

export interface ScaleOptions {
  targetWidth: number;
  targetHeight: number;
  format?: "image/webp" | "image/jpeg" | "image/png";
  quality?: number; // 0.0 to 1.0
}

export type WorkerInboundMessage =
  | { type: "INIT_CANVAS"; canvas: OffscreenCanvas; width: number; height: number }
  | { type: "RENDER_ASCII"; id: string; bitmap: ImageBitmap; options: AsciiOptions }
  | { type: "SCALE_FRAME"; id: string; bitmap: ImageBitmap; options: ScaleOptions };

export type WorkerOutboundMessage =
  | { type: "INIT_SUCCESS" }
  | { type: "PROGRESS"; id: string; progress: number }
  | {
      type: "ASCII_RESULT";
      id: string;
      asciiText: string;
      tokens?: AsciiToken[];
      width: number;
      height: number;
    }
  | {
      type: "FRAME_RESULT";
      id: string;
      blob: Blob;
      width: number;
      height: number;
    }
  | { type: "ERROR"; id?: string; error: string };

let workerCanvas: OffscreenCanvas | null = null;
let workerCtx: OffscreenCanvasRenderingContext2D | null = null;

function getContext(width: number, height: number): OffscreenCanvasRenderingContext2D {
  if (!workerCanvas) {
    workerCanvas = new OffscreenCanvas(width, height);
    workerCtx = workerCanvas.getContext("2d", { willReadFrequently: true });
  } else {
    workerCanvas.width = width;
    workerCanvas.height = height;
    if (!workerCtx) {
      workerCtx = workerCanvas.getContext("2d", { willReadFrequently: true });
    }
  }

  if (!workerCtx) {
    throw new Error("Failed to initialize OffscreenCanvasRenderingContext2D in worker.");
  }

  return workerCtx;
}

/**
 * Computes the ASCII matrix from a source ImageBitmap.
 */
function processAscii(id: string, bitmap: ImageBitmap, options: AsciiOptions) {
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

    const ctx = getContext(sampleWidth, sampleHeight);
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
      onProgress: (pct) => {
        self.postMessage({ type: "PROGRESS", id, progress: pct } as WorkerOutboundMessage);
      },
    });

    self.postMessage({
      type: "ASCII_RESULT",
      id,
      asciiText: computed.asciiText,
      tokens: computed.tokens,
      width: computed.width,
      height: computed.height,
    } as WorkerOutboundMessage);
  } finally {
    bitmap.close();
  }
}

/**
 * Off-thread frame scaling and compression.
 */
async function processScale(id: string, bitmap: ImageBitmap, options: ScaleOptions) {
  try {
    const targetW = options.targetWidth;
    const targetH = options.targetHeight;
    const format = options.format || "image/webp";
    const quality = options.quality ?? 0.85;

    const ctx = getContext(targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);

    self.postMessage({ type: "PROGRESS", id, progress: 50 } as WorkerOutboundMessage);

    const blob = await workerCanvas!.convertToBlob({ type: format, quality });

    self.postMessage({
      type: "FRAME_RESULT",
      id,
      blob,
      width: targetW,
      height: targetH,
    } as WorkerOutboundMessage);
  } finally {
    bitmap.close();
  }
}

self.onmessage = async (e: MessageEvent<WorkerInboundMessage>) => {
  const msg = e.data;
  if (!msg) return;

  try {
    if (msg.type === "INIT_CANVAS") {
      workerCanvas = msg.canvas;
      workerCtx = workerCanvas.getContext("2d", { willReadFrequently: true });
      self.postMessage({ type: "INIT_SUCCESS" } as WorkerOutboundMessage);
      return;
    }

    if (msg.type === "RENDER_ASCII") {
      processAscii(msg.id, msg.bitmap, msg.options);
      return;
    }

    if (msg.type === "SCALE_FRAME") {
      await processScale(msg.id, msg.bitmap, msg.options);
      return;
    }
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    self.postMessage({
      type: "ERROR",
      id: "id" in msg ? msg.id : undefined,
      error: errorMsg,
    } as WorkerOutboundMessage);
  }
};
