import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Layers, ShieldCheck } from "lucide-react";
import { canonicalUrl } from "@/config/site";
import {
  buildBreadcrumbJsonLd,
  buildCollectionPageJsonLd,
  buildFaqJsonLd,
  serializeJsonLd,
} from "@/lib/seo/json-ld";
import {
  ALL_OPENJELLYKIT_CATEGORIES,
  getCategorySeoInfo,
  getCategoryTools,
} from "@/lib/seo/tool-seo-content";
import type { OpenJellyKitCategory } from "@/types/omni";

export function generateStaticParams() {
  return ALL_OPENJELLYKIT_CATEGORIES.map((category) => ({ category }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>;
}): Promise<Metadata> {
  const { category } = await params;
  const key = category.toLowerCase() as OpenJellyKitCategory;
  if (!ALL_OPENJELLYKIT_CATEGORIES.includes(key)) {
    return { title: "Category Not Found" };
  }
  const info = getCategorySeoInfo(key);
  const url = canonicalUrl(`/category/${key}/`);

  return {
    title: `${info.label} Tools — ${info.headline}`,
    description: info.description,
    keywords: info.keywords,
    alternates: {
      canonical: `/category/${key}/`,
    },
    openGraph: {
      title: `${info.label} Tools | ZenoDeck`,
      description: info.description,
      url,
      type: "website",
    },
  };
}

export default async function CategoryPillarPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  const key = category.toLowerCase() as OpenJellyKitCategory;
  if (!ALL_OPENJELLYKIT_CATEGORIES.includes(key)) {
    notFound();
  }

  const info = getCategorySeoInfo(key);
  const tools = getCategoryTools(key);
  const catUrl = canonicalUrl(`/category/${key}/`);

  const schemas = [
    buildBreadcrumbJsonLd([
      { name: "ZenoDeck Home", url: canonicalUrl("/") },
      { name: "Tools Directory", url: canonicalUrl("/tools/") },
      { name: info.label, url: catUrl },
    ]),
    buildCollectionPageJsonLd({
      name: `${info.label} Tools (${tools.length})`,
      description: info.description,
      url: catUrl,
      items: tools.map((t) => ({ name: t.name, url: canonicalUrl(`/tools/${t.id}/`) })),
    }),
    buildFaqJsonLd(info.faqs),
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14 space-y-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(schemas) }}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-border/70 bg-card/60 px-3 font-mono text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" /> Home
          </Link>
          <Link
            href="/tools/"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-border/70 bg-card/60 px-3 font-mono text-xs text-muted-foreground hover:text-foreground"
          >
            <Layers className="size-3.5" /> All 845 Tools
          </Link>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-[11px] text-emerald-300">
          <ShieldCheck className="size-3.5" /> {info.engineStack}
        </span>
      </div>

      <header className="space-y-3 border-b border-border/60 pb-6">
        <div className="font-mono text-xs uppercase tracking-[0.2em] text-primary">
          {info.label} Category Hub · {tools.length} On-Device Modes
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-black tracking-tight text-foreground">
          {info.headline}
        </h1>
        <p className="max-w-3xl text-sm sm:text-base text-muted-foreground leading-relaxed">
          {info.description}
        </p>
      </header>

      <section aria-label={`${info.label} Tools Grid`} className="space-y-4">
        <h2 className="font-display text-xl font-bold text-foreground">
          Available {info.label} Tools ({tools.length})
        </h2>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((t) => (
            <Link
              key={t.id}
              href={`/tools/${t.id}/`}
              className="group rounded-xl border border-border/70 bg-card/50 p-4 hover:border-primary/50 hover:bg-card/90 transition-colors"
            >
              <div className="font-mono text-xs font-semibold text-foreground group-hover:text-primary">
                {t.name}
              </div>
              <p className="mt-1 font-mono text-[11px] text-muted-foreground line-clamp-2">
                {t.description}
              </p>
            </Link>
          ))}
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-border/70 bg-card/40 p-6">
        <h2 className="font-display text-lg font-bold text-foreground">
          Frequently Asked Questions — {info.label}
        </h2>
        <div className="space-y-3">
          {info.faqs.map((faq) => (
            <details key={faq.question} className="rounded-xl border border-border/60 bg-background/50 p-4" open>
              <summary className="cursor-pointer font-mono text-xs font-semibold text-foreground">
                {faq.question}
              </summary>
              <p className="mt-2 font-sans text-xs sm:text-sm text-muted-foreground leading-relaxed">
                {faq.answer}
              </p>
            </details>
          ))}
        </div>
      </section>

      <nav aria-label="Other ZenoDeck Categories" className="space-y-2 border-t border-border/60 pt-6">
        <div className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
          Explore All 12 Categories
        </div>
        <div className="flex flex-wrap gap-2">
          {ALL_OPENJELLYKIT_CATEGORIES.map((c) => {
            const meta = getCategorySeoInfo(c);
            return (
              <Link
                key={c}
                href={`/category/${c}/`}
                className={`rounded-full border px-3 py-1.5 font-mono text-xs transition-colors ${
                  c === key
                    ? "border-primary bg-primary/15 text-primary font-semibold"
                    : "border-border/70 bg-card/50 text-muted-foreground hover:text-foreground"
                }`}
              >
                {meta.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
