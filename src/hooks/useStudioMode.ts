"use client";

import { useEffect, useState, useCallback } from "react";
import { useNavStore } from "@/lib/navigation/nav-store";
import { useWorkstationStore } from "@/hooks/useWorkstationStore";
import { useStdoutTelemetry, type ActiveJobTelemetry } from "@/hooks/useStdoutTelemetry";
import type { JobOutput } from "@/hooks/use-media-job";

export function useStudioMode<M extends string>(
  validModes: readonly M[],
  fallbackMode: M,
): [M, (mode: M) => void] {
  const activeSubMode = useNavStore((s) => s.activeSubMode);
  const setActiveSubMode = useNavStore((s) => s.setActiveSubMode);
  const [mode, setMode] = useState<M>(() =>
    activeSubMode && validModes.includes(activeSubMode as M)
      ? (activeSubMode as M)
      : fallbackMode,
  );

  useEffect(() => {
    if (activeSubMode && validModes.includes(activeSubMode as M)) {
      setMode(activeSubMode as M);
    }
  }, [activeSubMode, validModes]);

  const changeMode = useCallback(
    (next: M) => {
      setMode(next);
      setActiveSubMode(next);
    },
    [setActiveSubMode],
  );

  return [mode, changeMode];
}

export function useStudioHandoff(onFile: (file: File) => void) {
  const consumeHandoffFile = useWorkstationStore((s) => s.consumeHandoffFile);

  useEffect(() => {
    const payload = consumeHandoffFile();
    if (!payload) return;
    const f =
      payload.file instanceof File
        ? payload.file
        : new File([payload.file], payload.filename, { type: payload.mimeType || "application/octet-stream" });
    onFile(f);
    // Intentionally run once on mount to absorb pending handoff payload cleanly
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

export function makeJobOutput(name: string, bytesOrBlob: Uint8Array | Blob, mime: string): JobOutput {
  const blob =
    bytesOrBlob instanceof Blob
      ? bytesOrBlob
      : new Blob([bytesOrBlob as unknown as BlobPart], { type: mime });
  return {
    name,
    blob,
    url: URL.createObjectURL(blob),
    size: blob.size,
    mime,
  };
}

export function reportStudioTelemetry(job: ActiveJobTelemetry, logMessage?: string) {
  const store = useStdoutTelemetry.getState();
  store.setActiveJob(job);
  if (logMessage) {
    store.appendLog(logMessage, job.status === "error" ? "error" : job.status === "done" ? "ok" : "system");
  }
}
