"use client";

import type { ReactNode } from "react";
import { ArrowRight, ShieldCheck, Cpu } from "lucide-react";
import { StudioModeBar, type StudioModeOption } from "@/components/tools/studio-mode-bar";
import { cn } from "@/lib/utils";
import { useNavStore } from "@/lib/navigation/nav-store";
import { useWorkstationStore } from "@/hooks/useWorkstationStore";

export type StudioArchetype = "visual-batch" | "dual-pane" | "compact-deck" | "calc-builder";

export interface SmartHandoffTarget {
  toolId: string;
  label: string;
  subMode?: string;
}

interface StudioFrameProps<M extends string = string> {
  archetype?: StudioArchetype;
  modes: StudioModeOption<M>[];
  activeMode: M;
  onChangeMode: (mode: M) => void;
  engineLabel?: string;
  packStatusLabel?: string;
  error?: string | null;
  onDismissError?: () => void;
  handoffPayload?: { file: File | Blob; filename: string; mimeType: string; sourceTool: string } | null;
  handoffTargets?: SmartHandoffTarget[];
  headerExtra?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function StudioFrame<M extends string = string>({
  modes,
  activeMode,
  onChangeMode,
  engineLabel = "100% On-Device · Zero Server Uploads",
  packStatusLabel,
  error,
  onDismissError,
  handoffPayload,
  handoffTargets = [],
  headerExtra,
  children,
  className,
}: StudioFrameProps<M>) {
  const navigate = useNavStore((s) => s.navigate);
  const setHandoffFile = useWorkstationStore((s) => s.setHandoffFile);

  const handleHandoff = (target: SmartHandoffTarget) => {
    if (!handoffPayload) return;
    setHandoffFile({
      file: handoffPayload.file,
      filename: handoffPayload.filename,
      mimeType: handoffPayload.mimeType,
      sourceTool: handoffPayload.sourceTool,
      timestamp: Date.now(),
    });
    navigate(target.toolId, target.subMode ? { subMode: target.subMode } : undefined);
  };

  return (
    <div className={cn("w-full min-w-0 max-w-full space-y-5 overflow-x-hidden", className)}>
      {/* Top Status & Controls Ribbon */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-tactile border border-border/60 bg-card/45 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 font-semibold text-emerald-300">
            <ShieldCheck className="size-3" />
            {engineLabel}
          </span>
          {packStatusLabel && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-0.5 font-semibold text-cyan-300">
              <Cpu className="size-3" />
              {packStatusLabel}
            </span>
          )}
        </div>
        {headerExtra && <div className="flex flex-wrap items-center gap-2">{headerExtra}</div>}
      </div>

      {/* Multi-Mode Switcher */}
      <StudioModeBar
        modes={modes}
        activeMode={activeMode}
        onChangeMode={onChangeMode}
      />

      {/* Contextual Error Banner */}
      {error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-tactile border border-red-500/40 bg-red-500/10 px-4 py-3 font-mono text-xs text-red-200"
        >
          <span>{error}</span>
          {onDismissError && (
            <button
              type="button"
              onClick={onDismissError}
              className="shrink-0 rounded-lg border border-red-400/30 px-2.5 py-1 text-[10px] uppercase hover:bg-red-500/20"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      {/* Active Studio Workspace */}
      <div className="min-w-0">{children}</div>

      {/* Cross-Tool Smart Handoff Strip */}
      {handoffPayload && handoffTargets.length > 0 && (
        <div className="panel-hud flex flex-wrap items-center justify-between gap-3 rounded-tactile border border-primary/30 bg-card/55 px-4 py-3">
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-neon">
              Smart Cross-Tool Handoff
            </p>
            <p className="truncate font-mono text-xs text-muted-foreground">
              Send <span className="text-foreground">{handoffPayload.filename}</span> directly into another module:
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {handoffTargets.map((t) => (
              <button
                key={`${t.toolId}-${t.subMode ?? ""}`}
                type="button"
                onClick={() => handleHandoff(t)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-primary/40 bg-primary/15 px-3.5 py-2 font-mono text-[11px] font-semibold text-primary hover:bg-primary/25 transition-colors cursor-pointer"
              >
                <span>{t.label}</span>
                <ArrowRight className="size-3.5" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
