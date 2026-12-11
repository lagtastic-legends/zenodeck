"use client";

import { useState } from "react";
import { Megaphone, Sparkles, SearchCheck, Copy } from "lucide-react";
import { StudioFrame } from "@/components/tools/studio-frame";
import type { StudioModeOption } from "@/components/tools/studio-mode-bar";
import { ParamSelect, ParamSlider } from "@/components/audio/param-controls";
import { useStudioMode, reportStudioTelemetry } from "@/hooks/useStudioMode";
import { setClipboardText } from "@/lib/clipboard";
import {
  analyzeHeadline,
  analyzeKeywordDensity,
  generateJsonLdSchema,
  generateRobotsTxt,
  generateSeoMetaHtml,
  generateSitemapXml,
  splitThreadPosts,
  stripFancyUnicodeToPlain,
  stylizeUnicodeText,
  type SocialTextStyle,
} from "@/lib/social/social-seo-engine";

type SocialMode = "writing" | "stylizer" | "seo";
const VALID_MODES: readonly SocialMode[] = ["writing", "stylizer", "seo"];

const MODE_OPTIONS: StudioModeOption<SocialMode>[] = [
  { id: "writing", label: "Headline, Threads & Density", icon: Megaphone, description: "Headline score grader, social thread chunker & SEO keyword density." },
  { id: "stylizer", label: "Unicode Font Stylizer", icon: Sparkles, description: "Bold, italic, script, bubble, small-caps, strikethrough & flip converters." },
  { id: "seo", label: "SERP, OG Tags & Sitemap", icon: SearchCheck, description: "Live Google SERP snippet preview, Meta/OG HTML, JSON-LD, robots.txt & sitemap.xml." },
];

const STYLES: { id: SocialTextStyle; label: string }[] = [
  { id: "bold", label: "Bold Sans" },
  { id: "italic", label: "Italic Sans" },
  { id: "script", label: "Cursive Script" },
  { id: "bubble", label: "Bubble Circled" },
  { id: "smallcaps", label: "Small Caps" },
  { id: "strikethrough", label: "Strikethrough" },
  { id: "upsidedown", label: "Upside Down" },
];

