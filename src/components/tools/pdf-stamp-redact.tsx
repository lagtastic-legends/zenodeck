"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import {
  Stamp,
  Hash,
  PenTool,
  EyeOff,
  FileCode2,
  Unlock,
  FileCheck2,
  Trash2,
} from "lucide-react";
import { StudioFrame, type SmartHandoffTarget } from "@/components/tools/studio-frame";
import type { StudioModeOption } from "@/components/tools/studio-mode-bar";
import { DropZone } from "@/components/media/drop-zone";
import { OutputCard } from "@/components/media/output-card";
import { ParamPanel, ParamSlider, ParamToggle } from "@/components/audio/param-controls";
import { useStudioMode, useStudioHandoff, makeJobOutput, reportStudioTelemetry } from "@/hooks/useStudioMode";
import type { JobOutput } from "@/hooks/use-media-job";
import { lockPdf } from "@/lib/documents/pdf";
import {
  blobToUint8,
  stampPdfDocument,
  signPdfWithPng,
  redactPdfViaRaster,
  inspectPdfMetadata,
  updateOrStripPdfMetadata,
  fillPdfFormFields,
  unlockPdfBytes,
  type PdfInspectionSummary,
} from "@/lib/documents/pdf-studio-engine";

type StampMode = "watermark" | "headers-bates" | "sign" | "redact" | "metadata" | "security";

const VALID_MODES: readonly StampMode[] = [
  "watermark",
  "headers-bates",
  "sign",
  "redact",
  "metadata",
  "security",
];

const MODE_OPTIONS: StudioModeOption<StampMode>[] = [
  { id: "watermark", label: "Watermark & Overlay", icon: Stamp, description: "Diagonal vector watermarks & letterhead text with adjustable opacity." },
  { id: "headers-bates", label: "Bates & Page Numbers", icon: Hash, description: "Headers, footers, Bates legal numbering, and automatic date stamps." },
  { id: "sign", label: "Sign PDF", icon: PenTool, description: "Draw an ink signature on-canvas and stamp onto any target page." },
  { id: "redact", label: "True Redact PDF", icon: EyeOff, description: "Burn permanent solid redaction boxes into rasterized PDF pages." },
  { id: "metadata", label: "Forms & Metadata", icon: FileCheck2, description: "Inspect/edit/strip PDF metadata properties and fill AcroForm fields." },
  { id: "security", label: "Unlock / Restrict", icon: Unlock, description: "Remove owner restrictions or encrypt/protect permissions cleanly." },
];

const HANDOFF_TARGETS: SmartHandoffTarget[] = [
  { toolId: "pdf-page-studio", label: "Merge / Split Pages", subMode: "split" },
  { toolId: "pdf-convert-ocr", label: "Inspect / Export Images", subMode: "inspector" },
];

