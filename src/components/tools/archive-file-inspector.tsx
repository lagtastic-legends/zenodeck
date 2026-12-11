"use client";

import { useState, useEffect, useCallback } from "react";
import {
  FileArchive,
  FolderTree,
  Scissors,
  Binary,
  Mail,
  FileCode,
  Upload,
  Copy,
  Download,
} from "lucide-react";
import { StudioFrame } from "@/components/tools/studio-frame";
import type { StudioModeOption } from "@/components/tools/studio-mode-bar";
import { DropZone } from "@/components/media/drop-zone";
import { OutputCard } from "@/components/media/output-card";
import { ParamPanel, ParamSelect, ParamSlider, ParamToggle } from "@/components/audio/param-controls";
import { useStudioMode, useStudioHandoff, makeJobOutput, reportStudioTelemetry } from "@/hooks/useStudioMode";
import type { JobOutput } from "@/hooks/use-media-job";
import { setClipboardText } from "@/lib/clipboard";
import { formatBytes } from "@/lib/format";
import {
  blobToUint8,
} from "@/lib/documents/pdf-studio-engine";
import {
  buildDeflateZip,
  extractZipArchive,
  compressGzipBytes,
  decompressGzipBytes,
  computeFileChecksums,
  detectMagicSignature,
  inspectExecutableOrContainer,
  formatHexDump,
  parseTorrentBencode,
  extractDocxOrOdtText,
  parseEmailMessage,
  stripOfficeMetadataZip,
  normalizeTextFileBytes,
  previewBatchRename,
  parseStructuredTextPreview,
  buildFolderTreeReport,
} from "@/lib/files/archive-inspector-engine";

type ArchiveMode = "zip" | "folder" | "split" | "inspect" | "docs" | "textfiles";

const VALID_MODES: readonly ArchiveMode[] = ["zip", "folder", "split", "inspect", "docs", "textfiles"];

const MODE_OPTIONS: StudioModeOption<ArchiveMode>[] = [
  { id: "zip", label: "ZIP / GZIP Studio", icon: FileArchive, description: "Create DEFLATE ZIPs, browse/extract archives, or GZIP compress/decompress." },
  { id: "folder", label: "Folder Tree & Rename", icon: FolderTree, description: "Scan directory trees, find duplicate files, analyze sizes & preview batch renames." },
  { id: "split", label: "Checksums, Split & Diff", icon: Scissors, description: "CRC32 / SHA-1 / SHA-256 / SHA-512 hashes, split binary chunks, or generate dummy files." },
  { id: "inspect", label: "Binary / APK / Hex", icon: Binary, description: "Magic MIME detector, Android APK/PE/ELF headers, Hex viewer, Torrent parser & Office privacy cleaner." },
  { id: "docs", label: "EML / MSG / DOCX / ICS", icon: Mail, description: "Offline viewers for Email (.eml/.msg), DOCX, ODT, Jupyter .ipynb, ICS calendars, VCF & Plist." },
  { id: "textfiles", label: "BOM & Line Endings", icon: FileCode, description: "Strip UTF-8 BOM and normalize CRLF/LF line endings across text files." },
];

