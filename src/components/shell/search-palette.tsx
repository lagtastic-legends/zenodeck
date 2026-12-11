"use client";

import { useEffect, useCallback, useMemo, useState } from "react";
import { Cpu, Sparkles, ArrowRight } from "lucide-react";
import { SearchLottieIcon } from "@/components/ui/search-lottie-icon";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { getVisibleTools } from "@/lib/tools/registry";
import {
  formatAliasName,
  getActiveSubToolAliases,
  OPENJELLYKIT_CATEGORY_LABELS,
  SUB_TOOL_ALIASES,
} from "@/lib/tools/sub-tool-aliases";
import { useNavStore } from "@/lib/navigation/nav-store";
import { useSearchStore } from "@/lib/search/search-store";
import { useRecentToolsStore } from "@/hooks/useRecentToolsStore";
import { cn } from "@/lib/utils";
import type { OpenJellyKitCategory } from "@/types/omni";

const ACCENT_MAP: Record<string, string> = {
  violet: "bg-violet-500/15 text-violet-300 border border-violet-400/30",
  cyan: "bg-cyan-500/15 text-cyan-300 border border-cyan-400/30",
  blue: "bg-blue-500/15 text-blue-300 border border-blue-400/30",
  fuchsia: "bg-fuchsia-500/15 text-fuchsia-300 border border-fuchsia-400/30",
  emerald: "bg-emerald-500/15 text-emerald-300 border border-emerald-400/30",
  amber: "bg-amber-500/15 text-amber-300 border border-amber-400/30",
  red: "bg-red-500/15 text-red-300 border border-red-400/30",
};

const MAX_RENDERED_RESULTS = 40;

