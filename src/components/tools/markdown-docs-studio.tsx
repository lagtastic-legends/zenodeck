"use client";

import { useState, useEffect, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import Papa from "papaparse";
import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";
import { FileEdit, ArrowLeftRight, Mail, Copy, ListTree } from "lucide-react";
import { StudioFrame } from "@/components/tools/studio-frame";
import type { StudioModeOption } from "@/components/tools/studio-mode-bar";
import { DropZone } from "@/components/media/drop-zone";
import { OutputCard } from "@/components/media/output-card";
import { useStudioMode, makeJobOutput, reportStudioTelemetry } from "@/hooks/useStudioMode";
import type { JobOutput } from "@/hooks/use-media-job";
import { setClipboardText } from "@/lib/clipboard";
import {
  htmlToMarkdownBasic,
  markdownGenerateToc,
  runMailMergeTemplate,
} from "@/lib/text/text-writing-engine";

type MdMode = "editor" | "convert" | "mailmerge";
const VALID_MODES: readonly MdMode[] = ["editor", "convert", "mailmerge"];

const MODE_OPTIONS: StudioModeOption<MdMode>[] = [
  { id: "editor", label: "Markdown Preview & TOC", icon: FileEdit, description: "Live split-pane Markdown previewer, Table of Contents & link extractor." },
  { id: "convert", label: "HTML / DOCX / EPUB → MD", icon: ArrowLeftRight, description: "Convert HTML snippets, Word (.docx), or EPUB books into clean Markdown text." },
  { id: "mailmerge", label: "CSV Mail Merge Batch", icon: Mail, description: "Merge {{column}} Markdown templates with CSV rows into a downloadable ZIP." },
];

export function MarkdownDocsStudio() {
  const [mode, setMode] = useStudioMode<MdMode>(VALID_MODES, "editor");
  const [mdText, setMdText] = useState("# ZenoDeck Documentation\n\n## Privacy Architecture\nAll transformations run **100% locally** on your machine.\n\n- Zero server round-trips\n- [Explore Modes](#explore)\n");
  const [htmlInput, setHtmlInput] = useState("<h1>Release Notes</h1><p>Updated <strong>ZenoDeck</strong> with <em>local</em> Markdown conversion.</p>");
  const [convertedOut, setConvertedOut] = useState("");
  const [csvInput, setCsvInput] = useState("name,plan,amount\nAlex,Pro,$19\nJordan,Team,$49");
  const [template, setTemplate] = useState("Hi {{name}},\n\nYour {{plan}} receipt for {{amount}} is ready.\n\nThanks,\nZenoDeck Billing");
  const [mergePreview, setMergePreview] = useState("");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [zipOutput, setZipOutput] = useState<JobOutput | null>(null);
  const [error, setError] = useState<string | null>(null);

  const clearZip = useCallback(() => {
    setZipOutput((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (zipOutput?.url) URL.revokeObjectURL(zipOutput.url);
    };
  }, [zipOutput]);

  const handleExtractDocOrEpub = async (file: File) => {
    setDocFile(file);
    setError(null);
    try {
      const ext = file.name.toLowerCase();
      if (ext.endsWith(".docx") || ext.endsWith(".epub")) {
        const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
        if (ext.endsWith(".docx") && archive["word/document.xml"]) {
          const xml = strFromU8(archive["word/document.xml"]);
          const paragraphs = xml
            .split(/<\/w:p>/)
            .map((p) => p.replace(/<[^>]+>/g, "").trim())
            .filter(Boolean);
          setConvertedOut(paragraphs.join("\n\n"));
        } else {
          const xhtmlKeys = Object.keys(archive)
            .filter((k) => /\.(x?html?)$/i.test(k))
            .sort();
          const joined = xhtmlKeys
            .slice(0, 20)
            .map((k) => htmlToMarkdownBasic(strFromU8(archive[k])))
            .join("\n\n---\n\n");
          setConvertedOut(joined || "No readable XHTML chapters detected inside archive.");
        }
      } else {
        setConvertedOut(htmlToMarkdownBasic(await file.text()));
      }
      reportStudioTelemetry({ toolId: "markdown-docs-studio", mode: "convert", status: "done" }, `Extracted Markdown from ${file.name}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not extract document.");
    }
  };

  const handleRunMailMerge = () => {
    setError(null);
    clearZip();
    const parsed = Papa.parse<Record<string, unknown>>(csvInput, { header: true, skipEmptyLines: true });
    if (!parsed.data.length) {
      setError("CSV input requires a header row and at least one data row.");
      return;
    }
    const docs = runMailMergeTemplate(template, parsed.data.slice(0, 200));
    setMergePreview(docs.join("\n\n---\n\n"));
    const zipEntries: Record<string, Uint8Array> = {};
    docs.forEach((content, idx) => {
      zipEntries[`message-${String(idx + 1).padStart(3, "0")}.txt`] = strToU8(content);
    });
    const zipped = zipSync(zipEntries);
    setZipOutput(makeJobOutput("mail-merge-bundle.zip", zipped, "application/zip"));
    reportStudioTelemetry({ toolId: "markdown-docs-studio", mode: "mailmerge", status: "done" }, `Generated ${docs.length} merged messages`);
  };

  return (
    <StudioFrame
      archetype="dual-pane"
      modes={MODE_OPTIONS}
      activeMode={mode}
      onChangeMode={(m) => {
        setError(null);
        setMode(m);
      }}
      engineLabel="ReactMarkdown + fflate DOCX/EPUB + Papa Mail Merge"
      error={error}
      onDismissError={() => setError(null)}
    >
      {mode === "editor" && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                const toc = markdownGenerateToc(mdText);
                setClipboardText(toc);
                reportStudioTelemetry({ toolId: "markdown-docs-studio", mode: "editor", status: "done" }, "Copied Markdown TOC");
              }}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-xs font-medium text-slate-200 hover:bg-white/10"
            >
              <ListTree className="h-3.5 w-3.5" /> Copy Generated TOC
            </button>
            <button
              type="button"
              onClick={() => {
                setClipboardText(mdText);
                reportStudioTelemetry({ toolId: "markdown-docs-studio", mode: "editor", status: "done" }, "Copied Markdown source");
              }}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-xs font-medium text-slate-200 hover:bg-white/10"
            >
              <Copy className="h-3.5 w-3.5" /> Copy Markdown
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <textarea
              value={mdText}
              onChange={(e) => setMdText(e.target.value)}
              rows={13}
              className="w-full rounded-xl border border-white/10 bg-black/50 p-3 font-mono text-base text-slate-100 sm:text-xs"
            />
            <div className="prose prose-invert prose-sm max-w-none rounded-xl border border-white/10 bg-black/40 p-4 overflow-auto max-h-[340px]">
              <ReactMarkdown>{mdText}</ReactMarkdown>
            </div>
          </div>
        </div>
      )}

      {mode === "convert" && (
        <div className="space-y-4">
          <DropZone
            accept=".html,.htm,.docx,.epub,text/html"
            file={docFile}
            onFile={handleExtractDocOrEpub}
            onClear={() => {
              setDocFile(null);
              setConvertedOut("");
            }}
            label="Drop HTML, Word (.docx), or EPUB (.epub) file"
            hint="Extracts document structure locally via fflate + DOM-safe Markdown converter"
          />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <textarea
                value={htmlInput}
                onChange={(e) => setHtmlInput(e.target.value)}
                rows={8}
                className="w-full rounded-xl border border-white/10 bg-black/50 p-3 font-mono text-base text-slate-100 sm:text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  const md = htmlToMarkdownBasic(htmlInput);
                  setConvertedOut(md);
                  reportStudioTelemetry({ toolId: "markdown-docs-studio", mode: "convert", status: "done" }, "Converted HTML → Markdown");
                }}
                className="min-h-[44px] w-full rounded-xl bg-violet-600 px-4 text-xs font-semibold text-white hover:bg-violet-500"
              >
                Convert HTML Input → Markdown
              </button>
            </div>
            <textarea
              readOnly
              value={convertedOut}
              rows={10}
              placeholder="Converted Markdown output appears here."
              className="w-full rounded-xl border border-white/10 bg-black/40 p-3 font-mono text-base text-emerald-200 sm:text-xs"
            />
          </div>
        </div>
      )}

      {mode === "mailmerge" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-400">CSV Records</label>
              <textarea
                value={csvInput}
                onChange={(e) => setCsvInput(e.target.value)}
                rows={5}
                className="w-full rounded-xl border border-white/10 bg-black/50 p-3 font-mono text-base text-slate-100 sm:text-xs"
              />
            </div>
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-400">Message Template ({`{{column}}`})</label>
              <textarea
                value={template}
                onChange={(e) => setTemplate(e.target.value)}
                rows={5}
                className="w-full rounded-xl border border-white/10 bg-black/50 p-3 font-mono text-base text-slate-100 sm:text-xs"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={handleRunMailMerge}
            className="min-h-[44px] rounded-xl bg-violet-600 px-5 text-xs font-semibold text-white hover:bg-violet-500"
          >
            Run Mail Merge & Build ZIP
          </button>
          {zipOutput && <OutputCard output={zipOutput} badge="Mail Merge ZIP" />}
          {mergePreview && (
            <pre className="max-h-60 overflow-auto rounded-xl border border-white/10 bg-black/40 p-3 font-mono text-xs text-slate-300">
              {mergePreview}
            </pre>
          )}
        </div>
      )}
    </StudioFrame>
  );
}