export function ArchiveFileInspector() {
  const [mode, setMode] = useStudioMode<ArchiveMode>(VALID_MODES, "zip");
  const [file, setFile] = useState<File | null>(null);
  const [multiFiles, setMultiFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<JobOutput | null>(null);

  // Results & mode options
  const [zipAction, setZipAction] = useState<"make" | "extract" | "gzip" | "gunzip">("make");
  const [zipEntries, setZipEntries] = useState<{ name: string; bytes: Uint8Array; isDir: boolean }[]>([]);
  const [textOutput, setTextOutput] = useState("");
  const [folderStats, setFolderStats] = useState<{
    treeText: string;
    totalBytes: number;
    duplicates: string[];
  } | null>(null);
  const [renameFind, setRenameFind] = useState(" ");
  const [renameReplace, setRenameReplace] = useState("-");
  const [renamePrefix, setRenamePrefix] = useState("");
  const [dummySizeKb, setDummySizeKb] = useState(64);
  const [lineEndingTarget, setLineEndingTarget] = useState<"lf" | "crlf" | "keep">("lf");
  const [stripBom, setStripBom] = useState(true);

  const clearOutput = useCallback(() => {
    setOutput((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
    setTextOutput("");
    setZipEntries([]);
    setFolderStats(null);
  }, []);

  useEffect(() => {
    return () => {
      if (output?.url) URL.revokeObjectURL(output.url);
    };
  }, [output]);

  useStudioHandoff((f) => {
    setFile(f);
    clearOutput();
  });

  const handleRun = async () => {
    setBusy(true);
    setError(null);
    setTextOutput("");
    const t0 = performance.now();
    reportStudioTelemetry({ toolId: "archive-file-inspector", mode, status: "running" });

    try {
      if (mode === "zip") {
        if (zipAction === "make") {
          if (multiFiles.length === 0 && !file) throw new Error("Add files to archive.");
          const srcList = multiFiles.length > 0 ? multiFiles : file ? [file] : [];
          const entries = await Promise.all(
            srcList.map(async (f) => ({ name: f.name, bytes: await blobToUint8(f) })),
          );
          const zipped = buildDeflateZip(entries, 6);
          setOutput(makeJobOutput(`archive-${srcList.length}-files.zip`, zipped, "application/zip"));
        } else {
          if (!file) throw new Error("Upload an archive file.");
          const bytes = await blobToUint8(file);
          if (zipAction === "extract") {
            const unpacked = extractZipArchive(bytes);
            setZipEntries(unpacked.entries);
            setTextOutput(`Extracted ${unpacked.entries.length} entries from ${file.name}.`);
          } else if (zipAction === "gzip") {
            const gz = compressGzipBytes(bytes, 6);
            setOutput(makeJobOutput(`${file.name}.gz`, gz, "application/gzip"));
          } else {
            const raw = decompressGzipBytes(bytes);
            setOutput(makeJobOutput(file.name.replace(/\.gz$/i, "") || "decompressed.bin", raw, "application/octet-stream"));
          }
        }
      } else if (mode === "folder") {
        if (multiFiles.length === 0) throw new Error("Select multiple files or a folder.");
        const tree = buildFolderTreeReport(
          multiFiles.map((f) => ({ path: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name, size: f.size })),
        );
        const hashGroups = new Map<string, string[]>();
        for (const f of multiFiles.slice(0, 60)) {
          const sum = await computeFileChecksums(await blobToUint8(f));
          const list = hashGroups.get(sum.sha256Hex) ?? [];
          list.push(f.name);
          hashGroups.set(sum.sha256Hex, list);
        }
        const duplicates = [...hashGroups.values()].filter((v) => v.length > 1).map((v) => v.join(" == "));
        const renamed = previewBatchRename(multiFiles.map((f) => f.name), {
          find: renameFind,
          replace: renameReplace,
          prefix: renamePrefix,
          suffix: "",
        });
        setFolderStats({ treeText: tree.treeText, totalBytes: tree.totalBytes, duplicates });
        setTextOutput(renamed.map((r) => `${r.original}  ->  ${r.renamed}`).join("\n"));
      } else if (mode === "split") {
        if (file) {
          const bytes = await blobToUint8(file);
          const hashes = await computeFileChecksums(bytes);
          const magic = detectMagicSignature(bytes, file.name);
          setTextOutput(
            [
              `File: ${file.name} (${formatBytes(bytes.byteLength)})`,
              `Magic Signature: ${magic.description} (${magic.mime})`,
              `CRC-32 : ${hashes.crc32Hex}`,
              `SHA-1  : ${hashes.sha1Hex}`,
              `SHA-256: ${hashes.sha256Hex}`,
              `SHA-512: ${hashes.sha512Hex}`,
            ].join("\n"),
          );
        } else {
          const dummy = new Uint8Array(dummySizeKb * 1024);
          setOutput(makeJobOutput(`dummy-${dummySizeKb}kb.bin`, dummy, "application/octet-stream"));
        }
      } else if (mode === "inspect") {
        if (!file) throw new Error("Upload a binary/APK/Torrent/Office file to inspect.");
        const bytes = await blobToUint8(file);
        if (/\.torrent$/i.test(file.name)) {
          const t = parseTorrentBencode(bytes);
          setTextOutput(
            `Torrent Name: ${t.name ?? "Unknown"}\nAnnounce: ${t.announce ?? "N/A"}\nFiles (${t.files.length}):\n` +
              t.files.map((x) => `- ${x.path} (${formatBytes(x.length)})`).join("\n"),
          );
        } else if (/\.(docx|xlsx|pptx)$/i.test(file.name)) {
          const stripped = stripOfficeMetadataZip(bytes);
          setOutput(makeJobOutput(`clean-${file.name}`, stripped, file.type || "application/zip"));
          setTextOutput("Stripped docProps/core.xml, app.xml & custom.xml author metadata cleanly.");
        } else {
          const info = inspectExecutableOrContainer(bytes, file.name);
          const hex = formatHexDump(bytes, 0, 512);
          setTextOutput(
            `${info.kind}\n${info.summary.join("\n")}` +
              (info.entries ? `\n\nEntries:\n${info.entries.join("\n")}` : "") +
              `\n\nHex Header (first 512 B):\n${hex}`,
          );
        }
      } else if (mode === "docs") {
        if (!file) throw new Error("Upload .eml, .msg, .docx, .odt, .ics, .vcf, .ipynb, or .plist file.");
        const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
        const bytes = await blobToUint8(file);
        if (ext === "eml" || ext === "msg") {
          const parsed = await parseEmailMessage(bytes, ext);
          setTextOutput(
            `Subject: ${parsed.subject}\nFrom: ${parsed.from}\nTo: ${parsed.to}\nDate: ${parsed.date}\nAttachments: ${parsed.attachments.map((a) => `${a.filename} (${formatBytes(a.size)})`).join(", ") || "None"}\n\n${parsed.text}`,
          );
        } else if (ext === "docx" || ext === "odt") {
          setTextOutput(extractDocxOrOdtText(bytes, ext));
        } else {
          const raw = await file.text();
          const kind = ext === "ipynb" || ext === "ics" || ext === "vcf" ? ext : "plist";
          const blocks = parseStructuredTextPreview(raw, kind);
          setTextOutput(blocks.map((b) => `=== ${b.label} ===\n${b.body}`).join("\n\n"));
        }
      } else if (mode === "textfiles") {
        if (!file) throw new Error("Upload a UTF-8 text or code file.");
        const normalized = normalizeTextFileBytes(await blobToUint8(file), {
          stripBom,
          lineEnding: lineEndingTarget,
        });
        setOutput(makeJobOutput(`normalized-${file.name}`, normalized, "text/plain"));
      }

      reportStudioTelemetry(
        {
          toolId: "archive-file-inspector",
          mode,
          status: "done",
          durationMs: Math.round(performance.now() - t0),
          inputBytes: file?.size,
        },
        `[ARCHIVE/FILE] ${mode} finished cleanly`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "File operation failed.");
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
      engineLabel="Pure TypeScript Archives, Checksums & Binary Inspector"
      error={error}
      onDismissError={() => setError(null)}
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-4">
          {((mode === "zip" && zipAction === "make") || mode === "folder") ? (
            <label className="panel-hud flex min-h-[160px] cursor-pointer flex-col items-center justify-center gap-2 rounded-tactile border border-dashed border-primary/40 bg-card/40 p-6 text-center hover:border-primary">
              <Upload className="size-7 text-primary" />
              <span className="font-display text-sm font-bold text-foreground">
                Select Multiple Files ({multiFiles.length} loaded)
              </span>
              <span className="font-mono text-xs text-muted-foreground">
                100% local in-memory packing, SHA-256 duplicate scan & tree overview
              </span>
              <input
                type="file"
                multiple
                className="sr-only"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  if (files.length) setMultiFiles(files);
                }}
              />
            </label>
          ) : (
            <DropZone
              accept="*/*"
              file={file}
              onFile={(f) => {
                setFile(f);
                clearOutput();
              }}
              onClear={() => {
                setFile(null);
                clearOutput();
              }}
              label="Drop Any File, Archive, APK, Binary, or Document"
              hint="Supports ZIP, GZIP, APK, EXE/ELF, Torrent, EML/MSG, DOCX/ODT, ICS/VCF"
            />
          )}

          {folderStats && (
            <div className="panel-hud rounded-tactile border border-border/70 bg-card/50 p-4 space-y-2 font-mono text-xs">
              <p className="font-bold text-neon">
                Total Selected: {formatBytes(folderStats.totalBytes)} · Duplicates: {folderStats.duplicates.length}
              </p>
              {folderStats.duplicates.length > 0 && (
                <div className="rounded bg-amber-500/10 p-2 text-[11px] text-amber-200">
                  {folderStats.duplicates.map((d) => <div key={d}>{d}</div>)}
                </div>
              )}
              <pre className="max-h-40 overflow-auto rounded bg-background/70 p-2.5 text-[10px] text-muted-foreground">
                {folderStats.treeText}
              </pre>
            </div>
          )}

          {zipEntries.length > 0 && (
            <div className="panel-hud rounded-tactile border border-border/70 bg-card/50 p-4 space-y-2 max-h-72 overflow-y-auto">
              <p className="font-mono text-xs font-bold uppercase text-primary">
                Archive Contents ({zipEntries.length})
              </p>
              {zipEntries.slice(0, 80).map((entry) => (
                <div key={entry.name} className="flex items-center justify-between gap-2 rounded-lg bg-background/60 px-2.5 py-1.5 font-mono text-[11px]">
                  <span className="truncate">{entry.name}</span>
                  {!entry.isDir && (
                    <button
                      type="button"
                      onClick={() => {
                        const url = URL.createObjectURL(new Blob([entry.bytes as unknown as BlobPart]));
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = entry.name.split("/").pop() || "file.bin";
                        a.click();
                        setTimeout(() => URL.revokeObjectURL(url), 1000);
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] text-primary"
                    >
                      <Download className="size-3" /> {formatBytes(entry.bytes.byteLength)}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {textOutput && (
            <div className="panel-hud rounded-tactile border border-border/70 bg-card/50 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <p className="font-mono text-xs font-bold uppercase text-neon">Inspection Report</p>
                <button
                  type="button"
                  onClick={() => void setClipboardText(textOutput)}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-border/70 px-2.5 font-mono text-[10px]"
                >
                  <Copy className="size-3" /> Copy
                </button>
              </div>
              <pre className="max-h-80 overflow-auto rounded-xl bg-background/80 p-3 font-mono text-[11px] text-foreground whitespace-pre-wrap">
                {textOutput}
              </pre>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-4">
          <ParamPanel title="Action Parameters">
            {mode === "zip" && (
              <ParamSelect
                label="Archive Action"
                value={zipAction}
                onChange={(v) => setZipAction(v as typeof zipAction)}
                options={[
                  { value: "make", label: "Compress Files -> ZIP Archive" },
                  { value: "extract", label: "Browse & Extract ZIP Entries" },
                  { value: "gzip", label: "GZIP Single File (.gz)" },
                  { value: "gunzip", label: "Decompress GZIP (.gz)" },
                ]}
              />
            )}

            {mode === "folder" && (
              <div className="space-y-2">
                <input
                  type="text"
                  value={renamePrefix}
                  onChange={(e) => setRenamePrefix(e.target.value)}
                  placeholder="Rename prefix (e.g. export-)"
                  className="min-h-[44px] w-full rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={renameFind}
                    onChange={(e) => setRenameFind(e.target.value)}
                    placeholder="Find text"
                    className="min-h-[44px] rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs"
                  />
                  <input
                    type="text"
                    value={renameReplace}
                    onChange={(e) => setRenameReplace(e.target.value)}
                    placeholder="Replace with"
                    className="min-h-[44px] rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs"
                  />
                </div>
              </div>
            )}

            {mode === "split" && !file && (
              <ParamSlider
                label="Dummy Test File Size"
                value={dummySizeKb}
                min={8}
                max={2048}
                step={8}
                display={(v) => `${v} KB`}
                onChange={setDummySizeKb}
              />
            )}

            {mode === "textfiles" && (
              <>
                <ParamToggle label="Remove UTF-8 BOM Header" checked={stripBom} onChange={setStripBom} />
                <ParamSelect
                  label="Line Ending Format"
                  value={lineEndingTarget}
                  onChange={(v) => setLineEndingTarget(v as typeof lineEndingTarget)}
                  options={[
                    { value: "lf", label: "Unix / macOS (LF \\n)" },
                    { value: "crlf", label: "Windows (CRLF \\r\\n)" },
                    { value: "keep", label: "Preserve Existing" },
                  ]}
                />
              </>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRun()}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-tactile bg-gradient-to-r from-primary to-plasma px-5 font-display text-xs font-bold uppercase tracking-[0.18em] text-white shadow-tactile disabled:opacity-45 cursor-pointer"
            >
              {busy ? "Inspecting..." : `Execute ${MODE_OPTIONS.find((m) => m.id === mode)?.label}`}
            </button>
          </ParamPanel>

          {output && <OutputCard output={output} badge="READY" onClear={clearOutput} />}
        </div>
      </div>
    </StudioFrame>
  );
}
