import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { canonicalUrl } from "@/config/site";
import {
  buildBreadcrumbJsonLd,
  buildCollectionPageJsonLd,
  serializeJsonLd,
} from "@/lib/seo/json-ld";
import {
  ALL_OPENJELLYKIT_CATEGORIES,
  getCategorySeoInfo,
  getCategoryTools,
} from "@/lib/seo/tool-seo-content";
import {
  ToolsDirectoryClient,
  type DirectoryToolItem,
} from "@/components/seo/tools-directory-filter";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "All 845+ Free Offline Tools Directory",
  description:
    "Browse all 845+ privacy-first ZenoDeck client-side tools across PDF, Video, Audio, Images, Developer, Spreadsheets, Cryptography, Design, Text, Calculators, Business & SEO.",
  alternates: {
    canonical: "/tools/",
  },
  openGraph: {
    title: "All 845+ Free Offline Tools Directory | ZenoDeck",
    description:
      "Every ZenoDeck tool organized cleanly by category. Zero uploads, zero servers, runs in browser WebAssembly & pure TypeScript.",
    url: canonicalUrl("/tools/"),
  },
};

export default function AllToolsDirectoryPage() {
  const categories = ALL_OPENJELLYKIT_CATEGORIES.map((id) => {
    const info = getCategorySeoInfo(id);
    const items = getCategoryTools(id);
    return { id, label: info.label, headline: info.headline, count: items.length };
  });

  const toolsByCategory: Record<string, DirectoryToolItem[]> = {};
  const schemaItems: { name: string; url: string }[] = [];

  for (const cat of ALL_OPENJELLYKIT_CATEGORIES) {
    const items = getCategoryTools(cat);
    toolsByCategory[cat] = items.map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      category: t.sourceCategory,
    }));
    for (const it of items.slice(0, 5)) {
      schemaItems.push({ name: it.name, url: canonicalUrl(`/tools/${it.id}/`) });
    }
  }

  const breadcrumbs = buildBreadcrumbJsonLd([
    { name: "ZenoDeck Home", url: canonicalUrl("/") },
    { name: "All Tools Directory", url: canonicalUrl("/tools/") },
  ]);

  const collectionSchema = buildCollectionPageJsonLd({
    name: "ZenoDeck 845+ Local Privacy Tools Directory",
    description:
      "Complete HTML catalog of all 845+ zero-upload utilities powered by WebAssembly and pure TypeScript.",
    url: canonicalUrl("/tools/"),
    items: schemaItems,
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14 space-y-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd([breadcrumbs, collectionSchema]) }}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-border/70 bg-card/60 px-3.5 font-mono text-xs text-muted-foreground hover:border-primary/40 hover:text-foreground transition-colors"
        >
          <ArrowLeft className="size-3.5" /> Open Interactive ZenoDeck Hub
        </Link>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-[11px] font-semibold text-emerald-300">
          <ShieldCheck className="size-3.5" /> 100% On-Device · Zero Server Uploads
        </span>
      </div>

      <header className="space-y-3 border-b border-border/60 pb-6">
        <h1 className="font-display text-3xl sm:text-4xl font-black tracking-tight text-foreground">
          All 845+ Free Offline Tools
        </h1>
        <p className="max-w-3xl font-sans text-sm sm:text-base text-muted-foreground leading-relaxed">
          Every utility below executes directly inside your browser or Capacitor APK without
          uploading raw media, documents, code, or keys to external servers. Select any tool to
          launch its instant workspace.
        </p>
      </header>

      <ToolsDirectoryClient categories={categories} toolsByCategory={toolsByCategory} />
    </div>
  );
}