export function SocialSeoStudio() {
  const [mode, setMode] = useStudioMode<SocialMode>(VALID_MODES, "writing");
  const [headline, setHeadline] = useState("7 Proven Ways to Run Local Privacy Tools Without Server Uploads");
  const [postBody, setPostBody] = useState(
    "Privacy-first web apps can execute PDF merging, lossless imaging, JSON formatting, cryptography, and financial modeling right in your browser memory with zero telemetry or backend storage.",
  );
  const [threadMax, setThreadMax] = useState(140);
  const [fancyInput, setFancyInput] = useState("ZenoDeck Local Studio");

  // SEO
  const [seoTitle, setSeoTitle] = useState("ZenoDeck — 845+ Offline Local Privacy Tools");
  const [seoDesc, setSeoDesc] = useState("Run local WebAssembly & TypeScript studios for PDF, Audio, Video, Code, Security, Design and Finance privately.");
  const [seoUrl, setSeoUrl] = useState("https://zenodeck.local/");
  const [seoDocKind, setSeoDocKind] = useState<"meta" | "jsonld" | "robots" | "sitemap">("meta");

  const headlineStats = analyzeHeadline(headline);
  const density = analyzeKeywordDensity(`${headline} ${postBody}`, 6);
  const threadPosts = splitThreadPosts(postBody, threadMax);

  const seoArtifact =
    seoDocKind === "meta"
      ? generateSeoMetaHtml({ title: seoTitle, description: seoDesc, url: seoUrl, siteName: "ZenoDeck" })
      : seoDocKind === "jsonld"
        ? generateJsonLdSchema({ type: "WebApplication", name: seoTitle, url: seoUrl, description: seoDesc })
        : seoDocKind === "robots"
          ? generateRobotsTxt({ allowAll: true, sitemapUrl: `${seoUrl.replace(/\/$/, "")}/sitemap.xml` })
          : generateSitemapXml([seoUrl, `${seoUrl.replace(/\/$/, "")}/tools`]);

  const copyOut = (text: string, label: string) => {
    setClipboardText(text);
    reportStudioTelemetry({ toolId: "social-seo-studio", mode, status: "done" }, `Copied ${label}`);
  };

  return (
    <StudioFrame
      archetype="dual-pane"
      modes={MODE_OPTIONS}
      activeMode={mode}
      onChangeMode={setMode}
      engineLabel="Unicode Map & Technical SEO Markup Engine"
    >
      {mode === "writing" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            <label className="text-xs font-semibold text-slate-400">
              Headline / Email Subject
              <input
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-white/10 bg-black/50 px-3 text-base text-white sm:text-xs"
              />
            </label>
            <div className="rounded-xl border border-white/10 bg-black/40 p-3 font-mono text-xs text-slate-200 space-y-1">
              <div>Score: <span className="text-emerald-300 font-bold">{headlineStats.score}/100</span> · {headlineStats.wordCount} words · {headlineStats.charCount} chars</div>
              <div className="text-slate-400">{headlineStats.serpTitleFit} · Power hits: {headlineStats.powerWords.join(", ") || "none"}</div>
            </div>
            <label className="block text-xs font-semibold text-slate-400">
              Post / Thread Draft
              <textarea
                value={postBody}
                onChange={(e) => setPostBody(e.target.value)}
                rows={6}
                className="mt-1 w-full rounded-xl border border-white/10 bg-black/50 p-3 text-base text-white sm:text-xs"
              />
            </label>
            <ParamSlider label="Thread Split Limit" value={threadMax} min={60} max={500} display={(v) => `${v} chars`} onChange={setThreadMax} />
          </div>

          <div className="space-y-3">
            <div className="rounded-xl border border-white/10 bg-black/40 p-3 text-xs">
              <div className="mb-2 font-semibold text-slate-300">Keyword Density ({density.totalWords} filtered terms)</div>
              <div className="flex flex-wrap gap-1.5">
                {density.topKeywords.map((k) => (
                  <span key={k.keyword} className="rounded-lg bg-violet-500/15 px-2 py-1 font-mono text-violet-200">
                    {k.keyword}: {k.densityPct}%
                  </span>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-400">Split Thread ({threadPosts.length} posts)</div>
              {threadPosts.map((p, idx) => (
                <div key={idx} className="rounded-xl border border-white/10 bg-black/40 p-3 text-xs text-slate-200">
                  {p}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {mode === "stylizer" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={fancyInput}
              onChange={(e) => setFancyInput(e.target.value)}
              className="min-h-[44px] flex-1 rounded-xl border border-white/10 bg-black/50 px-3 text-base text-white sm:text-xs"
            />
            <button
              type="button"
              onClick={() => setFancyInput(stripFancyUnicodeToPlain(fancyInput))}
              className="min-h-[44px] rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-xs text-slate-200"
            >
              Normalize → Plain
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {STYLES.map((st) => {
              const out = stylizeUnicodeText(fancyInput, st.id);
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => copyOut(out, st.label)}
                  className="flex min-h-[56px] items-center justify-between rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-left hover:border-violet-400/50"
                >
                  <div className="min-w-0 pr-3">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{st.label}</div>
                    <div className="truncate text-sm text-white">{out}</div>
                  </div>
                  <Copy className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {mode === "seo" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            <input type="text" value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} placeholder="Page Title" className="min-h-[44px] w-full rounded-xl border border-white/10 bg-black/50 px-3 text-base text-white sm:text-xs" />
            <input type="text" value={seoUrl} onChange={(e) => setSeoUrl(e.target.value)} placeholder="Canonical URL" className="min-h-[44px] w-full rounded-xl border border-white/10 bg-black/50 px-3 font-mono text-base text-white sm:text-xs" />
            <textarea value={seoDesc} onChange={(e) => setSeoDesc(e.target.value)} rows={3} placeholder="Meta Description" className="w-full rounded-xl border border-white/10 bg-black/50 p-3 text-base text-white sm:text-xs" />
            <ParamSelect
              label="Generated Artifact"
              value={seoDocKind}
              onChange={(v) => setSeoDocKind(v as typeof seoDocKind)}
              options={[
                { value: "meta", label: "OpenGraph & Meta HTML" },
                { value: "jsonld", label: "Schema.org JSON-LD" },
                { value: "robots", label: "robots.txt" },
                { value: "sitemap", label: "sitemap.xml" },
              ]}
            />
          </div>

          <div className="space-y-3">
            <div className="rounded-xl border border-white/10 bg-[#121218] p-4">
              <div className="text-[10px] font-mono text-slate-400">{seoUrl}</div>
              <div className="text-base font-medium text-sky-400 truncate">{seoTitle}</div>
              <p className="mt-1 text-xs text-slate-300 line-clamp-2">{seoDesc}</p>
            </div>
            <div className="relative">
              <button
                type="button"
                onClick={() => copyOut(seoArtifact, seoDocKind)}
                className="mb-2 min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 text-xs font-semibold text-white"
              >
                <Copy className="h-3.5 w-3.5" /> Copy {seoDocKind.toUpperCase()}
              </button>
              <pre className="max-h-56 overflow-auto rounded-xl border border-white/10 bg-black/50 p-3 font-mono text-xs text-emerald-200">
                {seoArtifact}
              </pre>
            </div>
          </div>
        </div>
      )}
    </StudioFrame>
  );
}
