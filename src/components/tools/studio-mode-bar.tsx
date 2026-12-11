"use client";

import { useState, useMemo } from "react";
import { motion } from "framer-motion";
import { ChevronDown, Search, Sparkles, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useHaptics } from "@/hooks/use-haptics";

export interface StudioModeOption<M extends string = string> {
  id: M;
  label: string;
  shortLabel?: string;
  description?: string;
  icon?: LucideIcon;
  badge?: string;
  keywords?: string[];
}

interface StudioModeBarProps<M extends string = string> {
  modes: StudioModeOption<M>[];
  activeMode: M;
  onChangeMode: (mode: M) => void;
  className?: string;
  layoutId?: string;
}

export function StudioModeBar<M extends string = string>({
  modes,
  activeMode,
  onChangeMode,
  className,
  layoutId = "studio-mode-active-pill",
}: StudioModeBarProps<M>) {
  const haptics = useHaptics();
  const [filterOpen, setFilterOpen] = useState(false);
  const [query, setQuery] = useState("");

  const activeMeta = useMemo(
    () => modes.find((m) => m.id === activeMode) ?? modes[0],
    [modes, activeMode],
  );

  const filteredModes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return modes;
    return modes.filter(
      (m) =>
        m.label.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        m.description?.toLowerCase().includes(q) ||
        m.keywords?.some((k) => k.toLowerCase().includes(q)),
    );
  }, [modes, query]);

  const handleSelect = (id: M) => {
    void haptics.selectionChanged();
    onChangeMode(id);
    setFilterOpen(false);
    setQuery("");
  };

  return (
    <div className={cn("space-y-2.5", className)}>
      <div className="flex items-center gap-2">
        <div
          role="tablist"
          aria-label="Studio workspace modes"
          className="scroll-hud flex flex-1 items-center gap-1.5 overflow-x-auto pb-1 pr-2"
        >
          {modes.map((mode) => {
            const active = mode.id === activeMode;
            const Icon = mode.icon;
            return (
              <button
                key={mode.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSelect(mode.id)}
                className={cn(
                  "relative flex min-h-[44px] shrink-0 items-center gap-2 rounded-tactile border px-3.5 py-2 font-mono text-[11px] uppercase tracking-[0.12em] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  active
                    ? "border-primary/60 text-primary-foreground font-bold shadow-subtle"
                    : "border-border/60 bg-card/50 text-muted-foreground hover:border-primary/40 hover:text-foreground",
                )}
              >
                {active && (
                  <motion.span
                    layoutId={layoutId}
                    transition={{ type: "spring", stiffness: 420, damping: 32, mass: 0.6 }}
                    className="absolute inset-0 rounded-[inherit] bg-gradient-to-r from-primary to-plasma"
                  />
                )}
                <span className="relative z-10 flex items-center gap-1.5">
                  {Icon && <Icon className="size-3.5 shrink-0" />}
                  <span>{mode.shortLabel ?? mode.label}</span>
                  {mode.badge && (
                    <span
                      className={cn(
                        "rounded px-1.5 py-0.5 text-[9px] font-bold",
                        active
                          ? "bg-white/20 text-white"
                          : "bg-primary/15 text-primary border border-primary/25",
                      )}
                    >
                      {mode.badge}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        {modes.length > 5 && (
          <button
            type="button"
            onClick={() => setFilterOpen((v) => !v)}
            aria-expanded={filterOpen}
            aria-label="Browse all studio modes"
            className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-tactile border border-border/80 bg-card/70 px-3 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground hover:border-primary/50 hover:text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Search className="size-3.5 text-primary" />
            <span className="hidden sm:inline">All ({modes.length})</span>
            <ChevronDown className={cn("size-3.5 transition-transform", filterOpen && "rotate-180")} />
          </button>
        )}
      </div>

      {filterOpen && (
        <div className="panel-hud rounded-tactile border border-primary/30 bg-card/90 p-3 space-y-2.5 shadow-elevation1">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Filter ${modes.length} studio modes...`}
                className="min-h-[44px] w-full rounded-xl border border-border/70 bg-background/70 pl-9 pr-3 font-mono text-base sm:text-xs text-foreground focus:border-primary/60 focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setFilterOpen(false);
                setQuery("");
              }}
              aria-label="Close mode switcher"
              className="grid size-11 shrink-0 place-items-center rounded-xl border border-border/70 bg-card text-muted-foreground hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3 max-h-60 overflow-y-auto pr-1">
            {filteredModes.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => handleSelect(m.id)}
                className={cn(
                  "flex min-h-[44px] items-start gap-2.5 rounded-xl border p-2.5 text-left transition-colors cursor-pointer",
                  m.id === activeMode
                    ? "border-primary/60 bg-primary/15 text-foreground"
                    : "border-border/50 bg-background/40 text-muted-foreground hover:border-primary/40 hover:text-foreground",
                )}
              >
                {m.icon ? (
                  <m.icon className="mt-0.5 size-4 shrink-0 text-primary" />
                ) : (
                  <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-mono text-xs font-semibold text-foreground">{m.label}</p>
                  {m.description && (
                    <p className="mt-0.5 line-clamp-1 font-mono text-[10px] text-muted-foreground">
                      {m.description}
                    </p>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {activeMeta?.description && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/50 bg-card/35 px-3.5 py-2">
          <p className="font-mono text-[11px] text-muted-foreground">
            <span className="font-semibold text-foreground">{activeMeta.label}:</span>{" "}
            {activeMeta.description}
          </p>
        </div>
      )}
    </div>
  );
}
