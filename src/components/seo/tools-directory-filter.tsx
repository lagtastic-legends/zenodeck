"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Search } from "lucide-react";

export interface DirectoryToolItem {
  id: string;
  name: string;
  description: string;
  category: string;
}

export function ToolsDirectoryClient({
  categories,
  toolsByCategory,
  footerBanner,
}: {
  categories: { id: string; label: string; headline: string; count: number }[];
  toolsByCategory: Record<string, DirectoryToolItem[]>;
  footerBanner?: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const cleanQ = query.trim().toLowerCase();

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter all 845 local tools (e.g. merge pdf, json, crc32, emi)..."
            aria-label="Filter all 845 local tools"
            className="min-h-[44px] w-full rounded-xl border border-border/80 bg-card/70 pl-10 pr-4 font-mono text-base sm:text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {categories.map((c) => (
            <Link
              key={c.id}
              href={`/category/${c.id}/`}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-border/70 bg-card/60 px-3 py-1 font-mono text-[11px] text-muted-foreground hover:border-primary/50 hover:text-foreground transition-colors"
            >
              <span>{c.label}</span>
              <span className="text-primary font-semibold">{c.count}</span>
            </Link>
          ))}
        </div>
      </div>

      {categories.map((cat) => {
        const list = (toolsByCategory[cat.id] ?? []).filter(
          (t) =>
            !cleanQ ||
            t.name.toLowerCase().includes(cleanQ) ||
            t.id.includes(cleanQ) ||
            t.description.toLowerCase().includes(cleanQ),
        );
        if (list.length === 0) return null;

        return (
          <section key={cat.id} id={`cat-${cat.id}`} className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border/60 pb-2">
              <h2 className="font-display text-lg sm:text-xl font-bold text-foreground">
                <Link href={`/category/${cat.id}/`} className="hover:text-primary transition-colors">
                  {cat.label} ({list.length})
                </Link>
              </h2>
              <span className="font-mono text-[11px] text-muted-foreground">{cat.headline}</span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {list.map((tool) => (
                <Link
                  key={tool.id}
                  href={`/tools/${tool.id}/`}
                  className="group rounded-xl border border-border/60 bg-card/50 p-3 hover:border-primary/50 hover:bg-card/90 transition-colors"
                >
                  <div className="font-mono text-xs font-semibold text-foreground group-hover:text-primary truncate">
                    {tool.name}
                  </div>
                  <p className="mt-1 font-mono text-[10px] text-muted-foreground line-clamp-2">
                    {tool.description}
                  </p>
                </Link>
              ))}
            </div>
          </section>
        );
      })}

      {footerBanner}
    </div>
  );
}
