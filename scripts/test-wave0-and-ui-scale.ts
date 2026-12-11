setTimeout(() => { console.error("TIMEOUT"); process.exit(1); }, 25000).unref();

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { TOOL_REGISTRY, SUPER_SECTORS, CATEGORY_LABELS, CATEGORY_ORDER } from "../src/lib/tools/registry";
import { SUB_TOOL_ALIASES, getActiveSubToolAliases, resolveActiveAlias } from "../src/lib/tools/sub-tool-aliases";
import { resolveInitialRouteFromLocation, resolveInitialViewFromLocation } from "../src/lib/navigation/nav-store";
import { ACCENT_STYLES } from "../src/lib/tools/accents";

function main() {
  const root = path.resolve(__dirname, "..");

  // 1. Exact 845-slug OpenJellyKit alias catalog uniqueness & integrity
  assert.equal(SUB_TOOL_ALIASES.length, 845, "SUB_TOOL_ALIASES covers all 845 OpenJellyKit tool slugs");
  const aliasIds = new Set(SUB_TOOL_ALIASES.map((a) => a.id));
  assert.equal(aliasIds.size, 845, "All 845 sub-tool alias slugs are globally unique");

  // 2. Every currently active alias across ALL 5 waves (845/845) points to an online studio in TOOL_REGISTRY
  const registryIds = new Set(TOOL_REGISTRY.map((t) => t.id));
  const activeAliases = getActiveSubToolAliases();
  assert.equal(activeAliases.length, 845, `Expected 845 live aliases across Waves 0-4, got ${activeAliases.length}`);
  for (const a of activeAliases) {
    assert.ok(registryIds.has(a.targetToolId), `Active alias "${a.id}" points to missing studio "${a.targetToolId}"`);
  }

  // 3. Wave 1-4 consolidated studios are registered & instant-boot (requiresEngine: false)
  const waveStudioIds = [
    "pdf-page-studio",
    "pdf-stamp-redact",
    "pdf-convert-ocr",
    "image-converter-batch",
    "image-darkroom-fx",
    "mockup-frame-studio",
    "archive-file-inspector",
    "media-utility-suite",
    "dev-formatter-workbench",
    "dev-regex-network-lab",
    "dev-codec-encoding-lab",
    "data-spreadsheet-studio",
    "security-crypto-vault",
    "design-color-studio",
    "css-svg-workbench",
    "text-writing-workbench",
    "markdown-docs-studio",
    "calc-math-science-deck",
    "calc-unit-time-health",
    "business-finance-suite",
    "social-seo-studio",
  ];
  for (const id of waveStudioIds) {
    const meta = TOOL_REGISTRY.find((t) => t.id === id);
    assert.ok(meta, `TOOL_REGISTRY registers studio "${id}"`);
    assert.equal(meta!.status, "online");
    assert.equal(meta!.requiresEngine, false, `Studio "${id}" boots instantaneously (requiresEngine: false)`);
  }

  // 4. Route & deep-link resolver backwards-compatibility + Wave 0-4 alias mode resolution
  assert.equal(resolveInitialViewFromLocation("?tool=image-compressor", ""), "image-compressor");
  assert.equal(resolveInitialViewFromLocation("?tool=video-editor", ""), "video-converter");
  assert.equal(resolveInitialViewFromLocation("?tool=../../etc/passwd", ""), "dashboard");

  const mergeRoute = resolveInitialRouteFromLocation("", "#merge-pdf");
  assert.equal(mergeRoute.view, "pdf-page-studio");
  assert.equal(mergeRoute.subMode, "merge");
  assert.equal(mergeRoute.aliasId, "merge-pdf");

  const apkRoute = resolveInitialRouteFromLocation("?tool=apk-inspector", "");
  assert.equal(apkRoute.view, "archive-file-inspector");
  assert.equal(apkRoute.subMode, "inspect");
  assert.ok(resolveActiveAlias("subtitle-converter")?.targetToolId === "media-utility-suite");
  assert.equal(resolveInitialRouteFromLocation("", "#json-to-typescript").view, "dev-formatter-workbench");
  assert.equal(resolveInitialRouteFromLocation("", "#contrast-checker").view, "design-color-studio");
  assert.equal(resolveInitialRouteFromLocation("", "#loan-calculator").view, "business-finance-suite");
  assert.equal(resolveInitialRouteFromLocation("", "#sitemap-xml-generator").view, "social-seo-studio");

  // 5. Sector taxonomy & SearchPalette ACCENT_MAP parity
  for (const cat of CATEGORY_ORDER) {
    assert.ok(CATEGORY_LABELS[cat], `CATEGORY_LABELS defines "${cat}"`);
    assert.ok(
      SUPER_SECTORS.some((s) => s.sectorId !== "all" && s.categories.includes(cat)),
      `Category "${cat}" belongs to a super-sector`,
    );
  }
  const paletteSrc = fs.readFileSync(path.join(root, "src/components/shell/search-palette.tsx"), "utf8");
  for (const accentKey of Object.keys(ACCENT_STYLES)) {
    assert.ok(paletteSrc.includes(`${accentKey}:`), `SearchPalette ACCENT_MAP supports "${accentKey}"`);
  }

  // 6. StudioFrame + StudioModeBar + SearchPalette scale guardrails
  const modeBarSrc = fs.readFileSync(path.join(root, "src/components/tools/studio-mode-bar.tsx"), "utf8");
  assert.ok(modeBarSrc.includes('role="tablist"') && modeBarSrc.includes('role="tab"'), "StudioModeBar uses accessible tablist semantics");
  assert.ok(modeBarSrc.includes("min-h-[44px]"), "StudioModeBar enforces 44px mobile touch targets");
  assert.ok(paletteSrc.includes("MAX_RENDERED_RESULTS = 40"), "SearchPalette enforces capped 40-item rendered list");

  console.log(`✅ PASSED: Wave 0 Routing, UI/UX Scale & 845-Slug Parity (${activeAliases.length} active / 845 total aliases)`);
}

main();
