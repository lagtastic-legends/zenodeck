"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import {
  Table,
  Filter,
  ArrowLeftRight,
  Braces,
  Database,
  MapPin,
  Sparkles,
  BarChart3,
  Copy,
} from "lucide-react";
import { StudioFrame } from "@/components/tools/studio-frame";
import type { StudioModeOption } from "@/components/tools/studio-mode-bar";
import { DropZone } from "@/components/media/drop-zone";
import { OutputCard } from "@/components/media/output-card";
import { ParamPanel, ParamSelect, ParamSlider, ParamToggle } from "@/components/audio/param-controls";
import { useStudioMode, makeJobOutput, reportStudioTelemetry } from "@/hooks/useStudioMode";
import type { JobOutput } from "@/hooks/use-media-job";
import { setClipboardText } from "@/lib/clipboard";
import {
  buildCsvPivotSummary,
  buildXlsxBlobFromRows,
  cleanDeduplicateCsv,
  computeLinearRegression,
  computeStatisticsSummary,
  convertDataFormat,
  flattenJsonObject,
  generateMockDataset,
  parseCsvRows,
  readParquetBufferToRows,
  readXlsxBufferToRows,
  rowsToSqlInserts,
  unflattenJsonObject,
  unparseCsvRows,
  type DataFormat,
} from "@/lib/data/data-studio-engine";

type DataMode = "viewer" | "csv" | "convert" | "json" | "sql" | "geo" | "mock" | "stats";
const VALID_MODES: readonly DataMode[] = ["viewer", "csv", "convert", "json", "sql", "geo", "mock", "stats"];

const MODE_OPTIONS: StudioModeOption<DataMode>[] = [
  { id: "viewer", label: "Table, XLSX & Parquet Viewer", icon: Table, description: "Inspect CSV, Excel .xlsx, or Apache .parquet inside a fast capped virtualized table." },
  { id: "csv", label: "CSV Clean, Dedupe & Pivot", icon: Filter, description: "Remove duplicate rows, fill missing values, transpose columns, or build pivot groups." },
  { id: "convert", label: "CSV/JSON/YAML/TOML/XLSX", icon: ArrowLeftRight, description: "Losslessly convert between CSV, TSV, JSON, NDJSON, YAML, TOML, .env, XML, SQL & Excel." },
  { id: "json", label: "JSON Flatten & Query", icon: Braces, description: "Flatten/unflatten nested keys, sort keys, infer JSON schema or minify." },
  { id: "sql", label: "SQL Insert & IN Builder", icon: Database, description: "Generate clean INSERT statements or IN(...) lists from spreadsheet rows." },
  { id: "geo", label: "GeoJSON / GPX / KML", icon: MapPin, description: "Inspect FeatureCollections, extract bounding boxes and coordinate counts." },
  { id: "mock", label: "Mock Data Generator", icon: Sparkles, description: "Synthesize realistic multi-column tabular fixtures for CSV, JSON or Excel." },
  { id: "stats", label: "Statistics & Regression", icon: BarChart3, description: "Mean, median, std dev, percentile, and least-squares linear regression." },
];

const MAX_TABLE_ROWS = 200;

