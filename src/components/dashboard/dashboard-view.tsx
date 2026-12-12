"use client";

/**
 * DashboardView — the master hub: hero, live suite stats, engine boot
 * console, system integrity probes, recent vault strip and the tool matrix.
 */

import { motion } from "framer-motion";
import { Activity, ArrowDown, Boxes, Clock, Database, FileAudio, FileImage, FileText, FileVideo, Files, Search, Smartphone, Sparkles, Star, Timer } from "lucide-react";
import { useEffect, useState, useMemo } from "react";
import { Capacitor } from "@capacitor/core";
import { usePwaStore } from "@/lib/pwa/pwa-store";
import { useSearchStore } from "@/lib/search/search-store";
import { useRecentToolsStore } from "@/hooks/useRecentToolsStore";
import { EngineBootPanel } from "@/components/engine/engine-boot-panel";
import { ToolGrid } from "@/components/dashboard/tool-grid";
import { useFFmpegEngine } from "@/lib/ffmpeg/use-ffmpeg";
import { formatBytes } from "@/lib/format";
import { useNavStore } from "@/lib/navigation/nav-store";
import { getVisibleTools } from "@/lib/tools/registry";
import { getActiveSubToolAliases } from "@/lib/tools/sub-tool-aliases";
import { useVault } from "@/lib/vault/vault-context";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import type { VaultKind } from "@/lib/vault/vault-db";

const fadeUp = {
  hidden: { opacity: 0, y: 16 },
  show: (delay: number) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.45, delay, ease: [0.16, 1, 0.3, 1] as const },
  }),
};

const VAULT_ICON: Record<VaultKind, typeof FileVideo> = {
  video: FileVideo,
  audio: FileAudio,
  image: FileImage,
  pdf: FileText,
  file: Files,
};

function StatChip({
  icon: Icon,
  label,
  value,
  tone,
  isNative,
}: {
  icon: typeof Activity;
  label: string;
  value: string;
  tone: string;
  isNative?: boolean;
}) {
  return (
    <motion.div
      whileHover={{ y: -2, transition: { type: "spring", stiffness: 420, damping: 26, mass: 0.6 } }}
      whileTap={{ scale: 0.98, transition: { type: "spring", stiffness: 480, damping: 24, mass: 0.5 } }}
      style={{ transform: "translate3d(0, 0, 0)", backfaceVisibility: "hidden" }}
      className={cn(
        "panel-hud group relative flex items-center gap-2.5 sm:gap-3 rounded-tactile px-3 py-2.5 sm:px-4 sm:py-3.5 shadow-tactile transition-shadow duration-200 hover:shadow-elevation1 hover:border-primary/40 cursor-default",
        isNative && "gap-1.5 xs:gap-2 sm:gap-2.5 md:gap-3 px-2 xs:px-2.5 py-2 sm:px-3 sm:py-2.5 md:px-4 md:py-3"
      )}
    >
      <div
        className={cn(
          `grid size-8 sm:size-9 shrink-0 place-items-center rounded-lg border ${tone} transition-transform duration-200 group-hover:scale-105`,
          isNative && "size-7 sm:size-8 md:size-9"
        )}
      >
        <Icon className="size-3.5 sm:size-4" strokeWidth={1.75} />
      </div>
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "font-mono text-[8.5px] sm:text-[9px] uppercase tracking-[0.12em] sm:tracking-[0.18em] text-muted-foreground truncate",
            isNative && "tracking-[0.08em] sm:tracking-[0.12em]"
          )}
        >
          {label}
        </p>
        <p
          className={cn(
            "truncate font-mono text-xs sm:text-sm font-semibold text-foreground",
            isNative && "text-[11px] sm:text-xs md:text-sm font-bold"
          )}
        >
          {value}
        </p>
      </div>
    </motion.div>
  );
}

