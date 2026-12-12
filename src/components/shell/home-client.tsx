"use client";

import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { AuthProvider } from "@/lib/auth/auth-context";
import { FFmpegEngineProvider } from "@/lib/ffmpeg/ffmpeg-context";
import { VaultProvider } from "@/lib/vault/vault-context";
import { SensoryProvider } from "@/components/sensory/SensoryProvider";

export function HomeClient({
  initialRoute,
  seoSlot,
}: {
  initialRoute?: { view: string; subMode?: string | null; aliasId?: string | null };
  seoSlot?: ReactNode;
} = {}) {
  return (
    <AuthProvider>
      <FFmpegEngineProvider>
        <VaultProvider>
          <SensoryProvider>
            <AppShell initialRoute={initialRoute} seoSlot={seoSlot} />
          </SensoryProvider>
        </VaultProvider>
      </FFmpegEngineProvider>
    </AuthProvider>
  );
}
