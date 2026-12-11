"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Code2,
  Minimize2,
  ArrowLeftRight,
  GitCompare,
  Paintbrush,
  Copy,
  Image as ImageIcon,
} from "lucide-react";
import { StudioFrame } from "@/components/tools/studio-frame";
import type { StudioModeOption } from "@/components/tools/studio-mode-bar";
import { OutputCard } from "@/components/media/output-card";
import { ParamSelect } from "@/components/audio/param-controls";
import { useStudioMode, makeJobOutput, reportStudioTelemetry } from "@/hooks/useStudioMode";
import type { JobOutput } from "@/hooks/use-media-job";
import { setClipboardText } from "@/lib/clipboard";
import {
  calculateCssSpecificity,
  computeLineDiffReport,
  formatCodeSnippet,
  htmlToJsx,
  jsonToTypeScriptInterface,
  stripTypeScriptTypes,
  type CodeLanguage,
} from "@/lib/dev/dev-tools-engine";

type FormatterMode = "format" | "minify" | "convert" | "diff" | "css";
const VALID_MODES: readonly FormatterMode[] = ["format", "minify", "convert", "diff", "css"];

const MODE_OPTIONS: StudioModeOption<FormatterMode>[] = [
  { id: "format", label: "Beautify & Format", icon: Code2, description: "Prettify JSON, JS/TS, HTML, CSS, SQL, XML & GraphQL cleanly." },
  { id: "minify", label: "Minify Code", icon: Minimize2, description: "Strip comments and redundant whitespace across JSON, CSS, JS, HTML & SQL." },
  { id: "convert", label: "TS / JSX / JSON->TS", icon: ArrowLeftRight, description: "Generate TypeScript interfaces from JSON, HTML->JSX, or strip TS types." },
  { id: "diff", label: "Diff & Code-to-PNG", icon: GitCompare, description: "Line-by-line diff checker or export syntax-styled PNG code cards." },
  { id: "css", label: "CSS Specificity Lab", icon: Paintbrush, description: "Compute (a, b, c) selector specificity weights & live box preview." },
];

