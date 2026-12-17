/**
 * Wave 2 Structured Data, Spreadsheets, YAML/TOML/XML, Geo & Statistics Engine
 * ============================================================================
 * Pure TypeScript + papaparse + js-yaml + smol-toml + read-excel-file + write-excel-file + hyparquet.
 */

import Papa from "papaparse";
import * as yaml from "js-yaml";
import * as TOML from "smol-toml";
import { diffLines } from "diff";

export type DataFormat = "csv" | "tsv" | "json" | "ndjson" | "yaml" | "toml" | "env" | "xml" | "sql" | "html";

export function parseEnvOrIni(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith(";")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, "$2");
    out[key] = val;
  }
  return out;
}

export function serializeEnv(obj: Record<string, unknown>): string {
  return Object.entries(obj)
    .map(([k, v]) => `${k}=${typeof v === "string" && /\s/.test(v) ? JSON.stringify(v) : String(v ?? "")}`)
    .join("\n");
}

export function parseCsvRows(csvText: string, delimiter?: string): {
  headers: string[];
  rows: Record<string, unknown>[];
} {
  const res = Papa.parse<Record<string, unknown>>(csvText.trim(), {
    header: true,
    skipEmptyLines: true,
    ...(delimiter ? { delimiter } : {}),
  });
  return {
    headers: res.meta.fields ?? (res.data[0] ? Object.keys(res.data[0]) : []),
    rows: res.data,
  };
}

export function unparseCsvRows(rows: Record<string, unknown>[], delimiter = ","): string {
  return Papa.unparse(rows, { delimiter });
}

export function rowsToSqlInserts(
  rows: Record<string, unknown>[],
  tableName = "exported_rows",
): string {
  if (rows.length === 0) return "-- Empty dataset";
  const cols = Object.keys(rows[0]);
  const escId = (s: string) => s.replace(/[^a-zA-Z0-9_]/g, "_");
  const fmtVal = (v: unknown) => {
    if (v === null || v === undefined || v === "") return "NULL";
    if (typeof v === "number" || typeof v === "boolean") return String(v);
    return `'${String(v).replace(/'/g, "''")}'`;
  };
  return rows
    .map(
      (r) =>
        `INSERT INTO ${escId(tableName)} (${cols.map(escId).join(", ")}) VALUES (${cols.map((c) => fmtVal(r[c])).join(", ")});`,
    )
    .join("\n");
}

export function rowsToHtmlTable(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "<table></table>";
  const esc = (s: unknown) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  const cols = Object.keys(rows[0]);
  const thead = `<thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>`;
  const tbody = `<tbody>\n${rows
    .map((r) => `  <tr>${cols.map((c) => `<td>${esc(r[c])}</td>`).join("")}</tr>`)
    .join("\n")}\n</tbody>`;
  return `<table>\n${thead}\n${tbody}\n</table>`;
}

/** Lightweight Node & Browser compatible XML <-> JS converter */
export function xmlToObject(xml: string): Record<string, unknown> {
  const clean = xml.replace(/<\?[\s\S]*?\?>/g, "").replace(/<!--[\s\S]*?-->/g, "").trim();
  const rootMatch = clean.match(/^<([a-zA-Z0-9_:-]+)[^>]*>([\s\S]*)<\/\1>$/);
  if (!rootMatch) return { text: clean };

  const parseChildren = (body: string): unknown => {
    const items: Record<string, unknown> = {};
    const tagRe = /<([a-zA-Z0-9_:-]+)[^>]*>([\s\S]*?)<\/\1>/g;
    let match: RegExpExecArray | null;
    let found = false;
    while ((match = tagRe.exec(body)) !== null) {
      found = true;
      const [, tag, inner] = match;
      const val = parseChildren(inner);
      if (items[tag] !== undefined) {
        if (Array.isArray(items[tag])) (items[tag] as unknown[]).push(val);
        else items[tag] = [items[tag], val];
      } else {
        items[tag] = val;
      }
    }
    return found ? items : body.trim();
  };

  return { [rootMatch[1]]: parseChildren(rootMatch[2]) };
}

export function objectToXml(obj: unknown, rootTag = "root"): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const render = (val: unknown, key: string, indent = 0): string => {
    const pad = "  ".repeat(indent);
    const safeTag = key.replace(/[^a-zA-Z0-9_:-]/g, "_") || "item";
    if (Array.isArray(val)) {
      return val.map((item) => render(item, safeTag, indent)).join("\n");
    }
    if (val && typeof val === "object") {
      const inner = Object.entries(val as Record<string, unknown>)
        .map(([k, v]) => render(v, k, indent + 1))
        .join("\n");
      return `${pad}<${safeTag}>\n${inner}\n${pad}</${safeTag}>`;
    }
    return `${pad}<${safeTag}>${esc(String(val ?? ""))}</${safeTag}>`;
  };
  return render(obj, rootTag, 0);
}

