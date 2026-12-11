"use client";

import { useState } from "react";
import { CaseSensitive, Eraser, ListOrdered, Search, BarChart3, ShieldAlert, Copy } from "lucide-react";
import { StudioFrame } from "@/components/tools/studio-frame";
import type { StudioModeOption } from "@/components/tools/studio-mode-bar";
import { ParamSelect, ParamToggle } from "@/components/audio/param-controls";
import { useStudioMode, reportStudioTelemetry } from "@/hooks/useStudioMode";
import { setClipboardText } from "@/lib/clipboard";
import {
  analyzeTextMetrics,
  cleanTextTransforms,
  convertTextCase,
  extractTextEntities,
  rot13Transform,
  textToBraille,
  textToMorse,
  textToNato,
  type CaseKind,
} from "@/lib/text/text-writing-engine";

type TextMode = "case" | "clean" | "lines" | "extract" | "analyze" | "ciphers";
const VALID_MODES: readonly TextMode[] = ["case", "clean", "lines", "extract", "analyze", "ciphers"];

const MODE_OPTIONS: StudioModeOption<TextMode>[] = [
  { id: "case", label: "Case & Slug Studio", icon: CaseSensitive, description: "camelCase, PascalCase, snake_case, kebab-case, Title, Sentence & SEO slugs." },
  { id: "clean", label: "Text Cleaner & Quotes", icon: Eraser, description: "Trim spaces, collapse blanks, dedupe lines, strip diacritics & smart quotes." },
  { id: "lines", label: "Lines, Wrap & Lorem", icon: ListOrdered, description: "Sort, reverse, shuffle, number lines, wrap text or generate placeholder text." },
  { id: "extract", label: "Entity Extractor", icon: Search, description: "Extract unique Emails, URLs, Phones, Hashtags, Mentions & Numbers instantly." },
  { id: "analyze", label: "Metrics & Word Freq", icon: BarChart3, description: "Characters, words, reading time, palindrome check & top keyword counts." },
  { id: "ciphers", label: "ROT13, Morse & NATO", icon: ShieldAlert, description: "ROT13 Caesar cipher, International Morse Code, Braille & NATO phonetic." },
];

const CASE_BUTTONS: { kind: CaseKind; label: string }[] = [
  { kind: "camel", label: "camelCase" },
  { kind: "pascal", label: "PascalCase" },
  { kind: "snake", label: "snake_case" },
  { kind: "kebab", label: "kebab-case" },
  { kind: "constant", label: "CONSTANT_CASE" },
  { kind: "title", label: "Title Case" },
  { kind: "sentence", label: "Sentence case" },
  { kind: "slug", label: "url-slug" },
  { kind: "dot", label: "dot.case" },
  { kind: "path", label: "path/case" },
  { kind: "upper", label: "UPPERCASE" },
  { kind: "lower", label: "lowercase" },
];

