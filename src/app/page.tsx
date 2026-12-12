import Link from "next/link";
import { HomeClient } from "@/components/shell/home-client";
import {
  ALL_OPENJELLYKIT_CATEGORIES,
  getCategorySeoInfo,
  getCategoryTools,
} from "@/lib/seo/tool-seo-content";

export default function Home() {
  const categories = ALL_OPENJELLYKIT_CATEGORIES.map((id) => ({
    id,
    label: getCategorySeoInfo(id).label,
    count: getCategoryTools(id).length,
  }));

  const flagshipLinks = [
    { slug: "merge-pdf", label: "Merge PDF" },
    { slug: "compress-pdf", label: "Compress PDF" },
    { slug: "image-compressor", label: "Lossless Image Compressor" },
    { slug: "video-compressor", label: "4K Video Compressor" },
    { slug: "8d-audio", label: "8D Audio Studio" },
    { slug: "json-to-typescript", label: "JSON to TypeScript" },
    { slug: "regex-tester", label: "Regex Tester" },
    { slug: "hash-generator", label: "SHA-256 & BLAKE3 Hash" },
    { slug: "contrast-checker", label: "WCAG Contrast Checker" },
    { slug: "svg-optimizer", label: "SVGO SVG Optimizer" },
    { slug: "loan-calculator", label: "Loan & EMI Calculator" },
    { slug: "sitemap-xml-generator", label: "Sitemap XML Generator" },
  ];

  const homeSeoDirectory = (
    <section
      aria-label="Browse All 12 ZenoDeck Tool Categories"
      className="mx-auto mt-10 w-full max-w-6xl space-y-5 rounded-2xl border border-border/60 bg-card/30 p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-sm sm:text-base font-bold uppercase tracking-wider text-foreground">
          Browse All 845+ Offline Tools by Category
        </h2>
        <Link href="/tools/" className="font-mono text-xs text-primary hover:underline">
          View Full 845-Tool Index →
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        {categories.map((cat) => (
          <Link
            key={cat.id}
            href={`/category/${cat.id}/`}
            className="flex items-center justify-between rounded-xl border border-border/60 bg-background/50 px-3 py-2 font-mono text-[11px] text-foreground hover:border-primary/50 hover:text-primary transition-colors"
          >
            <span className="truncate">{cat.label}</span>
            <span className="ml-2 text-primary font-semibold">{cat.count}</span>
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 border-t border-border/50 pt-4">
        {flagshipLinks.map((f) => (
          <Link
            key={f.slug}
            href={`/tools/${f.slug}/`}
            className="rounded-lg border border-border/50 bg-background/40 px-2.5 py-1 font-mono text-[10px] text-muted-foreground hover:border-primary/40 hover:text-foreground transition-colors"
          >
            {f.label}
          </Link>
        ))}
      </div>
    </section>
  );

  return <HomeClient seoSlot={homeSeoDirectory} />;
}