export function convertDataFormat(input: string, from: DataFormat, to: DataFormat): string {
  let data: unknown;
  const trimmed = input.trim();

  if (from === "csv") data = parseCsvRows(trimmed, ",").rows;
  else if (from === "tsv") data = parseCsvRows(trimmed, "\t").rows;
  else if (from === "ndjson") data = trimmed.split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
  else if (from === "yaml") data = yaml.load(trimmed);
  else if (from === "toml") data = TOML.parse(trimmed);
  else if (from === "env") data = parseEnvOrIni(trimmed);
  else if (from === "xml") data = xmlToObject(trimmed);
  else data = JSON.parse(trimmed);

  const asRows = (): Record<string, unknown>[] => {
    if (Array.isArray(data)) return data as Record<string, unknown>[];
    if (data && typeof data === "object") return [data as Record<string, unknown>];
    return [{ value: data }];
  };

  if (to === "json") return JSON.stringify(data, null, 2);
  if (to === "ndjson") return asRows().map((r) => JSON.stringify(r)).join("\n");
  if (to === "csv") return unparseCsvRows(asRows(), ",");
  if (to === "tsv") return unparseCsvRows(asRows(), "\t");
  if (to === "yaml") return yaml.dump(data);
  if (to === "toml") {
    const obj = Array.isArray(data) ? { items: data } : ((data ?? {}) as Record<string, unknown>);
    return TOML.stringify(obj as Record<string, TOML.TomlPrimitive>);
  }
  if (to === "env") return serializeEnv((Array.isArray(data) ? data[0] ?? {} : data) as Record<string, unknown>);
  if (to === "xml") return objectToXml(Array.isArray(data) ? { row: data } : data, "dataset");
  if (to === "sql") return rowsToSqlInserts(asRows());
  if (to === "html") return rowsToHtmlTable(asRows());
  return JSON.stringify(data, null, 2);
}

export function flattenJsonObject(obj: unknown, prefix = "", out: Record<string, unknown> = {}): Record<string, unknown> {
  if (obj && typeof obj === "object" && !Array.isArray(obj)) {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      flattenJsonObject(v, prefix ? `${prefix}.${k}` : k, out);
    }
  } else if (Array.isArray(obj)) {
    obj.forEach((v, idx) => flattenJsonObject(v, `${prefix}[${idx}]`, out));
  } else {
    out[prefix || "value"] = obj;
  }
  return out;
}

export function unflattenJsonObject(flat: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(flat)) {
    const parts = key.replace(/\[(\d+)\]/g, ".$1").split(".");
    let cur: Record<string, unknown> = result;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i];
      if (!cur[p] || typeof cur[p] !== "object") cur[p] = {};
      cur = cur[p] as Record<string, unknown>;
    }
    cur[parts[parts.length - 1]] = val;
  }
  return result;
}

export function cleanDeduplicateCsv(
  csvText: string,
  opts: { dedupe?: boolean; fillMissing?: string; transpose?: boolean; limit?: number },
): string {
  const parsed = parseCsvRows(csvText);
  let rows = parsed.rows.map((r) => {
    const copy: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(r)) {
      const cleaned = typeof v === "string" ? v.trim() : v;
      copy[k.trim()] = (cleaned === "" || cleaned === undefined || cleaned === null) && opts.fillMissing !== undefined
        ? opts.fillMissing
        : cleaned;
    }
    return copy;
  });

  if (opts.dedupe) {
    const seen = new Set<string>();
    rows = rows.filter((r) => {
      const sig = JSON.stringify(r);
      if (seen.has(sig)) return false;
      seen.add(sig);
      return true;
    });
  }
  if (opts.limit && opts.limit > 0) rows = rows.slice(0, opts.limit);
  if (opts.transpose && rows.length > 0) {
    const cols = Object.keys(rows[0]);
    const transposed = cols.map((col) => {
      const entry: Record<string, unknown> = { column: col };
      rows.forEach((r, idx) => {
        entry[`row_${idx + 1}`] = r[col];
      });
      return entry;
    });
    return unparseCsvRows(transposed);
  }
  return unparseCsvRows(rows);
}

