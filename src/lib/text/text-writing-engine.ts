/**
 * Wave 3 Text Transforms, Analytics, Ciphers, Extractors & Markdown Engine
 * =========================================================================
 * Zero external runtime weight — pure TypeScript Unicode & Markdown pipelines.
 */

export type CaseKind =
  | "camel"
  | "pascal"
  | "snake"
  | "kebab"
  | "constant"
  | "dot"
  | "path"
  | "title"
  | "sentence"
  | "upper"
  | "lower"
  | "slug";

export function splitWords(input: string): string[] {
  return input
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_\-./\\]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

export function convertTextCase(input: string, kind: CaseKind): string {
  if (kind === "upper") return input.toUpperCase();
  if (kind === "lower") return input.toLowerCase();
  if (kind === "sentence") {
    const trimmed = input.trim().toLowerCase();
    return trimmed.replace(/(^\w|[.!?]\s+\w)/g, (m) => m.toUpperCase());
  }
  if (kind === "slug") {
    return input
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  const words = splitWords(input);
  if (words.length === 0) return "";
  const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();

  if (kind === "camel") return words[0].toLowerCase() + words.slice(1).map(cap).join("");
  if (kind === "pascal") return words.map(cap).join("");
  if (kind === "snake") return words.map((w) => w.toLowerCase()).join("_");
  if (kind === "kebab") return words.map((w) => w.toLowerCase()).join("-");
  if (kind === "constant") return words.map((w) => w.toUpperCase()).join("_");
  if (kind === "dot") return words.map((w) => w.toLowerCase()).join(".");
  if (kind === "path") return words.map((w) => w.toLowerCase()).join("/");
  return words.map(cap).join(" ");
}

export function cleanTextTransforms(
  text: string,
  opts: {
    trimLines?: boolean;
    removeExtraSpaces?: boolean;
    removeEmptyLines?: boolean;
    dedupeLines?: boolean;
    stripDiacritics?: boolean;
    straightQuotes?: boolean;
    sortLines?: "none" | "asc" | "desc" | "reverse";
    addLineNumbers?: boolean;
  },
): string {
  let out = text.replace(/\r\n?/g, "\n");
  if (opts.stripDiacritics) out = out.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (opts.straightQuotes) {
    out = out.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');
  }

  let lines = out.split("\n");
  if (opts.trimLines) lines = lines.map((l) => l.trim());
  if (opts.removeExtraSpaces) lines = lines.map((l) => l.replace(/[ \t]{2,}/g, " "));
  if (opts.removeEmptyLines) lines = lines.filter((l) => l.trim().length > 0);
  if (opts.dedupeLines) lines = [...new Set(lines)];
  if (opts.sortLines === "asc") lines = [...lines].sort((a, b) => a.localeCompare(b));
  else if (opts.sortLines === "desc") lines = [...lines].sort((a, b) => b.localeCompare(a));
  else if (opts.sortLines === "reverse") lines = [...lines].reverse();
  if (opts.addLineNumbers) lines = lines.map((l, i) => `${i + 1}. ${l}`);
  return lines.join("\n");
}

export function extractTextEntities(text: string) {
  const uniq = (items: string[] | null | undefined) => [...new Set(items ?? [])];
  const mentions: string[] = [];
  for (const m of text.matchAll(/(?:^|[^A-Za-z0-9._%+-])(@[a-zA-Z0-9_.-]+)/g)) {
    if (m[1]) mentions.push(m[1]);
  }
  return {
    emails: uniq(text.match(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g)),
    urls: uniq(text.match(/https?:\/\/[^\s<>"')\]]+/g)?.map((u) => u.replace(/[.,;:!?]+$/, ""))),
    phones: uniq(text.match(/(?:\+?\d{1,3}[\s-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/g)),
    hashtags: uniq(text.match(/#[a-zA-Z0-9_]+/g)),
    mentions: [...new Set(mentions)],
    numbers: uniq(text.match(/-?\d+(?:\.\d+)?/g)),
  };
}

export function analyzeTextMetrics(text: string) {
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/) : [];
  const sentences = trimmed ? trimmed.split(/[.!?]+/).filter((s) => s.trim().length > 0) : [];
  const paragraphs = trimmed ? trimmed.split(/\n{2,}/).filter((p) => p.trim().length > 0) : [];
  const freq = new Map<string, number>();
  for (const w of words) {
    const k = w.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (k) freq.set(k, (freq.get(k) ?? 0) + 1);
  }
  const topWords = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const cleanAlpha = trimmed.toLowerCase().replace(/[^a-z0-9]/g, "");
  const isPalindrome = cleanAlpha.length > 0 && cleanAlpha === [...cleanAlpha].reverse().join("");
  return {
    characters: text.length,
    charactersNoSpaces: text.replace(/\s/g, "").length,
    words: words.length,
    lines: text ? text.split(/\r?\n/).length : 0,
    sentences: sentences.length,
    paragraphs: paragraphs.length,
    readingMinutes: Math.max(1, Math.ceil(words.length / 200)),
    isPalindrome,
    topWords,
  };
}

const MORSE_MAP: Record<string, string> = {
  A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.", G: "--.", H: "....",
  I: "..", J: ".---", K: "-.-", L: ".-..", M: "--", N: "-.", O: "---", P: ".--.",
  Q: "--.-", R: ".-.", S: "...", T: "-", U: "..-", V: "...-", W: ".--", X: "-..-",
  Y: "-.--", Z: "--..", "0": "-----", "1": ".----", "2": "..---", "3": "...--",
  "4": "....-", "5": ".....", "6": "-....", "7": "--...", "8": "---..", "9": "----.",
};

const NATO_MAP: Record<string, string> = {
  A: "Alfa", B: "Bravo", C: "Charlie", D: "Delta", E: "Echo", F: "Foxtrot", G: "Golf",
  H: "Hotel", I: "India", J: "Juliett", K: "Kilo", L: "Lima", M: "Mike", N: "November",
  O: "Oscar", P: "Papa", Q: "Quebec", R: "Romeo", S: "Sierra", T: "Tango", U: "Uniform",
  V: "Victor", W: "Whiskey", X: "X-ray", Y: "Yankee", Z: "Zulu",
};

const BRAILLE_MAP: Record<string, string> = {
  a: "⠁", b: "⠃", c: "⠉", d: "⠙", e: "⠑", f: "⠋", g: "⠛", h: "⠓", i: "⠊", j: "⠚",
  k: "⠅", l: "⠇", m: "⠍", n: "⠝", o: "⠕", p: "⠏", q: "⠟", r: "⠗", s: "⠎", t: "⠞",
  u: "⠥", v: "⠧", w: "⠺", x: "⠭", y: "⠽", z: "⠵", " ": " ",
};

export function rot13Transform(text: string): string {
  return text.replace(/[a-zA-Z]/g, (c) => {
    const base = c <= "Z" ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
  });
}

export function textToMorse(text: string): string {
  return text
    .toUpperCase()
    .split(/\s+/)
    .map((word) => Array.from(word).map((c) => MORSE_MAP[c] ?? c).join(" "))
    .join(" / ");
}

export function textToNato(text: string): string {
  return Array.from(text.toUpperCase())
    .map((c) => NATO_MAP[c] ?? (c === " " ? "/" : c))
    .join(" ");
}

export function textToBraille(text: string): string {
  return Array.from(text.toLowerCase())
    .map((c) => BRAILLE_MAP[c] ?? c)
    .join("");
}

export function markdownGenerateToc(md: string): string {
  return md
    .split(/\r?\n/)
    .filter((l) => /^#{1,6}\s+/.test(l))
    .map((l) => {
      const m = l.match(/^(#{1,6})\s+(.+)$/);
      if (!m) return "";
      const level = m[1].length;
      const label = m[2].trim();
      const slug = convertTextCase(label, "slug");
      return `${"  ".repeat(level - 1)}- [${label}](#${slug})`;
    })
    .filter(Boolean)
    .join("\n");
}

export function htmlToMarkdownBasic(html: string): string {
  return html
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, "# $1\n\n")
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, "## $1\n\n")
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, "### $1\n\n")
    .replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, "**$2**")
    .replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, "*$2*")
    .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, "`$1`")
    .replace(/<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, "[$2]($1)")
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, "- $1\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function runMailMergeTemplate(template: string, rows: Record<string, unknown>[]): string[] {
  return rows.map((row) =>
    template.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_, key) => String(row[key] ?? "")),
  );
}
