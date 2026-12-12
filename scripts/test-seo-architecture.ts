import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import sitemap from "../src/app/sitemap";
import robots from "../src/app/robots";
import { INDEXNOW_KEY, SITE_URL, canonicalUrl } from "../src/config/site";
import {
  buildBreadcrumbJsonLd,
  buildFaqJsonLd,
  buildSoftwareAppJsonLd,
  buildWebSiteJsonLd,
  serializeJsonLd,
} from "../src/lib/seo/json-ld";
import {
  ALL_OPENJELLYKIT_CATEGORIES,
  getAllIndexableToolSlugs,
  getCategorySeoInfo,
  resolveSeoToolBySlug,
} from "../src/lib/seo/tool-seo-content";

function main() {
  const root = path.resolve(__dirname, "..");

  // 1. Canonical trailing-slash consistency & Site URL
  assert.equal(canonicalUrl("/"), `${SITE_URL}/`);
  assert.equal(canonicalUrl("/tools"), `${SITE_URL}/tools/`);
  assert.equal(canonicalUrl("/tools/merge-pdf/?foo=1#bar"), `${SITE_URL}/tools/merge-pdf/`);

  // 2. Complete Sitemap coverage (>= 860 indexable canonical URLs, zero #, unique URLs)
  const sm = sitemap();
  assert.ok(sm.length >= 860, `Expected >= 860 sitemap entries, got ${sm.length}`);
  const urls = sm.map((entry) => entry.url);
  assert.equal(new Set(urls).size, urls.length, "Sitemap URLs must be 100% deduplicated");
  for (const u of urls) {
    assert.ok(!u.includes("#"), `Sitemap URL must never contain hash fragment: ${u}`);
    assert.ok(u.endsWith("/"), `Sitemap URL must preserve trailingSlash: ${u}`);
  }
  for (const cat of ALL_OPENJELLYKIT_CATEGORIES) {
    assert.ok(urls.includes(canonicalUrl(`/category/${cat}/`)), `Missing category in sitemap: ${cat}`);
  }
  assert.ok(urls.includes(canonicalUrl("/tools/merge-pdf/")), "Missing flagship tool merge-pdf in sitemap");
  assert.ok(urls.includes(canonicalUrl("/tools/json-to-typescript/")), "Missing json-to-typescript in sitemap");
  assert.ok(urls.includes(canonicalUrl("/tools/loan-calculator/")), "Missing loan-calculator in sitemap");

  // 3. Robots.txt allows crawl paths & exposes sitemap
  const r = robots();
  assert.equal(r.sitemap, `${SITE_URL}/sitemap.xml`);
  assert.ok(Array.isArray(r.rules) && r.rules.some((rule) => rule.userAgent === "Googlebot"));
  assert.ok(Array.isArray(r.rules) && r.rules.some((rule) => rule.userAgent === "Bingbot"));

  // 4. All indexable slugs resolve unique non-empty metadata titles, guides & FAQs
  const slugs = getAllIndexableToolSlugs();
  assert.ok(slugs.length >= 850, `Expected >= 850 indexable tool slugs, got ${slugs.length}`);
  const titles = new Set<string>();
  for (const slug of slugs) {
    const resolved = resolveSeoToolBySlug(slug);
    assert.ok(resolved, `Slug "${slug}" failed to resolve metadata`);
    assert.ok(resolved!.description.length >= 60, `Thin description for "${slug}"`);
    assert.ok(resolved!.faqs.length >= 3, `Expected >= 3 FAQs for "${slug}"`);
    assert.ok(resolved!.howToSteps.length >= 3, `Expected >= 3 steps for "${slug}"`);
    assert.ok(!titles.has(resolved!.title), `Duplicate <title> detected: ${resolved!.title}`);
    titles.add(resolved!.title);
  }
  for (const cat of ALL_OPENJELLYKIT_CATEGORIES) {
    const catInfo = getCategorySeoInfo(cat);
    assert.ok(catInfo.headline.length >= 20 && catInfo.faqs.length >= 2);
  }

  // 5. Schema.org JSON-LD XSS-safe serialization
  const rawJson = serializeJsonLd([
    buildWebSiteJsonLd(),
    buildSoftwareAppJsonLd({
      name: "Test <script>Tool</script>",
      description: "Test desc",
      url: canonicalUrl("/tools/merge-pdf/"),
    }),
    buildBreadcrumbJsonLd([{ name: "Home", url: canonicalUrl("/") }]),
    buildFaqJsonLd([{ question: "Q?", answer: "A" }]),
  ]);
  assert.ok(!rawJson.includes("<script>"), "JSON-LD serializer must escape '<' characters");
  const parsed = JSON.parse(rawJson);
  assert.equal(parsed[0]["@type"], "WebSite");
  assert.equal(parsed[1]["@type"], "WebApplication");

  // 6. Hero LCP check & IndexNow verification key file present
  const dashSrc = fs.readFileSync(path.join(root, "src/components/dashboard/dashboard-view.tsx"), "utf-8");
  assert.ok(!dashSrc.includes("<motion.h1"), "DashboardView hero <h1> must paint immediately (no motion initial opacity 0)");
  assert.ok(fs.existsSync(path.join(root, "public", `${INDEXNOW_KEY}.txt`)), `IndexNow verification file public/${INDEXNOW_KEY}.txt missing`);

  console.log(`✅ PASSED: SEO Architecture Verified (${sm.length} sitemap URLs, ${titles.size} unique tool titles, 12 category hubs, zero hash URLs)`);
}

main();