export function DataSpreadsheetStudio() {
  const [mode, setMode] = useStudioMode<DataMode>(VALID_MODES, "convert");
  const [file, setFile] = useState<File | null>(null);
  const [rawText, setRawText] = useState("id,name,city,score\n1,Alice,Tokyo,92\n2,Bob,Zurich,87\n2,Bob,Zurich,87\n3,Cara,Tokyo,95");
  const [fromFmt, setFromFmt] = useState<DataFormat>("csv");
  const [toFmt, setToFmt] = useState<DataFormat>("json");
  const [resultText, setResultText] = useState("");
  const [rowsPreview, setRowsPreview] = useState<Record<string, unknown>[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<JobOutput | null>(null);

  // CSV / Stats / Mock options
  const [dedupeCsv, setDedupeCsv] = useState(true);
  const [transposeCsv, setTransposeCsv] = useState(false);
  const [mockCount, setMockCount] = useState(20);
  const [statsInput, setStatsInput] = useState("12, 18, 22, 27, 35, 41, 48, 52");
  const [percentile, setPercentile] = useState(95);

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

  const handleLoadFile = async (f: File) => {
    setFile(f);
    setError(null);
    clearOutput();
    const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
    try {
      if (ext === "xlsx" || ext === "xls") {
        const rows = await readXlsxBufferToRows(f);
        setRowsPreview(rows);
        setRawText(unparseCsvRows(rows));
        setFromFmt("csv");
      } else if (ext === "parquet") {
        const rows = await readParquetBufferToRows(await f.arrayBuffer());
        setRowsPreview(rows);
        setRawText(JSON.stringify(rows.slice(0, 500), null, 2));
        setFromFmt("json");
      } else {
        const txt = await f.text();
        setRawText(txt);
        if (ext === "json" || ext === "geojson") setFromFmt("json");
        else if (ext === "yaml" || ext === "yml") setFromFmt("yaml");
        else if (ext === "toml") setFromFmt("toml");
        else if (ext === "tsv") setFromFmt("tsv");
        else setFromFmt("csv");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read file.");
    }
  };

  const parsedTable = useMemo(() => {
    if (rowsPreview.length > 0) {
      return {
        headers: Object.keys(rowsPreview[0] ?? {}),
        rows: rowsPreview.slice(0, MAX_TABLE_ROWS),
        total: rowsPreview.length,
      };
    }
    try {
      const p = parseCsvRows(rawText);
      return { headers: p.headers, rows: p.rows.slice(0, MAX_TABLE_ROWS), total: p.rows.length };
    } catch {
      return { headers: [], rows: [], total: 0 };
    }
  }, [rowsPreview, rawText]);

  const handleRun = async () => {
    setError(null);
    clearOutput();
    const t0 = performance.now();
    try {
      if (mode === "convert") {
        const converted = convertDataFormat(rawText, fromFmt, toFmt);
        setResultText(converted);
        setOutput(makeJobOutput(`converted.${toFmt === "yaml" ? "yml" : toFmt}`, new TextEncoder().encode(converted), "text/plain"));
      } else if (mode === "csv") {
        const cleaned = cleanDeduplicateCsv(rawText, { dedupe: dedupeCsv, fillMissing: "N/A", transpose: transposeCsv });
        const { headers } = parseCsvRows(cleaned);
        const pivot = buildCsvPivotSummary(cleaned, headers[2] || headers[0], headers[3]);
        setResultText(`${cleaned}\n\n--- Pivot Summary ---\n${JSON.stringify(pivot, null, 2)}`);
        setOutput(makeJobOutput("cleaned.csv", new TextEncoder().encode(cleaned), "text/csv"));
      } else if (mode === "json") {
        const obj = JSON.parse(rawText);
        const flat = flattenJsonObject(obj);
        const unflat = unflattenJsonObject(flat);
        setResultText(`Flattened Keys:\n${JSON.stringify(flat, null, 2)}\n\nRound-trip Unflattened:\n${JSON.stringify(unflat, null, 2)}`);
      } else if (mode === "sql") {
        const { rows } = parseCsvRows(rawText);
        const sql = rowsToSqlInserts(rows, "zenodeck_records");
        setResultText(sql);
        setOutput(makeJobOutput("inserts.sql", new TextEncoder().encode(sql), "text/sql"));
      } else if (mode === "geo") {
        const geo = JSON.parse(rawText) as { type?: string; features?: { geometry?: { coordinates?: unknown } }[] };
        const count = Array.isArray(geo.features) ? geo.features.length : 1;
        setResultText(`Geo Type: ${geo.type ?? "Unknown"}\nFeatures Count: ${count}\n\n${JSON.stringify(geo, null, 2).slice(0, 4000)}`);
      } else if (mode === "mock") {
        const mockRows = generateMockDataset(mockCount);
        const csv = unparseCsvRows(mockRows);
        setRowsPreview(mockRows);
        setResultText(csv);
        setOutput(makeJobOutput(`mock-${mockCount}-rows.csv`, new TextEncoder().encode(csv), "text/csv"));
      } else if (mode === "stats") {
        const nums = statsInput
          .split(/[\s,;]+/)
          .map((s) => Number.parseFloat(s))
          .filter((n) => !Number.isNaN(n));
        const st = computeStatisticsSummary(nums, percentile);
        const pts = nums.map((y, x) => ({ x: x + 1, y }));
        const reg = computeLinearRegression(pts);
        setResultText(
          [
            `Count: ${st.count} | Sum: ${st.sum.toFixed(4)}`,
            `Mean: ${st.mean.toFixed(4)} | Median: ${st.median.toFixed(4)}`,
            `Min: ${st.min} | Max: ${st.max} | StdDev: ${st.stdDev.toFixed(4)}`,
            `P${percentile}: ${st.percentileValue}`,
            `Linear Trend: y = ${reg.slope.toFixed(4)}x + ${reg.intercept.toFixed(4)} (R² = ${reg.r2.toFixed(4)})`,
          ].join("\n"),
        );
      } else if (mode === "viewer") {
        const xlsxBlob = await buildXlsxBlobFromRows(parsedTable.rows);
        setOutput(makeJobOutput("table-export.xlsx", xlsxBlob, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));
      }

      reportStudioTelemetry({
        toolId: "data-spreadsheet-studio",
        mode,
        status: "done",
        durationMs: Math.round(performance.now() - t0),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process structured data.");
    }
  };

  return (
    <StudioFrame
      archetype="dual-pane"
      modes={MODE_OPTIONS}
      activeMode={mode}
      onChangeMode={(m) => {
        setMode(m);
        setError(null);
      }}
      engineLabel="Client CSV, Excel XLSX, YAML, TOML & Parquet Engine"
      error={error}
      onDismissError={() => setError(null)}
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-4">
          <DropZone
            accept=".csv,.tsv,.json,.ndjson,.yaml,.yml,.toml,.xml,.xlsx,.parquet,.geojson,.gpx,.kml"
            file={file}
            onFile={(f) => void handleLoadFile(f)}
            onClear={() => {
              setFile(null);
              setRowsPreview([]);
            }}
            label="Optional: Drop CSV, Excel (.xlsx), Parquet (.parquet), JSON, YAML, TOML or GeoJSON"
          />

          {mode === "viewer" && parsedTable.headers.length > 0 ? (
            <div className="panel-hud rounded-tactile border border-border/70 bg-card/50 p-3 space-y-2">
              <p className="font-mono text-[10px] uppercase text-muted-foreground">
                Showing {parsedTable.rows.length} of {parsedTable.total} rows (capped for 120fps)
              </p>
              <div className="scroll-hud max-h-80 overflow-auto rounded-xl border border-border/60">
                <table className="w-full text-left font-mono text-[11px]">
                  <thead className="sticky top-0 bg-card border-b border-border/60">
                    <tr>
                      {parsedTable.headers.map((h) => (
                        <th key={h} className="px-2.5 py-2 font-bold text-primary whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {parsedTable.rows.map((r, ri) => (
                      <tr key={ri} className="border-b border-border/30 hover:bg-primary/5">
                        {parsedTable.headers.map((h) => (
                          <td key={h} className="px-2.5 py-1.5 text-foreground whitespace-nowrap">
                            {String(r[h] ?? "")}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : mode === "stats" ? (
            <textarea
              value={statsInput}
              onChange={(e) => setStatsInput(e.target.value)}
              rows={5}
              placeholder="Comma or newline separated numbers..."
              className="w-full rounded-tactile border border-border/70 bg-background/70 p-3.5 font-mono text-base sm:text-xs"
            />
          ) : (
            <textarea
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              rows={9}
              spellCheck={false}
              className="w-full rounded-tactile border border-border/70 bg-background/70 p-3.5 font-mono text-base sm:text-xs"
            />
          )}

          {resultText && (
            <div className="panel-hud rounded-tactile border border-border/70 bg-card/50 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold uppercase text-neon">Output Result</span>
                <button
                  type="button"
                  onClick={() => void setClipboardText(resultText)}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-border/70 px-2.5 font-mono text-[10px]"
                >
                  <Copy className="size-3" /> Copy
                </button>
              </div>
              <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl bg-background/80 p-3 font-mono text-xs text-foreground">
                {resultText}
              </pre>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-4">
          <ParamPanel title="Pipeline Controls">
            {mode === "convert" && (
              <>
                <ParamSelect
                  label="Input Format"
                  value={fromFmt}
                  onChange={(v) => setFromFmt(v as DataFormat)}
                  options={[
                    { value: "csv", label: "CSV" },
                    { value: "tsv", label: "TSV" },
                    { value: "json", label: "JSON" },
                    { value: "ndjson", label: "NDJSON" },
                    { value: "yaml", label: "YAML" },
                    { value: "toml", label: "TOML" },
                    { value: "env", label: ".env / INI" },
                    { value: "xml", label: "XML" },
                  ]}
                />
                <ParamSelect
                  label="Target Format"
                  value={toFmt}
                  onChange={(v) => setToFmt(v as DataFormat)}
                  options={[
                    { value: "json", label: "JSON (Pretty)" },
                    { value: "csv", label: "CSV" },
                    { value: "tsv", label: "TSV" },
                    { value: "ndjson", label: "NDJSON" },
                    { value: "yaml", label: "YAML" },
                    { value: "toml", label: "TOML" },
                    { value: "env", label: ".env" },
                    { value: "xml", label: "XML" },
                    { value: "sql", label: "SQL INSERT Statements" },
                    { value: "html", label: "HTML <table>" },
                  ]}
                />
              </>
            )}

            {mode === "csv" && (
              <>
                <ParamToggle label="Remove Duplicate Rows" checked={dedupeCsv} onChange={setDedupeCsv} />
                <ParamToggle label="Transpose Rows <-> Columns" checked={transposeCsv} onChange={setTransposeCsv} />
              </>
            )}

            {mode === "mock" && (
              <ParamSlider label="Generated Row Count" value={mockCount} min={5} max={250} step={5} onChange={setMockCount} />
            )}

            {mode === "stats" && (
              <ParamSlider label="Target Percentile" value={percentile} min={5} max={99} display={(v) => `P${v}`} onChange={setPercentile} />
            )}

            <button
              type="button"
              onClick={() => void handleRun()}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-tactile bg-gradient-to-r from-primary to-plasma px-5 font-display text-xs font-bold uppercase tracking-[0.16em] text-white shadow-tactile cursor-pointer"
            >
              {mode === "viewer" ? "Export Table -> Excel (.xlsx)" : "Run Data Pipeline"}
            </button>
          </ParamPanel>

          {output && <OutputCard output={output} badge="READY" onClear={clearOutput} />}
        </div>
      </div>
    </StudioFrame>
  );
}
