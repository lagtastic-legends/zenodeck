import type { MetadataRoute } from "next";
import { canonicalUrl } from "@/config/site";
import { TOOL_REGISTRY, isToolSupported } from "@/lib/tools/registry";
import {
  ALL_OPENJELLYKIT_CATEGORIES,
  getAllIndexableToolSlugs,
} from "@/lib/seo/tool-seo-content";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const primarySet = new Set(TOOL_REGISTRY.filter(isToolSupported).map((t) => t.id));

  const coreEntries: MetadataRoute.Sitemap = [
    { url: canonicalUrl("/"), lastModified: now, changeFrequency: "daily", priority: 1.0 },
    { url: canonicalUrl("/tools/"), lastModified: now, changeFrequency: "daily", priority: 0.95 },
    { url: canonicalUrl("/privacy/"), lastModified: now, changeFrequency: "monthly", priority: 0.4 },
    { url: canonicalUrl("/terms/"), lastModified: now, changeFrequency: "monthly", priority: 0.4 },
  ];

  const categoryEntries: MetadataRoute.Sitemap = ALL_OPENJELLYKIT_CATEGORIES.map((cat) => ({
    url: canonicalUrl(`/category/${cat}/`),
    lastModified: now,
    changeFrequency: "weekly",
    priority: 0.9,
  }));

  const toolEntries: MetadataRoute.Sitemap = getAllIndexableToolSlugs().map((slug) => ({
    url: canonicalUrl(`/tools/${slug}/`),
    lastModified: now,
    changeFrequency: "weekly",
    priority: primarySet.has(slug) ? 0.85 : 0.8,
  }));

  return [...coreEntries, ...categoryEntries, ...toolEntries];
}
