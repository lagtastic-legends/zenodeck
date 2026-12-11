/**
 * Wave 2 Developer Formatter, Codecs, Regex, Cron, SemVer & CIDR Network Engine
 * ============================================================================
 * Pure TypeScript + js-beautify + sql-formatter + diff + WebCrypto.
 */

import beautify from "js-beautify";
import { format as formatSql } from "sql-formatter";
import { diffLines } from "diff";

export type CodeLanguage = "json" | "javascript" | "html" | "css" | "sql" | "xml" | "graphql";

export function formatCodeSnippet(code: string, lang: CodeLanguage, minify = false): string {
  const src = code.trim();
  if (!src) return "";

  if (lang === "json") {
    const parsed = JSON.parse(src);
    return JSON.stringify(parsed, null, minify ? undefined : 2);
  }
  if (lang === "sql") {
    if (minify) {
      return src.replace(/--.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").trim();
    }
    return formatSql(src, { language: "sql", tabWidth: 2, keywordCase: "upper" });
  }
  if (lang === "html" || lang === "xml") {
    if (minify) {
      return src.replace(/<!--[\s\S]*?-->/g, "").replace(/>\s+</g, "><").replace(/\s+/g, " ").trim();
    }
    return beautify.html(src, { indent_size: 2, preserve_newlines: false });
  }
  if (lang === "css") {
    if (minify) {
      return src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\s*([{}:;,>+~])\s*/g, "$1")
        .replace(/;}/g, "}")
        .trim();
    }
    return beautify.css(src, { indent_size: 2 });
  }
  if (lang === "graphql") {
    if (minify) return src.replace(/#.*$/gm, "").replace(/\s+/g, " ").trim();
    let depth = 0;
    const tokens = src.replace(/\s*([{}():])\s*/g, " $1 ").trim().split(/\s+/);
    const lines: string[] = [];
    let current = "";
    for (const tok of tokens) {
      if (tok === "{") {
        lines.push(`${"  ".repeat(depth)}${current.trim()} {`);
        depth++;
        current = "";
      } else if (tok === "}") {
        if (current.trim()) lines.push(`${"  ".repeat(depth)}${current.trim()}`);
        depth = Math.max(0, depth - 1);
        lines.push(`${"  ".repeat(depth)}}`);
        current = "";
      } else {
        current += (current ? " " : "") + tok;
      }
    }
    if (current.trim()) lines.push(current.trim());
    return lines.join("\n");
  }
  // javascript / ts
  if (minify) {
    return src.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").trim();
  }
  return beautify.js(src, { indent_size: 2 });
}

export function computeLineDiffReport(a: string, b: string): {
  changes: { added?: boolean; removed?: boolean; value: string }[];
  unified: string;
} {
  const changes = diffLines(a, b);
  const unified = changes
    .map((part) => {
      const prefix = part.added ? "+ " : part.removed ? "- " : "  ";
      return part.value
        .replace(/\n$/, "")
        .split("\n")
        .map((l) => `${prefix}${l}`)
        .join("\n");
    })
    .join("\n");
  return { changes, unified };
}

export function jsonToTypeScriptInterface(jsonStr: string, rootName = "RootObject"): string {
  const parsed = JSON.parse(jsonStr);
  const interfaces: string[] = [];

  const infer = (val: unknown, name: string): string => {
    if (val === null) return "null";
    if (Array.isArray(val)) {
      if (val.length === 0) return "unknown[]";
      return `${infer(val[0], `${name}Item`)}[]`;
    }
    if (typeof val === "object") {
      const lines = Object.entries(val as Record<string, unknown>).map(([k, v]) => {
        const safeKey = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(k) ? k : JSON.stringify(k);
        return `  ${safeKey}: ${infer(v, k.charAt(0).toUpperCase() + k.slice(1))};`;
      });
      interfaces.push(`export interface ${name} {\n${lines.join("\n")}\n}`);
      return name;
    }
    return typeof val;
  };

  const rootType = infer(parsed, rootName);
  if (interfaces.length === 0) return `export type ${rootName} = ${rootType};`;
  return interfaces.join("\n\n");
}

export function htmlToJsx(html: string): string {
  return html
    .replace(/\bclass=/g, "className=")
    .replace(/\bfor=/g, "htmlFor=")
    .replace(/\btabindex=/gi, "tabIndex=")
    .replace(/\breadonly\b/gi, "readOnly")
    .replace(/<(br|hr|img|input|meta|link)([^>]*?)(?<!\/)>/gi, "<$1$2 />")
    .replace(/<!--([\s\S]*?)-->/g, "{/*$1*/}");
}

export function stripTypeScriptTypes(tsCode: string): string {
  return tsCode
    .replace(/^\s*(export\s+)?(interface|type)\s+[A-Za-z0-9_]+\s*(=[^;]+;|\{[\s\S]*?\}\s*)/gm, "")
    .replace(/\s+as\s+[A-Za-z0-9_<>[\]|& ]+/g, "")
    .replace(/:\s*(string|number|boolean|unknown|any|void|null|undefined)(\[\])?/g, "")
    .trim();
}