export function DashboardView({
  activeOrLastToolId,
  suppressHeroH1 = false,
}: {
  activeOrLastToolId?: string | null;
  suppressHeroH1?: boolean;
} = {}) {
  const { state, bootMs } = useFFmpegEngine();
  const { items, totalBytes } = useVault();
  const navigate = useNavStore((s) => s.navigate);
  const setDownloadModalOpen = usePwaStore((s) => s.setDownloadModalOpen);
  const openSearch = useSearchStore((s) => s.open);
  const { recents, pinnedIds } = useRecentToolsStore();

  const [isNative, setIsNative] = useState(() => {
    if (process.env.NEXT_PUBLIC_MOBILE_EXPORT === "1") return true;
    if (typeof window !== "undefined") return Capacitor.isNativePlatform?.() === true;
    return false;
  });

  useEffect(() => {
    if (Capacitor.isNativePlatform?.()) {
      setIsNative(true);
    }
  }, []);

  const availableTools = useMemo(() => getVisibleTools(), []);
  const activeAliasCount = useMemo(() => getActiveSubToolAliases().length, []);

  const quickJumpItems = useMemo(() => {
    const byId = new Map(availableTools.map((t) => [t.id, t]));
    const picked: { id: string; label: string; subMode?: string | null; isRecent: boolean }[] = [];
    const seen = new Set<string>();
    for (const r of recents) {
      if (byId.has(r.toolId) && !seen.has(r.toolId)) {
        seen.add(r.toolId);
        picked.push({ id: r.toolId, label: r.label, subMode: r.subMode, isRecent: true });
      }
    }
    for (const pid of pinnedIds) {
      const t = byId.get(pid);
      if (t && !seen.has(pid)) {
        seen.add(pid);
        picked.push({ id: t.id, label: t.name, isRecent: false });
      }
    }
    return picked.slice(0, 6);
  }, [availableTools, recents, pinnedIds]);

  const onlineCount = useMemo(
    () =>
      availableTools.filter(
        (t) => t.status === "online" && (t.requiresEngine === false || state === "ready")
      ).length,
    [state, availableTools]
  );
  const recent = items.slice(0, 4);

  return (
    <div className="flex flex-col gap-10">
      {/* hero ------------------------------------------------------------ */}
      <section className="space-y-5 text-center pt-2 sm:pt-4">
        <p className="mx-auto w-fit rounded-full border border-border/70 bg-card/50 px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.3em] text-muted-foreground backdrop-blur">
          webassembly · zero-upload · cross-platform
        </p>

        {suppressHeroH1 ? (
          <p className="font-display text-fluid-hero font-black uppercase leading-[1.04] tracking-tight text-foreground">
            One toolkit.
            <br />
            <span className="bg-gradient-to-r from-primary via-plasma to-neon bg-clip-text text-transparent">
              Total control.
            </span>
          </p>
        ) : (
          <h1 className="font-display text-fluid-hero font-black uppercase leading-[1.04] tracking-tight text-foreground">
            One toolkit.
            <br />
            <span className="bg-gradient-to-r from-primary via-plasma to-neon bg-clip-text text-transparent">
              Total control.
            </span>
          </h1>
        )}

        <p className="mx-auto max-w-xl text-fluid-sm sm:text-fluid-base leading-relaxed text-muted-foreground px-2">
          Convert video, engineer audio, forge documents, capture your screen and
          vault the results — all processed locally by a WebAssembly engine that
          never ships a byte to a server.
        </p>

        {/* Above-the-fold Primary CTAs using Tactile Spring Button */}
        <motion.div
          variants={fadeUp}
          initial="hidden"
          animate="show"
          custom={0.28}
          className="mx-auto flex flex-wrap items-center justify-center gap-3 sm:gap-3.5 pt-3 sm:pt-4 max-w-lg"
        >
          <Button
            size="lg"
            variant="default"
            onClick={() => {
              const el = document.getElementById("tool-matrix");
              if (el) {
                el.scrollIntoView({ behavior: "smooth", block: "start" });
              }
            }}
            className="w-full min-[420px]:w-auto font-display text-xs sm:text-sm font-bold uppercase tracking-widest px-7 sm:px-8"
          >
            <Sparkles className="size-4" />
            <span>Explore Toolkit</span>
            <ArrowDown className="size-3.5 opacity-70" />
          </Button>

          <Button
            size="lg"
            variant="secondary"
            onClick={() => navigate("vault")}
            className="w-full min-[420px]:w-auto font-mono text-xs font-semibold px-6 sm:px-7"
          >
            <Database className="size-4 text-neon" />
            <span>Open Vault</span>
          </Button>

          {!isNative && (
            <Button
              size="lg"
              variant="outline"
              onClick={() => setDownloadModalOpen(true)}
              className="w-full min-[420px]:w-auto font-mono text-xs font-semibold px-5 sm:px-6 border-primary/40 bg-primary/10 text-primary hover:bg-primary/20 hover:border-primary/60 cursor-pointer"
            >
              <Smartphone className="size-4" />
              <span>Get App</span>
            </Button>
          )}
        </motion.div>
      </section>

      {/* suite stats ------------------------------------------------------ */}
      <motion.div
        variants={fadeUp}
        initial="hidden"
        animate="show"
        custom={0.3}
        className={cn(
          isNative
            ? "grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-2.5 md:gap-3"
            : "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 lg:grid-cols-4"
        )}
      >
        <StatChip
          icon={Boxes}
          label="studios · modes"
          value={`${onlineCount}/${availableTools.length} · ${activeAliasCount}`}
          tone="border-primary/30 bg-primary/10 text-primary"
          isNative={isNative}
        />
        <StatChip
          icon={Database}
          label="vaulted files"
          value={items.length === 0 ? "empty" : `${items.length} · ${formatBytes(totalBytes)}`}
          tone="border-neon/30 bg-neon/10 text-neon"
          isNative={isNative}
        />
        <StatChip
          icon={Activity}
          label="engine"
          value={state === "ready" ? "online" : state}
          tone={
            state === "ready"
              ? "border-pulse/30 bg-pulse/10 text-pulse"
              : "border-amber-400/30 bg-amber-500/10 text-amber-300"
          }
          isNative={isNative}
        />
        <StatChip
          icon={Timer}
          label="last boot"
          value={bootMs !== null ? `${(bootMs / 1000).toFixed(2)} s` : "—"}
          tone="border-plasma/30 bg-plasma/10 text-plasma"
          isNative={isNative}
        />
      </motion.div>

      {/* engine boot ----------------------------------------------------- */}
      <motion.div variants={fadeUp} initial="hidden" animate="show" custom={0.35}>
        <EngineBootPanel />
      </motion.div>

      

      {/* recent vault strip ----------------------------------------------- */}
      {recent.length > 0 && (
        <motion.section
          variants={fadeUp}
          initial="hidden"
          animate="show"
          custom={0.5}
          aria-labelledby="recent-vault-heading"
          className="space-y-3"
        >
          <div className="flex items-baseline justify-between">
            <h3
              id="recent-vault-heading"
              className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-[0.28em] text-foreground/90"
            >
              <Database className="size-4 text-neon" />
              Fresh from the Vault
            </h3>
            <button
              onClick={() => navigate("vault")}
              className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary hover:underline"
            >
              open vault →
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {recent.map((item, i) => {
              const Icon = VAULT_ICON[item.kind];
              return (
                <motion.button
                  key={item.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.05 }}
                  whileHover={{ y: -3, transition: { type: "spring", stiffness: 450, damping: 22 } }}
                  whileTap={{ scale: 0.97, transition: { type: "spring", stiffness: 500, damping: 22 } }}
                  onClick={() => navigate("vault")}
                  className="panel-hud flex items-center gap-3 rounded-tactile p-3 text-left shadow-tactile transition-all hover:border-neon/40 hover:shadow-elevation1"
                  aria-label={`Open vault — latest file ${item.name}`}
                >
                  <div className="grid size-9 shrink-0 place-items-center rounded-lg border border-neon/30 bg-neon/10">
                    <Icon className="size-4 text-neon" strokeWidth={1.75} />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-mono text-[11px] font-semibold text-foreground">
                      {item.name}
                    </p>
                    <p className="mt-0.5 font-mono text-[9px] text-muted-foreground">
                      {formatBytes(item.size)} ·{" "}
                      {new Date(item.createdAt).toLocaleTimeString("en-GB", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                </motion.button>
              );
            })}
          </div>
        </motion.section>
      )}

      {/* quick-jump pinned & recent strip + omni search --------------- */}
      <motion.section
        variants={fadeUp}
        initial="hidden"
        animate="show"
        custom={0.52}
        aria-label="Quick Launch Strip"
        className="space-y-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
            <Star className="size-3.5 text-amber-300" />
            <span>Quick Jump · Pinned & Recent</span>
          </p>
          <button
            type="button"
            onClick={openSearch}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-border/70 bg-card/60 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground hover:border-primary/40 hover:text-foreground transition-colors cursor-pointer"
          >
            <Search className="size-3 text-primary" />
            <span>Search {activeAliasCount} Quick Modes</span>
          </button>
        </div>

        <div className="scroll-hud flex gap-2 overflow-x-auto pb-1">
          {quickJumpItems.map((q) => (
            <button
              key={`${q.id}-${q.subMode ?? ""}`}
              type="button"
              onClick={() => navigate(q.id, q.subMode ? { subMode: q.subMode } : undefined)}
              className="panel-hud flex min-h-[44px] shrink-0 items-center gap-2 rounded-tactile border border-border/70 bg-card/60 px-3.5 py-2 font-mono text-xs text-foreground hover:border-primary/50 hover:bg-primary/10 transition-colors cursor-pointer"
            >
              {q.isRecent ? (
                <Clock className="size-3.5 text-cyan-300" />
              ) : (
                <Star className="size-3.5 text-amber-300" />
              )}
              <span className="font-semibold">{q.label}</span>
              {q.subMode && (
                <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[9px] uppercase text-primary">
                  {q.subMode}
                </span>
              )}
            </button>
          ))}
        </div>
      </motion.section>

      {/* tool matrix ------------------------------------------------------ */}
      <motion.div id="tool-matrix" variants={fadeUp} initial="hidden" animate="show" custom={0.55}>
        <ToolGrid activeOrLastToolId={activeOrLastToolId} />
      </motion.div>
    </div>
  );
}


