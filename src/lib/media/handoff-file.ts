"use client";

import { Capacitor } from "@capacitor/core";
import { Filesystem } from "@capacitor/filesystem";
import { useSaveDialogStore } from "@/hooks/useSaveDialogStore";
import { nativeSave } from "@/lib/native-save";
import type { TurboDownloadResult } from "@/lib/youtube/turbo-downloader";

function guessMimeFromFilename(filename: string, fallback = "application/octet-stream"): string {
  const ext = filename.split(".").pop()?.toLowerCase() || "";
  if (ext === "mp4" || ext === "m4v") return "video/mp4";
  if (ext === "webm") return "video/webm";
  if (ext === "mov") return "video/quicktime";
  if (ext === "mkv") return "video/x-matroska";
  if (ext === "mp3") return "audio/mpeg";
  if (ext === "m4a" || ext === "aac") return "audio/mp4";
  if (ext === "wav") return "audio/wav";
  if (ext === "flac") return "audio/flac";
  if (ext === "png") return "image/png";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "webp") return "image/webp";
  if (ext === "gif") return "image/gif";
  return fallback;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.includes(",") ? base64.slice(base64.indexOf(",") + 1) : base64;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Resolves a non-empty File object for studio tool handoffs (`MediaConverter`, `8D Studio`, etc.).
 * When Android native MediaMuxer saves straight to flash with an empty 0-byte placeholder Blob,
 * lazily fetches bytes from the saved native file URI without hitting Binder Base64 limits.
 */
export async function resolveHandoffFile(params: {
  blob?: Blob | null;
  uri?: string | null;
  filename: string;
  mimeType?: string;
}): Promise<File | null> {
  const { blob, uri, filename, mimeType } = params;
  const resolvedMime = mimeType || blob?.type || guessMimeFromFilename(filename, "video/mp4");

  if (blob && blob.size > 0) {
    return blob instanceof File
      ? blob
      : new File([blob], filename, { type: resolvedMime, lastModified: Date.now() });
  }

  if (!uri) return null;

  const candidateUrls: string[] = [];
  if (uri.startsWith("http://") || uri.startsWith("https://") || uri.startsWith("blob:")) {
    candidateUrls.push(uri);
  } else if (typeof window !== "undefined") {
    const filePath = uri.startsWith("file://") ? uri : `file://${uri}`;
    try {
      const converted = Capacitor.convertFileSrc(filePath);
      if (converted) candidateUrls.push(converted);
    } catch {
      // ignore if outside Capacitor runtime
    }
    candidateUrls.push(filePath);
  }

  for (const url of candidateUrls) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const fetchedBlob = await res.blob();
        if (fetchedBlob.size > 0) {
          return new File([fetchedBlob], filename, {
            type: fetchedBlob.type || resolvedMime,
            lastModified: Date.now(),
          });
        }
      }
    } catch {
      // fall through to Filesystem fallback
    }
  }

  if (Capacitor.isNativePlatform()) {
    try {
      const pathToRead = uri.startsWith("file://") ? uri : `file://${uri}`;
      const fileData = await Filesystem.readFile({ path: pathToRead });
      if (typeof fileData.data === "string" && fileData.data.length > 0) {
        const bytes = base64ToUint8Array(fileData.data);
        return new File([bytes.buffer as ArrayBuffer], filename, {
          type: resolvedMime,
          lastModified: Date.now(),
        });
      }
    } catch {
      // Filesystem fallback unavailable
    }
  }

  return null;
}

/**
 * Guarantees automatic device save (`nativeSave`) and triggers the post-save `SaveResultModal` popup
 * across both browser Web builds and native Android `MediaMuxer` outputs.
 */
export async function finalizeMediaDownloadSave(
  result: TurboDownloadResult,
  options?: { openPopup?: boolean },
): Promise<void> {
  const openPopup = options?.openPopup ?? true;

  if (result.savedNativePath || result.url.startsWith("file://")) {
    if (!openPopup) return;
    const nativeUri = result.savedNativePath
      ? result.savedNativePath.startsWith("file://")
        ? result.savedNativePath
        : `file://${result.savedNativePath}`
      : result.url;

    useSaveDialogStore.getState().showSuccess({
      filename: result.filename,
      directory: "Movies/ZenoDeck",
      uri: nativeUri,
      fileSize: result.fileSizeBytes,
      blob: result.blob,
    });
    return;
  }

  await nativeSave(result.blob, result.filename);
}
