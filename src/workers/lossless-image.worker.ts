/**
 * Dedicated Web Worker for Zero-Copy Lossless Image Compression
 * ============================================================
 * Executes PNG scanline unfiltering/indexing/Deflate-9, JPEG Baseline SOF0
 * Huffman table re-optimization, and WebP RIFF metadata preservation off the
 * main UI thread to maintain 120fps responsiveness.
 */

import {
  compressImageLosslessCore,
  type LosslessCompressionOptions,
  type LosslessCompressionResult,
} from "../lib/imaging/lossless-image-compressor";

export interface LosslessWorkerRequest {
  id: string;
  inputBuffer: ArrayBuffer;
  filename: string;
  options: Omit<LosslessCompressionOptions, "decodedRgba"> & {
    decodedWidth?: number;
    decodedHeight?: number;
    decodedRgbaBuffer?: ArrayBuffer;
  };
}

export type LosslessWorkerResponse =
  | {
      type: "RESULT";
      id: string;
      result: Omit<LosslessCompressionResult, "bytes"> & { outputBuffer: ArrayBuffer };
    }
  | {
      type: "ERROR";
      id: string;
      message: string;
    };

const ctx = self as unknown as {
  onmessage: ((ev: MessageEvent<LosslessWorkerRequest>) => void) | null;
  postMessage: (msg: LosslessWorkerResponse, transfer?: Transferable[]) => void;
};

ctx.onmessage = async (ev: MessageEvent<LosslessWorkerRequest>) => {
  const { id, inputBuffer, filename, options } = ev.data;
  try {
    const inputBytes = new Uint8Array(inputBuffer);
    const decodedRgba =
      options.decodedRgbaBuffer && options.decodedWidth && options.decodedHeight
        ? {
            width: options.decodedWidth,
            height: options.decodedHeight,
            rgba: new Uint8Array(options.decodedRgbaBuffer),
          }
        : undefined;

    const result = await compressImageLosslessCore(inputBytes, filename, {
      ...options,
      decodedRgba,
    });

    // Slice clean standalone ArrayBuffer to transfer safely without detaching partial views
    const outputCopy = new Uint8Array(result.bytes.byteLength);
    outputCopy.set(result.bytes);
    const outputBuffer = outputCopy.buffer;

    const { bytes: _discard, ...rest } = result;
    ctx.postMessage(
      {
        type: "RESULT",
        id,
        result: { ...rest, outputBuffer },
      },
      [outputBuffer],
    );
  } catch (err) {
    ctx.postMessage({
      type: "ERROR",
      id,
      message: err instanceof Error ? err.message : "Lossless worker failed",
    });
  }
};
