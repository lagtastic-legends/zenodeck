import { SITE_LEGAL_NAME, SITE_NAME, SITE_URL, canonicalUrl } from "@/config/site";

export interface BreadcrumbItem {
  name: string;
  url: string;
}

export interface FaqEntry {
  question: string;
  answer: string;
}

/** Escapes `<` to prevent script-tag breakout inside inline JSON-LD tags. */
export function serializeJsonLd(data: Record<string, unknown> | Record<string, unknown>[]): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export function buildWebSiteJsonLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    alternateName: "ZenoDeck 845+ Offline Toolkit",
    url: canonicalUrl("/"),
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${SITE_URL}/tools/?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

export function buildOrganizationJsonLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE_LEGAL_NAME,
    url: canonicalUrl("/"),
    logo: `${SITE_URL}/logo.jpg`,
    email: "support.zenodeck@gmail.com",
    sameAs: ["https://github.com/lagtastic-legends/zenodeck"],
  };
}

export function buildSoftwareAppJsonLd(opts: {
  name: string;
  description: string;
  url: string;
  applicationCategory?: string;
  featureList?: string[];
}): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: opts.name,
    description: opts.description,
    url: opts.url,
    applicationCategory: opts.applicationCategory || "UtilitiesApplication",
    operatingSystem: "Any (Chrome, Safari, Firefox, Edge, Android, iOS PWA)",
    browserRequirements: "Requires modern WebAssembly & JavaScript browser",
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
    isAccessibleForFree: true,
    featureList: opts.featureList ?? [
      "100% client-side execution",
      "Zero server file uploads",
      "Works offline after initial load",
      "No sign-up required",
    ],
  };
}

export function buildBreadcrumbJsonLd(items: BreadcrumbItem[]): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

export function buildFaqJsonLd(faqs: FaqEntry[]): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };
}

export function buildCollectionPageJsonLd(opts: {
  name: string;
  description: string;
  url: string;
  items: { name: string; url: string }[];
}): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: opts.name,
    description: opts.description,
    url: opts.url,
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: opts.items.length,
      itemListElement: opts.items.slice(0, 60).map((it, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        name: it.name,
        url: it.url,
      })),
    },
  };
}
