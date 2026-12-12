/**
 * Centralized Site, Canonical URL, Verification & Search Discovery Config
 * =====================================================================
 * Set NEXT_PUBLIC_SITE_URL in Vercel / .env when migrating to a custom root domain.
 */

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://omni-tool-two.vercel.app"
).replace(/\/+$/, "");

export const SITE_NAME = "ZenoDeck";
export const SITE_LEGAL_NAME = "ZenoDeck Labs, Inc.";
export const SITE_TAGLINE =
  "845+ Free Offline Privacy Tools Across 60 Client-Side Studios";
export const SITE_DESCRIPTION =
  "Run 845+ free online tools 100% locally in your browser with zero file uploads. PDF editor, video & audio converter, FFmpeg WASM, lossless image compressor, JSON/SQL/Regex dev suite, AES-256-GCM cryptography, SVG/CSS studio, financial calculators & technical SEO workbench.";

export const TWITTER_HANDLE = "@zenodeck";

export const SITE_VERIFICATION = {
  google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || undefined,
  bing: process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION || undefined,
  yandex: process.env.NEXT_PUBLIC_YANDEX_VERIFICATION || undefined,
};

export const INDEXNOW_KEY =
  process.env.INDEXNOW_KEY || "zenodeck845tools00indexnowkey2026";

/** Produces canonical trailing-slash URLs aligned with `trailingSlash: true` in next.config.ts. */
export function canonicalUrl(routePath: string): string {
  const clean = routePath.startsWith("/") ? routePath : `/${routePath}`;
  if (clean === "/") return `${SITE_URL}/`;
  const noQuery = clean.split("?")[0].split("#")[0];
  return noQuery.endsWith("/") ? `${SITE_URL}${noQuery}` : `${SITE_URL}${noQuery}/`;
}