export function calculateCssSpecificity(selector: string): {
  a: number;
  b: number;
  c: number;
  tuple: string;
} {
  const clean = selector.trim().replace(/::?[a-zA-Z-]+(\([^)]*\))?/g, (m) => {
    if (m.startsWith("::")) return " e"; // pseudo-element -> C
    return " .x"; // pseudo-class -> B
  });
  const ids = (clean.match(/#[a-zA-Z0-9_-]+/g) ?? []).length;
  const classesAttrs = (clean.match(/\.[a-zA-Z0-9_-]+|\[[^\]]+\]/g) ?? []).length;
  const elements = (clean.replace(/#[a-zA-Z0-9_-]+|\.[a-zA-Z0-9_-]+|\[[^\]]+\]/g, " ").match(/\b[a-zA-Z][a-zA-Z0-9-]*\b/g) ?? []).length;
  return { a: ids, b: classesAttrs, c: elements, tuple: `(${ids}, ${classesAttrs}, ${elements})` };
}

/* ------------------------------------------------------------------ */
/* Encodings & Codecs                                                  */
/* ------------------------------------------------------------------ */

const BASE32_ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const BASE58_ALPHA = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function encodeBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function decodeBase64Utf8(b64: string): string {
  const normalized = b64.trim().replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(normalized);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function encodeBase32(bytes: Uint8Array): string {
  let bits = 0, value = 0, output = "";
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHA[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHA[(value << (5 - bits)) & 31];
  while (output.length % 8 !== 0) output += "=";
  return output;
}

export function decodeBase32(str: string): Uint8Array {
  const clean = str.toUpperCase().replace(/=+$/, "").replace(/\s+/g, "");
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHA.indexOf(ch);
    if (idx === -1) throw new Error(`Invalid Base32 char: ${ch}`);
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

export function encodeBase58(bytes: Uint8Array): string {
  const zero = BigInt(0);
  const shift = BigInt(8);
  const fiftyEight = BigInt(58);
  let num = zero;
  for (const b of bytes) num = (num << shift) + BigInt(b);
  let res = "";
  while (num > zero) {
    const mod = Number(num % fiftyEight);
    res = BASE58_ALPHA[mod] + res;
    num /= fiftyEight;
  }
  for (const b of bytes) {
    if (b === 0) res = "1" + res;
    else break;
  }
  return res || "1";
}

export function textToRadix(text: string, radix: 2 | 8 | 16 | 10): string {
  const bytes = new TextEncoder().encode(text);
  const padLen = radix === 2 ? 8 : radix === 8 ? 3 : radix === 16 ? 2 : 1;
  return Array.from(bytes)
    .map((b) => b.toString(radix).padStart(padLen, "0"))
    .join(" ");
}

export function hexToTextUtf8(hexStr: string): string {
  const clean = hexStr.replace(/[^0-9a-fA-F]/g, "");
  if (clean.length % 2 !== 0) throw new Error("Hex length must be even.");
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < clean.length; i += 2) {
    bytes[i / 2] = Number.parseInt(clean.slice(i, i + 2), 16);
  }
  return new TextDecoder().decode(bytes);
}

export function generateNanoId(len = 21): string {
  const alpha = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_-";
  const rnd = new Uint8Array(len);
  globalThis.crypto.getRandomValues(rnd);
  return Array.from(rnd, (b) => alpha[b & 63]).join("");
}

export function chmodToSymbolic(octalStr: string): { octal: string; symbolic: string } {
  const clean = octalStr.trim().replace(/[^0-7]/g, "").slice(-3).padStart(3, "0");
  const tri = (d: number) => `${d & 4 ? "r" : "-"}${d & 2 ? "w" : "-"}${d & 1 ? "x" : "-"}`;
  return {
    octal: clean,
    symbolic: `${tri(Number(clean[0]))}${tri(Number(clean[1]))}${tri(Number(clean[2]))}`,
  };
}

/* ------------------------------------------------------------------ */
/* Regex, Cron, SemVer, IPv4 CIDR & HTTP Helpers                       */
/* ------------------------------------------------------------------ */

export function testRegexMatches(pattern: string, flags: string, input: string): {
  matches: { index: number; fullMatch: string; groups: string[] }[];
  explanation: string[];
} {
  const safeFlags = flags.includes("g") ? flags : `${flags}g`;
  const re = new RegExp(pattern, safeFlags);
  const matches: { index: number; fullMatch: string; groups: string[] }[] = [];
  let guard = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(input)) !== null && guard++ < 500) {
    matches.push({ index: m.index, fullMatch: m[0], groups: m.slice(1).map((g) => g ?? "") });
    if (m[0].length === 0) re.lastIndex++;
  }
  const explanation: string[] = [];
  if (pattern.includes("^")) explanation.push("`^` Matches start of string/line");
  if (pattern.includes("$")) explanation.push("`$` Matches end of string/line");
  if (pattern.includes("\\d")) explanation.push("`\\d` Matches any digit (0-9)");
  if (pattern.includes("\\w")) explanation.push("`\\w` Matches word character (a-zA-Z0-9_)");
  if (pattern.includes("\\s")) explanation.push("`\\s` Matches whitespace");
  if (/\((?!\?)/.test(pattern)) explanation.push("`(...)` Capturing group");
  if (pattern.includes("+")) explanation.push("`+` Matches 1 or more times");
  if (pattern.includes("*")) explanation.push("`*` Matches 0 or more times");
  return { matches, explanation };
}

export function describeCronExpression(expr: string): string {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) return "Expected standard 5-field cron: <minute> <hour> <dom> <month> <dow>";
  const [min, hr, dom, mon, dow] = parts;
  return `Runs at minute [${min}], hour [${hr}], day-of-month [${dom}], month [${mon}], day-of-week [${dow}]`;
}

export function ipv4ToInt(ip: string): number {
  const octets = ip.trim().split(".").map((n) => Number.parseInt(n, 10));
  if (octets.length !== 4 || octets.some((o) => Number.isNaN(o) || o < 0 || o > 255)) {
    throw new Error(`Invalid IPv4 address: ${ip}`);
  }
  return (((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0);
}

export function intToIpv4(num: number): string {
  return [(num >>> 24) & 255, (num >>> 16) & 255, (num >>> 8) & 255, num & 255].join(".");
}

export function computeIpv4Subnet(cidrInput: string): {
  network: string;
  broadcast: string;
  netmask: string;
  firstHost: string;
  lastHost: string;
  usableHosts: number;
  prefix: number;
} {
  const [ipPart, rawPrefix] = cidrInput.trim().split("/");
  const prefix = rawPrefix === undefined ? 24 : Math.min(32, Math.max(0, Number.parseInt(rawPrefix, 10)));
  const ipNum = ipv4ToInt(ipPart);
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const networkNum = (ipNum & mask) >>> 0;
  const broadcastNum = (networkNum | (~mask >>> 0)) >>> 0;
  const total = Math.pow(2, 32 - prefix);
  const usable = prefix >= 31 ? total : Math.max(0, total - 2);
  return {
    network: intToIpv4(networkNum),
    broadcast: intToIpv4(broadcastNum),
    netmask: intToIpv4(mask),
    firstHost: prefix >= 31 ? intToIpv4(networkNum) : intToIpv4((networkNum + 1) >>> 0),
    lastHost: prefix >= 31 ? intToIpv4(broadcastNum) : intToIpv4((broadcastNum - 1) >>> 0),
    usableHosts: usable,
    prefix,
  };
}

export function generateCurlAndFetchSnippets(
  url: string,
  method = "GET",
  headersRaw = "Content-Type: application/json",
  body = "",
): { curl: string; fetchCode: string; axiosCode: string; httpie: string } {
  const headers: Record<string, string> = {};
  for (const line of headersRaw.split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx > 0) headers[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  const hFlags = Object.entries(headers)
    .map(([k, v]) => `-H '${k}: ${v}'`)
    .join(" ");
  const hasBody = method !== "GET" && method !== "HEAD" && body.trim().length > 0;
  const curl = `curl -X ${method} '${url}' ${hFlags}${hasBody ? ` -d '${body}'` : ""}`.trim();
  const fetchCode = `const res = await fetch(${JSON.stringify(url)}, {\n  method: ${JSON.stringify(method)},\n  headers: ${JSON.stringify(headers, null, 2)}${hasBody ? `,\n  body: ${JSON.stringify(body)}` : ""}\n});\nconst data = await res.json();`;
  const axiosCode = `const { data } = await axios({\n  url: ${JSON.stringify(url)},\n  method: ${JSON.stringify(method)},\n  headers: ${JSON.stringify(headers, null, 2)}${hasBody ? `,\n  data: ${body}` : ""}\n});`;
  const httpieHeaders = Object.entries(headers).map(([k, v]) => `'${k}:${v}'`).join(" ");
  const httpie = `http ${method} '${url}' ${httpieHeaders}`.trim();
  return { curl, fetchCode, axiosCode, httpie };
}

export function cleanTrackingUrls(rawUrl: string): {
  cleanedUrl: string;
  strippedParams: string[];
  pathname: string;
  host: string;
} {
  const u = new URL(rawUrl.trim());
  const TRACKING = new Set(["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid", "mc_cid", "mc_eid", "ref", "si"]);
  const strippedParams: string[] = [];
  for (const key of [...u.searchParams.keys()]) {
    if (TRACKING.has(key.toLowerCase()) || key.toLowerCase().startsWith("utm_")) {
      strippedParams.push(key);
      u.searchParams.delete(key);
    }
  }
  return { cleanedUrl: u.toString(), strippedParams, pathname: u.pathname, host: u.host };
}
