"use client";

import { create } from "zustand";

type BeforeInstallPromptEventLike = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function isBeforeInstallPromptEvent(value: unknown): value is BeforeInstallPromptEventLike {
  return (
    typeof value === "object" &&
    value !== null &&
    "prompt" in value &&
    typeof (value as { prompt?: unknown }).prompt === "function" &&
    "userChoice" in value
  );
}

type NavigatorWithInstall = Navigator & {
  install?: () => Promise<unknown>;
};

export function supportsNativeWebInstall(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof Navigator !== "undefined" &&
    typeof (Navigator.prototype as NavigatorWithInstall).install === "function"
  );
}

interface PwaState {
  deferredPrompt: BeforeInstallPromptEventLike | null;
  isInstallable: boolean;
  isInstalled: boolean;
  isDownloadModalOpen: boolean;
  setDeferredPrompt: (prompt: Event | BeforeInstallPromptEventLike | null) => void;
  setInstalled: (val: boolean) => void;
  setDownloadModalOpen: (open: boolean) => void;
  promptInstall: () => Promise<boolean>;
}

export const usePwaStore = create<PwaState>((set, get) => ({
  deferredPrompt: null,
  isInstallable: false,
  isInstalled: false,
  isDownloadModalOpen: false,

  setDeferredPrompt: (prompt) => {
    const validPrompt = isBeforeInstallPromptEvent(prompt) ? prompt : null;
    set({
      deferredPrompt: validPrompt,
      isInstallable: Boolean(validPrompt) || supportsNativeWebInstall(),
    });
  },

  setInstalled: (val: boolean) => {
    set({
      isInstalled: val,
      isInstallable: !val && (Boolean(get().deferredPrompt) || supportsNativeWebInstall()),
    });
  },

  setDownloadModalOpen: (open: boolean) => {
    set({ isDownloadModalOpen: open });
  },

  promptInstall: async () => {
    if (supportsNativeWebInstall()) {
      try {
        const nav = navigator as NavigatorWithInstall;
        await nav.install?.();
        set({ isInstalled: true, isInstallable: false, deferredPrompt: null });
        return true;
      } catch {
        return false;
      }
    }

    const prompt = get().deferredPrompt;
    if (!prompt) return false;
    // Discard single-use prompt before awaiting user choice per Web Install guidance
    set({ deferredPrompt: null, isInstallable: false });
    try {
      await prompt.prompt();
      const choiceResult = await prompt.userChoice;
      if (choiceResult.outcome === "accepted") {
        set({ isInstalled: true, isInstallable: false, deferredPrompt: null });
        return true;
      }
    } catch {
      // Ignore canceled or unsupported prompts
    }
    return false;
  },
}));
