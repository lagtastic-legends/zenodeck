"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface RecentToolEntry {
  toolId: string;
  subMode?: string | null;
  aliasId?: string | null;
  label: string;
  timestamp: number;
}

interface RecentToolsState {
  recents: RecentToolEntry[];
  pinnedIds: string[];
  recordLaunch: (entry: Omit<RecentToolEntry, "timestamp">) => void;
  togglePin: (toolId: string) => void;
  clearRecents: () => void;
}

const DEFAULT_PINNED = [
  "youtube-downloader",
  "pdf-page-studio",
  "image-converter-batch",
  "archive-file-inspector",
];

export const useRecentToolsStore = create<RecentToolsState>()(
  persist(
    (set, get) => ({
      recents: [],
      pinnedIds: DEFAULT_PINNED,

      recordLaunch: (entry) => {
        const key = `${entry.toolId}:${entry.subMode ?? ""}`;
        const prev = get().recents.filter(
          (r) => `${r.toolId}:${r.subMode ?? ""}` !== key,
        );
        set({
          recents: [{ ...entry, timestamp: Date.now() }, ...prev].slice(0, 8),
        });
      },

      togglePin: (toolId) => {
        const current = get().pinnedIds;
        const exists = current.includes(toolId);
        set({
          pinnedIds: exists
            ? current.filter((id) => id !== toolId)
            : [toolId, ...current].slice(0, 8),
        });
      },

      clearRecents: () => set({ recents: [] }),
    }),
    {
      name: "zenodeck_recent_pinned_v1",
      partialize: (state) => ({
        recents: state.recents,
        pinnedIds: state.pinnedIds,
      }),
    },
  ),
);