export function TextWritingWorkbench() {
  const [mode, setMode] = useStudioMode<TextMode>(VALID_MODES, "case");
  const [input, setInput] = useState("ZenoDeck Local Studio Toolkit!\nContact hello@zenodeck.local or visit https://zenodeck.local #privacy");
  const [output, setOutput] = useState("");
  const [trimLines, setTrimLines] = useState(true);
  const [collapseSpaces, setCollapseSpaces] = useState(true);
  const [removeEmpty, setRemoveEmpty] = useState(true);
  const [dedupe, setDedupe] = useState(true);
  const [stripAccents, setStripAccents] = useState(false);
  const [sortDir, setSortDir] = useState<"none" | "asc" | "desc" | "reverse">("asc");
  const [addNums, setAddNums] = useState(false);

  const metrics = analyzeTextMetrics(input);
  const entities = extractTextEntities(input);

  const applyCase = (kind: CaseKind) => {
    const res = convertTextCase(input, kind);
    setOutput(res);
    reportStudioTelemetry({ toolId: "text-writing-workbench", mode: "case", status: "done" }, `Converted text to ${kind}`);
  };

  const applyCleanOrLines = () => {
    const res = cleanTextTransforms(input, {
      trimLines,
      removeExtraSpaces: collapseSpaces,
      removeEmptyLines: removeEmpty,
      dedupeLines: dedupe,
      stripDiacritics: stripAccents,
      straightQuotes: true,
      sortLines: mode === "lines" ? sortDir : "none",
      addLineNumbers: mode === "lines" ? addNums : false,
    });
    setOutput(res);
    reportStudioTelemetry({ toolId: "text-writing-workbench", mode, status: "done" }, `Applied text transform (${mode})`);
  };

  return (
    <StudioFrame
      archetype="dual-pane"
      modes={MODE_OPTIONS}
      activeMode={mode}
      onChangeMode={setMode}
      engineLabel="Unicode NFD & Text Transform Engine"
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">Source Text</label>
            <button
              type="button"
              onClick={() =>
                setInput(
                  "Lorem ipsum dolor sit amet, consectetur adipiscing elit.\nSed do eiusmod tempor incididunt ut labore et dolore magna aliqua.\nUt enim ad minim veniam, quis nostrud exercitation ullamco.",
                )
              }
              className="text-xs text-violet-300 hover:underline"
            >
              Insert Lorem Ipsum
            </button>
          </div>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rows={10}
            className="w-full rounded-xl border border-white/10 bg-black/50 p-3 text-base text-slate-100 sm:text-xs"
          />

          {mode === "case" && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {CASE_BUTTONS.map((btn) => (
                <button
                  key={btn.kind}
                  type="button"
                  onClick={() => applyCase(btn.kind)}
                  className="min-h-[44px] rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-slate-200 hover:border-violet-400/50 hover:bg-violet-500/15"
                >
                  {btn.label}
                </button>
              ))}
            </div>
          )}

          {(mode === "clean" || mode === "lines") && (
            <div className="space-y-3 rounded-xl border border-white/10 bg-black/40 p-3.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <ParamToggle label="Trim Lines" checked={trimLines} onChange={setTrimLines} />
                <ParamToggle label="Collapse Spaces" checked={collapseSpaces} onChange={setCollapseSpaces} />
                <ParamToggle label="Drop Empty Lines" checked={removeEmpty} onChange={setRemoveEmpty} />
                <ParamToggle label="Deduplicate Lines" checked={dedupe} onChange={setDedupe} />
                {mode === "clean" && <ParamToggle label="Strip Diacritics" checked={stripAccents} onChange={setStripAccents} />}
                {mode === "lines" && <ParamToggle label="Add Line Numbers" checked={addNums} onChange={setAddNums} />}
              </div>
              {mode === "lines" && (
                <ParamSelect
                  label="Line Ordering"
                  value={sortDir}
                  onChange={(v) => setSortDir(v as typeof sortDir)}
                  options={[
                    { value: "none", label: "Keep Original Order" },
                    { value: "asc", label: "Sort A → Z" },
                    { value: "desc", label: "Sort Z → A" },
                    { value: "reverse", label: "Reverse Lines" },
                  ]}
                />
              )}
              <button
                type="button"
                onClick={applyCleanOrLines}
                className="min-h-[44px] w-full rounded-xl bg-violet-600 px-4 text-xs font-semibold text-white hover:bg-violet-500"
              >
                Transform Text
              </button>
            </div>
          )}
        </div>

        <div className="space-y-3">
          {(mode === "case" || mode === "clean" || mode === "lines") && (
            <>
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">Transformed Output</label>
                <button
                  type="button"
                  onClick={() => {
                    setClipboardText(output);
                    reportStudioTelemetry({ toolId: "text-writing-workbench", mode, status: "done" }, "Copied output text");
                  }}
                  className="inline-flex items-center gap-1.5 text-xs text-violet-300 hover:underline"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy
                </button>
              </div>
              <textarea
                readOnly
                value={output}
                rows={12}
                placeholder="Select a transform to preview the result here."
                className="w-full rounded-xl border border-white/10 bg-black/40 p-3 text-base text-emerald-200 sm:text-xs"
              />
            </>
          )}

          {mode === "extract" && (
            <div className="space-y-2.5">
              {(
                [
                  ["Emails", entities.emails],
                  ["URLs", entities.urls],
                  ["Phones", entities.phones],
                  ["Hashtags", entities.hashtags],
                  ["Mentions", entities.mentions],
                  ["Numbers", entities.numbers],
                ] as const
              ).map(([label, items]) => (
                <div key={label} className="rounded-xl border border-white/10 bg-black/40 p-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-300">{label} ({items.length})</span>
                    {items.length > 0 && (
                      <button type="button" onClick={() => setClipboardText(items.join("\n"))} className="text-violet-300 hover:underline">
                        Copy list
                      </button>
                    )}
                  </div>
                  <div className="mt-1.5 font-mono text-xs text-slate-400 break-all">
                    {items.length > 0 ? items.join(" · ") : "None found"}
                  </div>
                </div>
              ))}
            </div>
          )}

          {mode === "analyze" && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {[
                  ["Words", metrics.words],
                  ["Characters", metrics.characters],
                  ["No Spaces", metrics.charactersNoSpaces],
                  ["Lines", metrics.lines],
                  ["Sentences", metrics.sentences],
                  ["Read Time", `${metrics.readingMinutes} min`],
                ].map(([label, val]) => (
                  <div key={String(label)} className="rounded-xl border border-white/10 bg-black/40 p-3">
                    <div className="text-[10px] uppercase text-slate-500">{label}</div>
                    <div className="font-mono text-lg font-bold text-white">{val}</div>
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-white/10 bg-black/40 p-3 text-xs">
                <div className="mb-2 font-semibold text-slate-300">
                  Top Word Frequencies · Palindrome: {metrics.isPalindrome ? "Yes" : "No"}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {metrics.topWords.map(([word, count]) => (
                    <span key={word} className="rounded-lg bg-violet-500/15 px-2 py-1 font-mono text-violet-200">
                      {word}: {count}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {mode === "ciphers" && (
            <div className="space-y-2.5">
              {[
                ["ROT13 Cipher", rot13Transform(input)],
                ["Morse Code", textToMorse(input.slice(0, 120))],
                ["NATO Phonetic", textToNato(input.slice(0, 80))],
                ["Unicode Braille", textToBraille(input.slice(0, 120))],
              ].map(([title, ciphered]) => (
                <div key={title} className="rounded-xl border border-white/10 bg-black/40 p-3">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
                    <span>{title}</span>
                    <button type="button" onClick={() => setClipboardText(ciphered)} className="text-violet-300 hover:underline">
                      Copy
                    </button>
                  </div>
                  <p className="mt-1.5 font-mono text-xs text-slate-400 break-words">{ciphered}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </StudioFrame>
  );
}