export function DevFormatterWorkbench() {
  const [mode, setMode] = useStudioMode<FormatterMode>(VALID_MODES, "format");
  const [mobilePane, setMobilePane] = useState<"input" | "output">("input");
  const [lang, setLang] = useState<CodeLanguage>("json");
  const [convertKind, setConvertKind] = useState<"json-ts" | "html-jsx" | "ts-js">("json-ts");
  const [inputA, setInputA] = useState('{\n  "project": "ZenoDeck",\n  "offline": true,\n  "tools": 845,\n  "tags": ["wasm", "privacy"]\n}');
  const [inputB, setInputB] = useState('{\n  "project": "ZenoDeck",\n  "offline": true,\n  "tools": 845,\n  "tags": ["wasm", "privacy", "local"]\n}');
  const [outputText, setOutputText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pngOutput, setPngOutput] = useState<JobOutput | null>(null);

  const clearPng = useCallback(() => {
    setPngOutput((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (pngOutput?.url) URL.revokeObjectURL(pngOutput.url);
    };
  }, [pngOutput]);

  const handleRun = () => {
    setError(null);
    clearPng();
    const t0 = performance.now();
    try {
      let res = "";
      if (mode === "format") res = formatCodeSnippet(inputA, lang, false);
      else if (mode === "minify") res = formatCodeSnippet(inputA, lang, true);
      else if (mode === "convert") {
        if (convertKind === "json-ts") res = jsonToTypeScriptInterface(inputA, "ZenoPayload");
        else if (convertKind === "html-jsx") res = htmlToJsx(inputA);
        else res = stripTypeScriptTypes(inputA);
      } else if (mode === "diff") {
        res = computeLineDiffReport(inputA, inputB).unified;
      } else {
        res = inputA
          .split(/\r?\n/)
          .filter((l) => l.trim())
          .map((sel) => {
            const sp = calculateCssSpecificity(sel);
            return `${sel.trim()}  ->  Specificity ${sp.tuple} [ID:${sp.a}, Class/Attr:${sp.b}, Tag:${sp.c}]`;
          })
          .join("\n");
      }
      setOutputText(res);
      setMobilePane("output");
      reportStudioTelemetry({
        toolId: "dev-formatter-workbench",
        mode,
        status: "done",
        durationMs: Math.round(performance.now() - t0),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Syntax error while processing snippet.");
    }
  };

  const renderCodeToPng = async () => {
    const lines = (outputText || inputA).split(/\r?\n/).slice(0, 28);
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = Math.max(360, 120 + lines.length * 28);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const g = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    g.addColorStop(0, "#1e1b4b");
    g.addColorStop(1, "#0f172a");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = "#090812";
    ctx.beginPath();
    ctx.roundRect(48, 48, canvas.width - 96, canvas.height - 96, 18);
    ctx.fill();

    ["#ef4444", "#f59e0b", "#10b981"].forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(82 + i * 22, 82, 6, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.font = "18px monospace";
    ctx.fillStyle = "#e2e8f0";
    lines.forEach((line, idx) => {
      ctx.fillText(line.slice(0, 88), 76, 132 + idx * 28);
    });
    const blob = await new Promise<Blob>((res, rej) =>
      canvas.toBlob((b) => (b ? res(b) : rej(new Error("Canvas failed"))), "image/png"),
    );
    setPngOutput(makeJobOutput("code-snippet.png", blob, "image/png"));
  };

  return (
    <StudioFrame
      archetype="dual-pane"
      modes={MODE_OPTIONS}
      activeMode={mode}
      onChangeMode={(m) => {
        setMode(m);
        setError(null);
        setOutputText("");
      }}
      engineLabel="Client Formatter, Minifier & Diff Engine"
      error={error}
      onDismissError={() => setError(null)}
    >
      {/* Controls Ribbon */}
      <div className="mb-4 flex flex-wrap items-end gap-3 rounded-tactile border border-border/60 bg-card/45 p-3.5">
        {(mode === "format" || mode === "minify") && (
          <div className="w-full sm:w-56">
            <ParamSelect
              label="Language"
              value={lang}
              onChange={(v) => setLang(v as CodeLanguage)}
              options={[
                { value: "json", label: "JSON" },
                { value: "javascript", label: "JavaScript / TypeScript" },
                { value: "html", label: "HTML" },
                { value: "css", label: "CSS / SCSS" },
                { value: "sql", label: "SQL Query" },
                { value: "xml", label: "XML" },
                { value: "graphql", label: "GraphQL" },
              ]}
            />
          </div>
        )}

        {mode === "convert" && (
          <div className="w-full sm:w-64">
            <ParamSelect
              label="Conversion Pipeline"
              value={convertKind}
              onChange={(v) => setConvertKind(v as typeof convertKind)}
              options={[
                { value: "json-ts", label: "JSON -> TypeScript Interfaces" },
                { value: "html-jsx", label: "HTML -> React JSX" },
                { value: "ts-js", label: "Strip TypeScript -> JavaScript" },
              ]}
            />
          </div>
        )}

        <div className="flex flex-wrap gap-2 ml-auto">
          <button
            type="button"
            onClick={handleRun}
            className="min-h-[44px] rounded-xl bg-gradient-to-r from-primary to-plasma px-5 font-display text-xs font-bold uppercase tracking-wider text-white shadow-tactile cursor-pointer"
          >
            {mode === "minify" ? "Minify" : mode === "diff" ? "Compare Lines" : "Run Transform"}
          </button>
          {mode === "diff" && (
            <button
              type="button"
              onClick={() => void renderCodeToPng()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-primary/40 bg-primary/15 px-3.5 font-mono text-xs font-semibold text-primary cursor-pointer"
            >
              <ImageIcon className="size-4" /> Code → PNG
            </button>
          )}
        </div>
      </div>

      {/* Mobile Dual-Pane Switcher (< lg) */}
      <div className="mb-3 grid grid-cols-2 gap-2 lg:hidden">
        <button
          type="button"
          onClick={() => setMobilePane("input")}
          className={`min-h-[44px] rounded-xl border font-mono text-xs uppercase ${
            mobilePane === "input" ? "border-primary bg-primary/20 text-foreground font-bold" : "border-border/60 text-muted-foreground"
          }`}
        >
          Input Editor
        </button>
        <button
          type="button"
          onClick={() => setMobilePane("output")}
          className={`min-h-[44px] rounded-xl border font-mono text-xs uppercase ${
            mobilePane === "output" ? "border-primary bg-primary/20 text-foreground font-bold" : "border-border/60 text-muted-foreground"
          }`}
        >
          Result Output
        </button>
      </div>

      {/* Dual Pane Workspace */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className={mobilePane === "output" ? "hidden lg:block space-y-3" : "space-y-3"}>
          <div className="panel-hud rounded-tactile border border-border/70 bg-card/50 p-3 space-y-2">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase text-muted-foreground">
              <span>{mode === "css" ? "CSS Selectors (One per line)" : mode === "diff" ? "Original Text (A)" : "Source Input"}</span>
              <button
                type="button"
                onClick={() => {
                  setInputA("");
                  setOutputText("");
                }}
                className="hover:text-foreground"
              >
                Clear
              </button>
            </div>
            <textarea
              value={inputA}
              onChange={(e) => setInputA(e.target.value)}
              rows={mode === "diff" ? 8 : 14}
              spellCheck={false}
              className="w-full rounded-xl border border-border/70 bg-background/80 p-3 font-mono text-base sm:text-xs text-foreground focus:border-primary/60 focus:outline-none"
            />
          </div>

          {mode === "diff" && (
            <div className="panel-hud rounded-tactile border border-border/70 bg-card/50 p-3 space-y-2">
              <span className="font-mono text-[10px] uppercase text-muted-foreground">Modified Text (B)</span>
              <textarea
                value={inputB}
                onChange={(e) => setInputB(e.target.value)}
                rows={8}
                spellCheck={false}
                className="w-full rounded-xl border border-border/70 bg-background/80 p-3 font-mono text-base sm:text-xs text-foreground focus:border-primary/60 focus:outline-none"
              />
            </div>
          )}
        </div>

        <div className={mobilePane === "input" ? "hidden lg:block space-y-3" : "space-y-3"}>
          <div className="panel-hud rounded-tactile border border-border/70 bg-card/50 p-3 space-y-2">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase text-muted-foreground">
              <span>Output Result</span>
              <button
                type="button"
                disabled={!outputText}
                onClick={() => void setClipboardText(outputText)}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-border/70 px-2.5 text-[10px] text-foreground disabled:opacity-40 cursor-pointer"
              >
                <Copy className="size-3" /> Copy
              </button>
            </div>
            <pre className="min-h-[320px] max-h-[460px] overflow-auto whitespace-pre-wrap rounded-xl border border-border/60 bg-background/80 p-3 font-mono text-xs text-emerald-200">
              {outputText || "// Click Run Transform to format or inspect output"}
            </pre>
          </div>
          {pngOutput && <OutputCard output={pngOutput} badge="SNIPPET PNG" onClear={clearPng} />}
        </div>
      </div>
    </StudioFrame>
  );
}
