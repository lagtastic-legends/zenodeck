import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, CheckCircle2, ShieldCheck } from "lucide-react";
import { canonicalUrl } from "@/config/site";
import { HomeClient } from "@/components/shell/home-client";
import {
  buildBreadcrumbJsonLd,
  buildFaqJsonLd,
  buildSoftwareAppJsonLd,
  serializeJsonLd,
} from "@/lib/seo/json-ld";
import { TOOL_REGISTRY, isToolSupported } from "@/lib/tools/registry";
import { resolveSeoToolBySlug } from "@/lib/seo/tool-seo-content";

export const dynamicParams = true;
export const revalidate = 86400;

/**
 * Pre-render all primary studios + top flagship aliases at Web build time (~70 pages),
 * while remaining aliases across all 845+ routes render via SSR + Edge ISR cache cleanly.
 */
export function generateStaticParams() {
  const primaries = TOOL_REGISTRY.filter(isToolSupported).map((t) => t.id);
  const flagshipAliases = [
    "merge-pdf",
    "split-pdf",
    "compress-pdf",
    "json-to-typescript",
    "hash-generator",
    "loan-calculator",
    "contrast-checker",
    "sitemap-xml-generator",
    "regex-tester",
    "jwt-decoder",
    "case-converter",
    "svg-optimizer",
  ];
  const unique = [...new Set([...primaries, ...flagshipAliases])];
  return unique.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const tool = resolveSeoToolBySlug(slug);
  if (!tool) {
    return { title: "Tool Not Found" };
  }
  const pageUrl = canonicalUrl(`/tools/${tool.slug}/`);

  return {
    title: tool.title,
    description: tool.description,
    keywords: tool.keywords,
    alternates: {
      canonical: `/tools/${tool.slug}/`,
    },
    openGraph: {
      title: `${tool.title} | ZenoDeck`,
      description: tool.description,
      url: pageUrl,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: `${tool.title} | ZenoDeck`,
      description: tool.description,
    },
  };
}

export default async function ToolSeoLandingPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const tool = resolveSeoToolBySlug(slug);
  if (!tool) {
    notFound();
  }

  const pageUrl = canonicalUrl(`/tools/${tool.slug}/`);
  const catUrl = canonicalUrl(`/category/${tool.sourceCategory}/`);

  const schemas = [
    buildSoftwareAppJsonLd({
      name: `${tool.name} — ZenoDeck`,
      description: tool.description,
      url: pageUrl,
      featureList: tool.howToSteps,
    }),
    buildBreadcrumbJsonLd([
      { name: "ZenoDeck Home", url: canonicalUrl("/") },
      { name: tool.categoryLabel, url: catUrl },
      { name: tool.name, url: pageUrl },
    ]),
    buildFaqJsonLd(tool.faqs),
  ];

  const seoArticle = (
    <article
      aria-label={`${tool.name} Technical Guide and FAQ`}
      className="mx-auto mt-10 w-full max-w-6xl space-y-8 border-t border-border/60 px-3 pt-10 pb-8 sm:px-6"
    >
      <header className="space-y-3">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 font-mono text-xs text-muted-foreground">
          <Link href="/" className="hover:text-foreground">
            ZenoDeck
          </Link>
          <span>/</span>
          <Link href={`/category/${tool.sourceCategory}/`} className="hover:text-foreground">
            {tool.categoryLabel}
          </Link>
          <span>/</span>
          <span className="text-foreground font-semibold">{tool.name}</span>
        </nav>

        <h1 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-foreground">
          {tool.title}
        </h1>
        <p className="max-w-3xl text-sm sm:text-base leading-relaxed text-muted-foreground">
          {tool.intro}
        </p>
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-[11px] text-emerald-300">
          <ShieldCheck className="size-3.5" /> Powered Locally by {tool.engineStack}
        </div>
      </header>

      <section className="space-y-3">
        <h2 className="font-display text-lg font-bold text-foreground">
          How to Use {tool.name} Offline
        </h2>
        <ol className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {tool.howToSteps.map((step, idx) => (
            <li
              key={idx}
              className="rounded-xl border border-border/70 bg-card/50 p-4 font-mono text-xs leading-relaxed text-muted-foreground"
            >
              <div className="mb-1.5 flex items-center gap-1.5 font-bold text-primary">
                <CheckCircle2 className="size-3.5" /> Step {idx + 1}
              </div>
              {step}
            </li>
          ))}
        </ol>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-lg font-bold text-foreground">
          {tool.name} — Frequently Asked Questions
        </h2>
        <div className="space-y-2.5">
          {tool.faqs.map((faq) => (
            <details
              key={faq.question}
              open
              className="rounded-xl border border-border/60 bg-card/40 p-4"
            >
              <summary className="cursor-pointer font-mono text-xs font-semibold text-foreground">
                {faq.question}
              </summary>
              <p className="mt-2 text-xs sm:text-sm text-muted-foreground leading-relaxed">
                {faq.answer}
              </p>
            </details>
          ))}
        </div>
      </section>

      {tool.relatedTools.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-foreground">
              Related {tool.categoryLabel} Tools
            </h2>
            <Link
              href={`/category/${tool.sourceCategory}/`}
              className="inline-flex items-center gap-1 font-mono text-xs text-primary hover:underline"
            >
              Browse All <ArrowRight className="size-3" />
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {tool.relatedTools.map((rel) => (
              <Link
                key={rel.slug}
                href={`/tools/${rel.slug}/`}
                className="rounded-xl border border-border/60 bg-card/40 px-3 py-2.5 font-mono text-xs text-foreground hover:border-primary/50 hover:text-primary transition-colors truncate"
              >
                {rel.name}
              </Link>
            ))}
          </div>
        </section>
      )}
    </article>
  );

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(schemas) }}
      />
      <HomeClient
        initialRoute={{
          view: tool.targetToolId,
          subMode: tool.initialSubMode,
          aliasId: tool.slug,
        }}
        seoSlot={seoArticle}
      />
    </>
  );
}