export function PdfStampRedact() {
  const [mode, setMode] = useStudioMode<StampMode>(VALID_MODES, "watermark");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<JobOutput | null>(null);
  const [summary, setSummary] = useState<PdfInspectionSummary | null>(null);

  // Watermark & Stamp state
  const [watermarkText, setWatermarkText] = useState("CONFIDENTIAL");
  const [watermarkOpacity, setWatermarkOpacity] = useState(0.25);
  const [headerText, setHeaderText] = useState("");
  const [footerText, setFooterText] = useState("");
  const [batesPrefix, setBatesPrefix] = useState("ZD-");
  const [batesStart, setBatesStart] = useState(1);
  const [includePageNumbers, setIncludePageNumbers] = useState(true);
  const [dateStamp, setDateStamp] = useState(new Date().toISOString().slice(0, 10));

  // Sign pad state
  const sigCanvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const [sigPage, setSigPage] = useState(1);
  const [sigWidthPct, setSigWidthPct] = useState(28);

  // Redact state
  const [redactPage, setRedactPage] = useState(1);
  const [redactYFrac, setRedactYFrac] = useState(0.35);
  const [redactWFrac, setRedactWFrac] = useState(0.5);
  const [redactHFrac, setRedactHFrac] = useState(0.08);
  const [redactBoxes, setRedactBoxes] = useState<
    { pageIndex: number; xFrac: number; yFrac: number; wFrac: number; hFrac: number }[]
  >([]);

  // Metadata & Form fill state
  const [metaTitle, setMetaTitle] = useState("");
  const [metaAuthor, setMetaAuthor] = useState("");
  const [metaSubject, setMetaSubject] = useState("");
  const [stripMetadata, setStripMetadata] = useState(false);
  const [formValues, setFormValues] = useState<Record<string, string | boolean>>({});
  const [flattenForm, setFlattenForm] = useState(false);

  // Security state
  const [secAction, setSecAction] = useState<"unlock" | "restrict">("unlock");
  const [password, setPassword] = useState("");
  const [allowPrint, setAllowPrint] = useState(true);
  const [allowCopy, setAllowCopy] = useState(false);

  const clearOutput = useCallback(() => {
    setOutput((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (output?.url) URL.revokeObjectURL(output.url);
    };
  }, [output]);

  const loadPdfFile = useCallback(
    async (f: File) => {
      setFile(f);
      setError(null);
      clearOutput();
      try {
        const bytes = await blobToUint8(f);
        const info = await inspectPdfMetadata(bytes);
        setSummary(info);
        setMetaTitle(info.title);
        setMetaAuthor(info.author);
        setMetaSubject(info.subject);
        const defaults: Record<string, string | boolean> = {};
        for (const field of info.formFields) {
          defaults[field.name] = field.type === "checkbox" ? field.value === "true" : field.value;
        }
        setFormValues(defaults);
      } catch {
        setSummary(null);
      }
    },
    [clearOutput],
  );

  useStudioHandoff(loadPdfFile);

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.strokeStyle = "#141028";
    ctx.lineWidth = 3.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(((e.clientX - rect.left) / rect.width) * canvas.width, ((e.clientY - rect.top) / rect.height) * canvas.height);
    drawingRef.current = true;
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = sigCanvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.lineTo(((e.clientX - rect.left) / rect.width) * canvas.width, ((e.clientY - rect.top) / rect.height) * canvas.height);
    ctx.stroke();
  };

  const endDraw = () => {
    drawingRef.current = false;
  };

  const runAction = async () => {
    if (!file) {
      setError("Upload a PDF file first.");
      return;
    }
    setBusy(true);
    setError(null);
    clearOutput();
    const t0 = performance.now();
    const stem = file.name.replace(/\.pdf$/i, "");
    reportStudioTelemetry({ toolId: "pdf-stamp-redact", mode, status: "running", inputBytes: file.size });

    try {
      const bytes = await blobToUint8(file);
      let resultBytes: Uint8Array;
      let outName = `${stem}-${mode}.pdf`;

      if (mode === "watermark") {
        const res = await stampPdfDocument(bytes, { watermarkText, watermarkOpacity });
        resultBytes = res.bytes;
      } else if (mode === "headers-bates") {
        const res = await stampPdfDocument(bytes, {
          headerText,
          footerText,
          batesPrefix,
          batesStart,
          dateStamp,
          includePageNumbers,
        });
        resultBytes = res.bytes;
      } else if (mode === "sign") {
        const canvas = sigCanvasRef.current;
        if (!canvas) throw new Error("Signature canvas unavailable.");
        const pngBlob = await new Promise<Blob>((res, rej) =>
          canvas.toBlob((b) => (b ? res(b) : rej(new Error("Could not capture signature"))), "image/png"),
        );
        const res = await signPdfWithPng(bytes, await blobToUint8(pngBlob), {
          pageIndex: Math.max(0, sigPage - 1),
          xFrac: 0.72,
          yFrac: 0.82,
          widthFrac: sigWidthPct / 100,
        });
        resultBytes = res.bytes;
        outName = `${stem}-signed.pdf`;
      } else if (mode === "redact") {
        const boxes =
          redactBoxes.length > 0
            ? redactBoxes
            : [{ pageIndex: Math.max(0, redactPage - 1), xFrac: 0.15, yFrac: redactYFrac, wFrac: redactWFrac, hFrac: redactHFrac }];
        const res = await redactPdfViaRaster(bytes, boxes);
        resultBytes = res.bytes;
        outName = `${stem}-redacted.pdf`;
      } else if (mode === "metadata") {
        const withForms =
          summary && summary.formFields.length > 0
            ? await fillPdfFormFields(bytes, formValues, flattenForm)
            : bytes;
        resultBytes = await updateOrStripPdfMetadata(withForms, {
          stripAll: stripMetadata,
          title: metaTitle,
          author: metaAuthor,
          subject: metaSubject,
        });
      } else {
        if (secAction === "unlock") {
          resultBytes = await unlockPdfBytes(bytes, password || undefined);
          outName = `${stem}-unlocked.pdf`;
        } else {
          const locked = await lockPdf(file, {
            userPassword: password,
            ownerPassword: password || "zenodeck-owner",
            allowPrinting: allowPrint,
            allowCopying: allowCopy,
          });
          resultBytes = await blobToUint8(locked.blob);
          outName = `${stem}-restricted.pdf`;
        }
      }

      const out = makeJobOutput(outName, resultBytes, "application/pdf");
      setOutput(out);
      reportStudioTelemetry(
        {
          toolId: "pdf-stamp-redact",
          mode,
          status: "done",
          durationMs: Math.round(performance.now() - t0),
          inputBytes: file.size,
          outputBytes: out.size,
          summary: `Exported ${outName}`,
        },
        `[PDF STAMP/SEC] Exported ${outName}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process PDF.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <StudioFrame
      archetype="visual-batch"
      modes={MODE_OPTIONS}
      activeMode={mode}
      onChangeMode={(m) => {
        setMode(m);
        clearOutput();
        setError(null);
      }}
      engineLabel="100% On-Device PDF Sign, Stamp & Redact"
      error={error}
      onDismissError={() => setError(null)}
      handoffPayload={
        output ? { file: output.blob, filename: output.name, mimeType: output.mime, sourceTool: "pdf-stamp-redact" } : null
      }
      handoffTargets={HANDOFF_TARGETS}
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-4">
          <DropZone
            accept=".pdf,application/pdf"
            file={file}
            onFile={loadPdfFile}
            onClear={() => {
              setFile(null);
              setSummary(null);
              clearOutput();
            }}
            label="Drop PDF to Stamp, Sign, Redact or Inspect"
            hint={summary ? `${summary.pageCount} pages · ${summary.formFields.length} form fields` : "Zero server uploads"}
          />

          {mode === "sign" && (
            <div className="panel-hud rounded-tactile border border-border/70 bg-card/50 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="font-mono text-xs font-bold uppercase text-foreground">
                  Draw Signature Ink Pad
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const c = sigCanvasRef.current;
                    c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-border/70 px-2.5 font-mono text-[10px] uppercase text-muted-foreground hover:text-foreground"
                >
                  <Trash2 className="size-3" /> Clear Ink
                </button>
              </div>
              <canvas
                ref={sigCanvasRef}
                width={640}
                height={200}
                onPointerDown={startDraw}
                onPointerMove={moveDraw}
                onPointerUp={endDraw}
                onPointerLeave={endDraw}
                className="w-full h-44 rounded-xl border border-primary/30 bg-white touch-none cursor-crosshair"
              />
            </div>
          )}

          {mode === "redact" && (
            <div className="panel-hud rounded-tactile border border-border/70 bg-card/50 p-4 space-y-3 font-mono text-xs">
              <div className="flex items-center justify-between">
                <p className="font-bold uppercase text-amber-300">
                  Queued Burn-In Redaction Regions ({redactBoxes.length || 1} active)
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setRedactBoxes((prev) => [
                      ...prev,
                      {
                        pageIndex: Math.max(0, redactPage - 1),
                        xFrac: 0.12,
                        yFrac: redactYFrac,
                        wFrac: redactWFrac,
                        hFrac: redactHFrac,
                      },
                    ])
                  }
                  className="min-h-[36px] rounded-lg border border-primary/40 bg-primary/15 px-3 text-[10px] uppercase text-primary font-bold"
                >
                  + Add Region Box
                </button>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Redacted pages are permanently flattened to PNG images inside the PDF so obscured text cannot be copied or recovered.
              </p>
              {redactBoxes.length > 0 && (
                <div className="space-y-1.5">
                  {redactBoxes.map((b, i) => (
                    <div key={i} className="flex items-center justify-between rounded-lg bg-background/60 px-2.5 py-1.5 text-[11px]">
                      <span>
                        Page {b.pageIndex + 1} · Y={Math.round(b.yFrac * 100)}% · W={Math.round(b.wFrac * 100)}%
                      </span>
                      <button
                        type="button"
                        onClick={() => setRedactBoxes((prev) => prev.filter((_, k) => k !== i))}
                        className="text-red-300 hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {mode === "metadata" && summary && summary.formFields.length > 0 && (
            <div className="panel-hud rounded-tactile border border-border/70 bg-card/50 p-4 space-y-3">
              <p className="font-mono text-xs font-bold uppercase text-neon">
                AcroForm Fields ({summary.formFields.length})
              </p>
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {summary.formFields.map((f) => (
                  <div key={f.name} className="space-y-1">
                    <p className="font-mono text-[10px] uppercase text-muted-foreground">{f.name} ({f.type})</p>
                    {f.type === "checkbox" ? (
                      <ParamToggle
                        label={`Check ${f.name}`}
                        checked={Boolean(formValues[f.name])}
                        onChange={(v) => setFormValues((prev) => ({ ...prev, [f.name]: v }))}
                      />
                    ) : (
                      <input
                        type="text"
                        value={String(formValues[f.name] ?? "")}
                        onChange={(e) => setFormValues((prev) => ({ ...prev, [f.name]: e.target.value }))}
                        className="min-h-[44px] w-full rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs text-foreground"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-4">
          <ParamPanel title={MODE_OPTIONS.find((m) => m.id === mode)?.label ?? "Controls"}>
            {mode === "watermark" && (
              <>
                <div className="space-y-1.5">
                  <p className="font-mono text-[10px] uppercase text-muted-foreground">Watermark / Letterhead Text</p>
                  <input
                    type="text"
                    value={watermarkText}
                    onChange={(e) => setWatermarkText(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-sm text-foreground"
                  />
                </div>
                <ParamSlider
                  label="Watermark Opacity"
                  value={Math.round(watermarkOpacity * 100)}
                  min={5}
                  max={85}
                  display={(v) => `${v}%`}
                  onChange={(v) => setWatermarkOpacity(v / 100)}
                />
              </>
            )}

            {mode === "headers-bates" && (
              <>
                <input
                  type="text"
                  value={headerText}
                  onChange={(e) => setHeaderText(e.target.value)}
                  placeholder="Top Left Header (optional)"
                  className="min-h-[44px] w-full rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs text-foreground"
                />
                <input
                  type="text"
                  value={footerText}
                  onChange={(e) => setFooterText(e.target.value)}
                  placeholder="Footer Label (optional)"
                  className="min-h-[44px] w-full rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs text-foreground"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={batesPrefix}
                    onChange={(e) => setBatesPrefix(e.target.value)}
                    placeholder="Bates Prefix"
                    className="min-h-[44px] rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs text-foreground"
                  />
                  <input
                    type="text"
                    value={dateStamp}
                    onChange={(e) => setDateStamp(e.target.value)}
                    placeholder="Date Stamp"
                    className="min-h-[44px] rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs text-foreground"
                  />
                </div>
                <ParamSlider label="Bates Start Number" value={batesStart} min={1} max={1000} onChange={setBatesStart} />
                <ParamToggle label="Include Page X of Y" checked={includePageNumbers} onChange={setIncludePageNumbers} />
              </>
            )}

            {mode === "sign" && (
              <>
                <ParamSlider
                  label="Target Page Number"
                  value={sigPage}
                  min={1}
                  max={Math.max(1, summary?.pageCount ?? 1)}
                  onChange={setSigPage}
                />
                <ParamSlider
                  label="Signature Width (%)"
                  value={sigWidthPct}
                  min={12}
                  max={60}
                  display={(v) => `${v}%`}
                  onChange={setSigWidthPct}
                />
              </>
            )}

            {mode === "redact" && (
              <>
                <ParamSlider
                  label="Target Page"
                  value={redactPage}
                  min={1}
                  max={Math.max(1, summary?.pageCount ?? 1)}
                  onChange={setRedactPage}
                />
                <ParamSlider
                  label="Vertical Offset"
                  value={Math.round(redactYFrac * 100)}
                  min={5}
                  max={90}
                  display={(v) => `${v}%`}
                  onChange={(v) => setRedactYFrac(v / 100)}
                />
                <ParamSlider
                  label="Redaction Box Width"
                  value={Math.round(redactWFrac * 100)}
                  min={15}
                  max={90}
                  display={(v) => `${v}%`}
                  onChange={(v) => setRedactWFrac(v / 100)}
                />
                <ParamSlider
                  label="Redaction Box Height"
                  value={Math.round(redactHFrac * 100)}
                  min={3}
                  max={40}
                  display={(v) => `${v}%`}
                  onChange={(v) => setRedactHFrac(v / 100)}
                />
              </>
            )}

            {mode === "metadata" && (
              <>
                <ParamToggle
                  label="Strip All PDF Metadata"
                  checked={stripMetadata}
                  onChange={setStripMetadata}
                  hint="Clears Title, Author, Subject, Creator & Producer"
                />
                {!stripMetadata && (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={metaTitle}
                      onChange={(e) => setMetaTitle(e.target.value)}
                      placeholder="Document Title"
                      className="min-h-[44px] w-full rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs text-foreground"
                    />
                    <input
                      type="text"
                      value={metaAuthor}
                      onChange={(e) => setMetaAuthor(e.target.value)}
                      placeholder="Author"
                      className="min-h-[44px] w-full rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs text-foreground"
                    />
                    <input
                      type="text"
                      value={metaSubject}
                      onChange={(e) => setMetaSubject(e.target.value)}
                      placeholder="Subject"
                      className="min-h-[44px] w-full rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs text-foreground"
                    />
                  </div>
                )}
                {summary && summary.formFields.length > 0 && (
                  <ParamToggle label="Flatten Filled Form Fields" checked={flattenForm} onChange={setFlattenForm} />
                )}
              </>
            )}

            {mode === "security" && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSecAction("unlock")}
                    className={`min-h-[44px] rounded-xl border font-mono text-xs uppercase ${
                      secAction === "unlock" ? "border-primary bg-primary/20 text-foreground font-bold" : "border-border/60 text-muted-foreground"
                    }`}
                  >
                    Unlock / Strip Locks
                  </button>
                  <button
                    type="button"
                    onClick={() => setSecAction("restrict")}
                    className={`min-h-[44px] rounded-xl border font-mono text-xs uppercase ${
                      secAction === "restrict" ? "border-primary bg-primary/20 text-foreground font-bold" : "border-border/60 text-muted-foreground"
                    }`}
                  >
                    Restrict Permissions
                  </button>
                </div>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={secAction === "unlock" ? "Password (if encrypted)" : "Protection Password"}
                  className="min-h-[44px] w-full rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs text-foreground"
                />
                {secAction === "restrict" && (
                  <>
                    <ParamToggle label="Allow Printing" checked={allowPrint} onChange={setAllowPrint} />
                    <ParamToggle label="Allow Text Copying" checked={allowCopy} onChange={setAllowCopy} />
                  </>
                )}
              </>
            )}

            <button
              type="button"
              disabled={busy || !file}
              onClick={() => void runAction()}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-tactile bg-gradient-to-r from-primary to-plasma px-5 font-display text-xs font-bold uppercase tracking-[0.18em] text-white shadow-tactile disabled:opacity-45 cursor-pointer"
            >
              <FileCode2 className="size-4" />
              {busy ? "Processing..." : `Apply ${MODE_OPTIONS.find((m) => m.id === mode)?.label}`}
            </button>
          </ParamPanel>

          {output && <OutputCard output={output} badge="UPDATED" onClear={clearOutput} />}
        </div>
      </div>
    </StudioFrame>
  );
}
