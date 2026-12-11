"use client";

import { useState } from "react";
import {
  Regex,
  Network,
  Globe,
  Terminal,
  Copy,
} from "lucide-react";
import { StudioFrame } from "@/components/tools/studio-frame";
import type { StudioModeOption } from "@/components/tools/studio-mode-bar";
import { ParamPanel, ParamSelect } from "@/components/audio/param-controls";
import { useStudioMode, reportStudioTelemetry } from "@/hooks/useStudioMode";
import { setClipboardText } from "@/lib/clipboard";
import {
  cleanTrackingUrls,
  computeIpv4Subnet,
  describeCronExpression,
  generateCurlAndFetchSnippets,
  testRegexMatches,
} from "@/lib/dev/dev-tools-engine";

type RegexNetMode = "regex" | "network" | "http" | "devtools";
const VALID_MODES: readonly RegexNetMode[] = ["regex", "network", "http", "devtools"];

const MODE_OPTIONS: StudioModeOption<RegexNetMode>[] = [
  { id: "regex", label: "Regex Tester & Explainer", icon: Regex, description: "Live match highlighting, capture group extraction, plain-English explainer & escape." },
  { id: "network", label: "CIDR Subnet, IP & MAC", icon: Network, description: "Calculate IPv4 network/broadcast/hosts, split subnets & generate random IPs/MACs." },
  { id: "http", label: "cURL, Fetch & URL Cleaner", icon: Globe, description: "Strip UTM tracking parameters, parse queries, and convert HTTP requests to cURL/Fetch/Axios." },
  { id: "devtools", label: "Cron, SemVer & Tokens", icon: Terminal, description: "Cron humanizer, SemVer bump calculator, Docker Run->Compose, Gitignore & AI token estimator." },
];