export function buildCsvPivotSummary(csvText: string, groupCol: string, valueCol?: string): {
  group: string;
  count: number;
  sum: number;
  avg: number;
}[] {
  const { rows, headers } = parseCsvRows(csvText);
  const gCol = headers.includes(groupCol) ? groupCol : headers[0];
  if (!gCol) return [];
  const buckets = new Map<string, { count: number; sum: number }>();
  for (const r of rows) {
    const key = String(r[gCol] ?? "(empty)");
    const val = valueCol ? Number.parseFloat(String(r[valueCol] ?? 0)) || 0 : 1;
    const prev = buckets.get(key) ?? { count: 0, sum: 0 };
    buckets.set(key, { count: prev.count + 1, sum: prev.sum + val });
  }
  return [...buckets.entries()].map(([group, st]) => ({
    group,
    count: st.count,
    sum: Math.round(st.sum * 1000) / 1000,
    avg: Math.round((st.sum / st.count) * 1000) / 1000,
  }));
}

export function generateMockDataset(count = 15): Record<string, unknown>[] {
  const cities = ["Tokyo", "Zurich", "Austin", "Seoul", "Toronto", "Berlin", "Singapore"];
  const roles = ["Engineer", "Designer", "Analyst", "Producer", "Architect"];
  return Array.from({ length: count }, (_, idx) => ({
    id: idx + 1,
    name: `User ${String(idx + 1).padStart(2, "0")}`,
    email: `member${idx + 1}@example.org`,
    city: cities[idx % cities.length],
    role: roles[idx % roles.length],
    score: 70 + ((idx * 17) % 30),
    active: idx % 3 !== 0,
  }));
}

export function computeStatisticsSummary(numbers: number[], percentile = 95) {
  if (numbers.length === 0) {
    return { count: 0, sum: 0, mean: 0, median: 0, min: 0, max: 0, stdDev: 0, percentileValue: 0 };
  }
  const sorted = [...numbers].sort((a, b) => a - b);
  const count = sorted.length;
  const sum = sorted.reduce((s, x) => s + x, 0);
  const mean = sum / count;
  const median = count % 2 === 1 ? sorted[(count - 1) / 2] : (sorted[count / 2 - 1] + sorted[count / 2]) / 2;
  const variance = sorted.reduce((s, x) => s + (x - mean) ** 2, 0) / count;
  const pIdx = Math.min(count - 1, Math.max(0, Math.ceil((percentile / 100) * count) - 1));
  return {
    count,
    sum,
    mean,
    median,
    min: sorted[0],
    max: sorted[count - 1],
    stdDev: Math.sqrt(variance),
    percentileValue: sorted[pIdx],
  };
}

export function computeLinearRegression(points: { x: number; y: number }[]) {
  const n = points.length;
  if (n < 2) return { slope: 0, intercept: 0, r2: 0 };
  const sumX = points.reduce((s, p) => s + p.x, 0);
  const sumY = points.reduce((s, p) => s + p.y, 0);
  const sumXY = points.reduce((s, p) => s + p.x * p.y, 0);
  const sumXX = points.reduce((s, p) => s + p.x * p.x, 0);
  const denom = n * sumXX - sumX * sumX;
  const slope = denom === 0 ? 0 : (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  const meanY = sumY / n;
  const ssTot = points.reduce((s, p) => s + (p.y - meanY) ** 2, 0);
  const ssRes = points.reduce((s, p) => s + (p.y - (slope * p.x + intercept)) ** 2, 0);
  return { slope, intercept, r2: ssTot === 0 ? 1 : 1 - ssRes / ssTot };
}

export async function buildXlsxBlobFromRows(rows: Record<string, unknown>[]): Promise<Blob> {
  const writeXlsxFile = (await import("write-excel-file/universal")).default;
  const cols = rows.length > 0 ? Object.keys(rows[0]) : ["value"];
  const sheetData = [
    cols.map((c) => ({ value: c, fontWeight: "bold" as const })),
    ...rows.map((r) =>
      cols.map((c) => {
        const v = r[c];
        if (typeof v === "number" || typeof v === "boolean") return { value: v };
        return { value: v === null || v === undefined ? "" : String(v) };
      }),
    ),
  ];
  const result = await writeXlsxFile(sheetData);
  if (result && typeof (result as { toBlob?: () => Promise<Blob> }).toBlob === "function") {
    return await (result as { toBlob: () => Promise<Blob> }).toBlob();
  }
  return result as unknown as Blob;
}

export async function readXlsxBufferToRows(file: File | Blob): Promise<Record<string, unknown>[]> {
  const { readSheet } = await import("read-excel-file/universal");
  const rows = await readSheet(file);
  if (!rows.length) return [];
  const headers = rows[0].map((c, idx) => String(c ?? `col_${idx + 1}`));
  return rows.slice(1).map((r) => {
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      obj[h] = r[idx] ?? "";
    });
    return obj;
  });
}

export async function readParquetBufferToRows(buf: ArrayBuffer): Promise<Record<string, unknown>[]> {
  const { parquetReadObjects } = await import("hyparquet");
  return await parquetReadObjects({ file: buf });
}

export { diffLines };