export function SearchPalette({
  hideTrigger = false,
  triggerClassName,
}: {
  hideTrigger?: boolean;
  triggerClassName?: string;
}) {
  const { isOpen, setOpen, toggle } = useSearchStore();
  const navigate = useNavStore((s) => s.navigate);
  const { recents, pinnedIds } = useRecentToolsStore();
  const [isHovered, setIsHovered] = useState(false);
  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState<"all" | OpenJellyKitCategory>("all");

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        toggle();
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, [toggle]);

  useEffect(() => {
    if (!isOpen) {
      setQuery("");
      setCatFilter("all");
      return;
    }
    return useNavStore.getState().registerOverlay("search-palette", () => {
      setOpen(false);
      return true;
    });
  }, [isOpen, setOpen]);

  const visibleTools = useMemo(() => getVisibleTools(), []);
  const toolById = useMemo(() => new Map(visibleTools.map((t) => [t.id, t])), [visibleTools]);
  const activeAliases = useMemo(() => getActiveSubToolAliases(), []);

  const availableSourceCats = useMemo(() => {
    const present = new Set(activeAliases.map((a) => a.sourceCategory));
    return (Object.keys(OPENJELLYKIT_CATEGORY_LABELS) as OpenJellyKitCategory[]).filter((c) =>
      present.has(c),
    );
  }, [activeAliases]);

  const matchedTools = useMemo(() => {
    if (catFilter !== "all") return [];
    const q = query.trim().toLowerCase();
    if (!q) {
      const pinned = pinnedIds
        .map((id) => toolById.get(id))
        .filter((t): t is NonNullable<typeof t> => Boolean(t));
      const rest = visibleTools.filter((t) => !pinnedIds.includes(t.id));
      return [...pinned, ...rest].slice(0, 12);
    }
    return visibleTools
      .filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.id.includes(q) ||
          t.description.toLowerCase().includes(q),
      )
      .slice(0, 14);
  }, [query, catFilter, visibleTools, pinnedIds, toolById]);

  const matchedAliases = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pool =
      catFilter === "all"
        ? activeAliases
        : activeAliases.filter((a) => a.sourceCategory === catFilter);

    if (!q) {
      return pool.slice(0, MAX_RENDERED_RESULTS - matchedTools.length);
    }

    const scored: { item: (typeof pool)[number]; score: number }[] = [];
    for (const a of pool) {
      const idLow = a.id.toLowerCase();
      const nameLow = a.name.toLowerCase();
      let score = 0;
      if (idLow === q || nameLow === q) score = 100;
      else if (idLow.startsWith(q) || nameLow.startsWith(q)) score = 70;
      else if (idLow.includes(q) || nameLow.includes(q)) score = 45;
      else if (a.keywords.some((k) => k.toLowerCase().includes(q))) score = 25;
      if (score > 0) scored.push({ item: a, score });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, MAX_RENDERED_RESULTS - matchedTools.length).map((s) => s.item);
  }, [query, catFilter, activeAliases, matchedTools.length]);

  const runCommand = useCallback(
    (command: () => void) => {
      setOpen(false);
      command();
    },
    [setOpen],
  );

  return (
    <>
      {!hideTrigger && (
        <button
          onClick={() => setOpen(true)}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
          className={cn(
            "group flex min-h-11 min-w-11 sm:min-h-8 sm:min-w-0 items-center justify-center gap-2 rounded-full border border-border/70 bg-card/60 px-2.5 sm:px-3 py-1.5 text-muted-foreground transition-all duration-200 hover:border-primary/40 hover:text-foreground hover:bg-card/90",
            triggerClassName,
          )}
          title="Search Studios & Quick Modes (Cmd+K)"
          aria-label="Search Studios and Quick Modes"
        >
          <SearchLottieIcon
            isHovered={isHovered}
            isOpen={isOpen}
            className="size-4 text-muted-foreground group-hover:text-primary transition-colors"
          />
          <span className="hidden font-mono text-[10px] uppercase tracking-[0.18em] sm:inline">
            SEARCH
          </span>
        </button>
      )}

      <CommandDialog open={isOpen} onOpenChange={setOpen} shouldFilter={false}>
        <CommandInput
          value={query}
          onValueChange={setQuery}
          placeholder={`Search ${visibleTools.length} studios & ${activeAliases.length} quick-launch modes...`}
        />

        {/* Source Category Quick Chips */}
        <div className="scroll-hud flex items-center gap-1.5 overflow-x-auto border-b border-border/60 bg-card/50 px-3 py-2">
          <button
            type="button"
            onClick={() => setCatFilter("all")}
            className={cn(
              "shrink-0 rounded-full px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider transition-colors",
              catFilter === "all"
                ? "bg-primary text-primary-foreground font-bold"
                : "bg-background/60 text-muted-foreground hover:text-foreground",
            )}
          >
            All ({activeAliases.length})
          </button>
          {availableSourceCats.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCatFilter(cat)}
              className={cn(
                "shrink-0 rounded-full px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider transition-colors",
                catFilter === cat
                  ? "bg-primary text-primary-foreground font-bold"
                  : "bg-background/60 text-muted-foreground hover:text-foreground",
              )}
            >
              {OPENJELLYKIT_CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>

        <CommandList>
          {matchedTools.length === 0 && matchedAliases.length === 0 && (
            <CommandEmpty>No matching studios or quick-launch modes found.</CommandEmpty>
          )}

          {!query.trim() && recents.length > 0 && catFilter === "all" && (
            <CommandGroup heading="Recent Activity">
              {recents.slice(0, 4).map((r) => {
                const tool = toolById.get(r.toolId);
                if (!tool) return null;
                return (
                  <CommandItem
                    key={`recent-${r.toolId}-${r.subMode ?? ""}`}
                    value={`recent-${r.toolId}-${r.subMode ?? ""}`}
                    onSelect={() =>
                      runCommand(() => navigate(r.aliasId || r.toolId, r.subMode ? { subMode: r.subMode } : undefined))
                    }
                    className="flex items-center justify-between gap-3 py-2.5 cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`grid size-8 shrink-0 place-items-center rounded-lg ${ACCENT_MAP[tool.accent] || "bg-primary/10 text-primary"}`}>
                        <tool.icon className="size-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate font-display text-xs font-semibold text-foreground">{r.label}</p>
                        <p className="truncate font-mono text-[10px] text-muted-foreground">
                          {tool.name}{r.subMode ? ` · ${formatAliasName(r.subMode)}` : ""}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
                  </CommandItem>
                );
              })}
            </CommandGroup>
          )}

          {matchedTools.length > 0 && (
            <CommandGroup heading="Workstation Studios">
              {matchedTools.map((tool) => (
                <CommandItem
                  key={tool.id}
                  value={`studio-${tool.id}`}
                  onSelect={() => runCommand(() => navigate(tool.id))}
                  className="flex items-center justify-between gap-3 py-2.5 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`grid size-8 shrink-0 place-items-center rounded-lg ${ACCENT_MAP[tool.accent] || "bg-primary/10 text-primary"}`}>
                      <tool.icon className="size-4" />
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="truncate font-display text-sm font-semibold text-foreground">
                        {tool.name}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">
                        {tool.description}
                      </span>
                    </div>
                  </div>
                  {tool.modeCount && (
                    <span className="shrink-0 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 font-mono text-[9px] font-bold text-primary">
                      {tool.modeCount} modes
                    </span>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          )}

          {matchedAliases.length > 0 && (
            <CommandGroup heading={`Quick-Launch Modes (${activeAliases.length} live of ${SUB_TOOL_ALIASES.length})`}>
              {matchedAliases.map((alias) => {
                const parent = toolById.get(alias.targetToolId);
                const Icon = parent?.icon ?? Sparkles;
                return (
                  <CommandItem
                    key={alias.id}
                    value={`alias-${alias.id}`}
                    onSelect={() => runCommand(() => navigate(alias.id))}
                    className="flex items-center justify-between gap-2 py-2 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`grid size-7 shrink-0 place-items-center rounded-md ${parent ? ACCENT_MAP[parent.accent] || "bg-primary/10 text-primary" : "bg-primary/10 text-primary"}`}>
                        <Icon className="size-3.5" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate font-mono text-xs font-semibold text-foreground">
                          {alias.name}
                        </p>
                        <p className="truncate font-mono text-[10px] text-muted-foreground">
                          {parent?.name ?? alias.targetToolId}
                          {alias.initialMode !== "default" ? ` · ${formatAliasName(alias.initialMode)}` : ""}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {alias.requiresOnDemandPack && (
                        <span className="inline-flex items-center gap-1 rounded border border-cyan-400/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[8.5px] uppercase text-cyan-300">
                          <Cpu className="size-2.5" />
                          Pack
                        </span>
                      )}
                      <span className="rounded border border-border/60 bg-background/60 px-1.5 py-0.5 font-mono text-[8.5px] uppercase text-muted-foreground">
                        {OPENJELLYKIT_CATEGORY_LABELS[alias.sourceCategory]}
                      </span>
                    </div>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          )}
        </CommandList>
      </CommandDialog>
    </>
  );
}