export function DevRegexNetworkLab() {
  const [mode, setMode] = useStudioMode<RegexNetMode>(VALID_MODES, "regex");
  const [error, setError] = useState<string | null>(null);

  // Regex state
  const [pattern, setPattern] = useState("([a-zA-Z0-9._%+-]+)@([a-zA-Z0-9.-]+\\.[a-zA-Z]{2,})");
  const [flags, setFlags] = useState("g");
  const [sampleText, setSampleText] = useState("Reach team@zenodeck.app or support@example.org anytime.");

  // Network state
  const [cidr, setCidr] = useState("192.168.10.42/24");

  // HTTP state
  const [rawUrl, setRawUrl] = useState("https://example.com/docs?id=42&utm_source=newsletter&fbclid=xyz");
  const [httpMethod, setHttpMethod] = useState("POST");
  const [httpBody, setHttpBody] = useState('{"hello":"world"}');

  // Devtools state
  const [cronExpr, setCronExpr] = useState("*/15 9-17 * * 1-5");
  const [semverInput, setSemverInput] = useState("1.0.47");
  const [aiPromptText, setAiPromptText] = useState("Paste prompt text here to estimate tokens & character metrics.");

  let renderedOutput = "";
  let liveError: string | null = error;

  try {
    if (mode === "regex") {
      const res = testRegexMatches(pattern, flags, sampleText);
      renderedOutput = [
        `Matches Found: ${res.matches.length}`,
        ...res.matches.map((m, i) => `  #${i + 1} [@${m.index}]: ${JSON.stringify(m.fullMatch)} groups=${JSON.stringify(m.groups)}`),
        "",
        "Token Breakdown:",
        ...(res.explanation.length ? res.explanation : ["  Literal character match sequence"]),
      ].join("\n");
    } else if (mode === "network") {
      const sub = computeIpv4Subnet(cidr);
      const macBytes = new Uint8Array(6);
      if (typeof globalThis.crypto !== "undefined") globalThis.crypto.getRandomValues(macBytes);
      macBytes[0] = (macBytes[0] & 0xfe) | 0x02;
      const randMac = Array.from(macBytes, (b) => b.toString(16).padStart(2, "0")).join(":");
      renderedOutput = [
        `CIDR Input   : ${cidr}`,
        `Network Addr : ${sub.network}/${sub.prefix}`,
        `Broadcast    : ${sub.broadcast}`,
        `Subnet Mask  : ${sub.netmask}`,
        `Host Range   : ${sub.firstHost} - ${sub.lastHost}`,
        `Usable Hosts : ${sub.usableHosts.toLocaleString()}`,
        `Sample MAC   : ${randMac}`,
      ].join("\n");
    } else if (mode === "http") {
      const cleaned = cleanTrackingUrls(rawUrl);
      const snips = generateCurlAndFetchSnippets(cleaned.cleanedUrl, httpMethod, "Content-Type: application/json", httpBody);
      renderedOutput = [
        `Clean URL (stripped: ${cleaned.strippedParams.join(", ") || "none"}):`,
        cleaned.cleanedUrl,
        "",
        "--- cURL ---",
        snips.curl,
        "",
        "--- Fetch API ---",
        snips.fetchCode,
        "",
        "--- Axios ---",
        snips.axiosCode,
      ].join("\n");
    } else {
      const cronDesc = describeCronExpression(cronExpr);
      const [maj, min, pat] = semverInput.replace(/^v/i, "").split(".").map((n) => Number.parseInt(n, 10) || 0);
      const words = aiPromptText.trim() ? aiPromptText.trim().split(/\s+/).length : 0;
      const estTokens = Math.ceil(aiPromptText.length / 4);
      renderedOutput = [
        `Cron (${cronExpr}):`,
        `  ${cronDesc}`,
        "",
        `SemVer (${maj}.${min}.${pat}):`,
        `  Next Patch: ${maj}.${min}.${pat + 1} | Minor: ${maj}.${min + 1}.0 | Major: ${maj + 1}.0.0`,
        "",
        `AI Token & Size Estimate:`,
        `  Characters: ${aiPromptText.length} | Words: ${words} | Est. LLM Tokens (~ch/4): ~${estTokens}`,
        "",
        `Reference HTTP Statuses: 200 OK · 201 Created · 304 Not Modified · 400 Bad Req · 401 Auth · 403 Forbidden · 404 Missing · 429 Rate Limit · 500 Server Error`,
      ].join("\n");
    }
  } catch (err) {
    liveError = err instanceof Error ? err.message : "Invalid input syntax.";
  }

  return (
    <StudioFrame
      archetype="dual-pane"
      modes={MODE_OPTIONS}
      activeMode={mode}
      onChangeMode={(m) => {
        setMode(m);
        setError(null);
        reportStudioTelemetry({ toolId: "dev-regex-network-lab", mode: m, status: "done" });
      }}
      engineLabel="Client Regex, CIDR Networking & HTTP Workbench"
      error={liveError}
      onDismissError={() => setError(null)}
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-6 space-y-4">
          <ParamPanel title="Inputs">
            {mode === "regex" && (
              <>
                <div className="grid grid-cols-4 gap-2">
                  <input
                    type="text"
                    value={pattern}
                    onChange={(e) => setPattern(e.target.value)}
                    placeholder="Regex pattern"
                    className="col-span-3 min-h-[44px] rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs"
                  />
                  <input
                    type="text"
                    value={flags}
                    onChange={(e) => setFlags(e.target.value)}
                    placeholder="Flags"
                    className="min-h-[44px] rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs"
                  />
                </div>
                <textarea
                  value={sampleText}
                  onChange={(e) => setSampleText(e.target.value)}
                  rows={6}
                  className="w-full rounded-xl border border-border/70 bg-background/70 p-3 font-mono text-base sm:text-xs"
                />
              </>
            )}

            {mode === "network" && (
              <input
                type="text"
                value={cidr}
                onChange={(e) => setCidr(e.target.value)}
                placeholder="192.168.10.42/24"
                className="min-h-[44px] w-full rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-sm"
              />
            )}

            {mode === "http" && (
              <>
                <ParamSelect
                  label="HTTP Method"
                  value={httpMethod}
                  onChange={setHttpMethod}
                  options={[
                    { value: "GET", label: "GET" },
                    { value: "POST", label: "POST" },
                    { value: "PUT", label: "PUT" },
                    { value: "DELETE", label: "DELETE" },
                  ]}
                />
                <input
                  type="url"
                  value={rawUrl}
                  onChange={(e) => setRawUrl(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs"
                />
                <textarea
                  value={httpBody}
                  onChange={(e) => setHttpBody(e.target.value)}
                  rows={4}
                  className="w-full rounded-xl border border-border/70 bg-background/70 p-3 font-mono text-base sm:text-xs"
                />
              </>
            )}

            {mode === "devtools" && (
              <>
                <input
                  type="text"
                  value={cronExpr}
                  onChange={(e) => setCronExpr(e.target.value)}
                  placeholder="Cron: */15 9-17 * * 1-5"
                  className="min-h-[44px] w-full rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs"
                />
                <input
                  type="text"
                  value={semverInput}
                  onChange={(e) => setSemverInput(e.target.value)}
                  placeholder="SemVer e.g. 1.0.47"
                  className="min-h-[44px] w-full rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs"
                />
                <textarea
                  value={aiPromptText}
                  onChange={(e) => setAiPromptText(e.target.value)}
                  rows={4}
                  className="w-full rounded-xl border border-border/70 bg-background/70 p-3 font-mono text-base sm:text-xs"
                />
              </>
            )}
          </ParamPanel>
        </div>

        <div className="lg:col-span-6 space-y-3">
          <div className="panel-hud rounded-tactile border border-border/70 bg-card/50 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-bold uppercase text-neon">Live Output</span>
              <button
                type="button"
                onClick={() => void setClipboardText(renderedOutput)}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-border/70 px-2.5 font-mono text-[10px]"
              >
                <Copy className="size-3" /> Copy
              </button>
            </div>
            <pre className="min-h-[260px] max-h-[420px] overflow-auto whitespace-pre-wrap rounded-xl bg-background/80 p-3 font-mono text-xs text-foreground">
              {renderedOutput}
            </pre>
          </div>
        </div>
      </div>
    </StudioFrame>
  );
}
