/**
 * Wave 4 Social Media, Unicode Font Stylizer & Technical SEO Engine
 * ==================================================================
 * Pure TypeScript Unicode codepoint mappers, SERP/OG/JSON-LD/Sitemap builders,
 * headline & keyword analyzers, and safe local XML RSS/Atom feed reader.
 */

const POWER_WORDS = new Set([
  "free", "proven", "secret", "fast", "instant", "guide", "ultimate",
  "complete", "essential", "best", "offline", "private", "new", "save",
  "easy", "simple", "smart", "pro", "top", "checklist", "why", "how",
]);

export function analyzeHeadline(headline: string) {
  const clean = headline.trim();
  const words = clean ? clean.split(/\s+/) : [];
  const powerHits = words.filter((w) => POWER_WORDS.has(w.toLowerCase().replace(/[^a-z]/g, "")));
  const hasNumber = /\d/.test(clean);
  let score = 35;
  if (words.length >= 5 && words.length <= 12) score += 25;
  else if (words.length >= 3 && words.length <= 15) score += 12;
  if (clean.length >= 35 && clean.length <= 65) score += 15;
  if (hasNumber) score += 12;
  score += Math.min(18, powerHits.length * 9);
  return {
    score: Math.min(100, score),
    wordCount: words.length,
    charCount: clean.length,
    powerWords: [...new Set(powerHits)],
    hasNumber,
    serpTitleFit: clean.length <= 60 ? "Optimal (fits SERP ~60 chars)" : "Long (may truncate in SERP)",
  };
}

export function analyzeKeywordDensity(text: string, topN = 10) {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2);
  const total = words.length;
  const counts = new Map<string, number>();
  for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1);
  const entries = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, topN)
    .map(([keyword, count]) => ({
      keyword,
      count,
      densityPct: total ? Number(((count / total) * 100).toFixed(2)) : 0,
    }));
  return { totalWords: total, topKeywords: entries };
}

export function splitThreadPosts(text: string, maxChars = 280): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const rawChunks: string[] = [];
  let cur = "";
  const effectiveMax = Math.max(40, maxChars - 8);
  for (const w of words) {
    const candidate = cur ? `${cur} ${w}` : w;
    if (candidate.length > effectiveMax && cur) {
      rawChunks.push(cur);
      cur = w;
    } else {
      cur = candidate;
    }
  }
  if (cur) rawChunks.push(cur);
  return rawChunks.map((chunk, i) => `${chunk} [${i + 1}/${rawChunks.length}]`);
}

export function formatYoutubeChapters(raw: string): { formatted: string; validStart: boolean } {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = l.match(/^(\d{1,2}:\d{2}(?::\d{2})?)\s*[-|:]?\s*(.+)$/);
      return m ? `${m[1]} - ${m[2].trim()}` : l;
    });
  return {
    formatted: lines.join("\n"),
    validStart: lines[0]?.startsWith("0:00") || lines[0]?.startsWith("00:00") || false,
  };
}

export type SocialTextStyle = "bold" | "italic" | "script" | "bubble" | "smallcaps" | "strikethrough" | "upsidedown";

const SMALL_CAPS_MAP: Record<string, string> = {
  a: "ᴀ", b: "ʙ", c: "ᴄ", d: "ᴅ", e: "ᴇ", f: "ꜰ", g: "ɢ", h: "ʜ", i: "ɪ",
  j: "ᴊ", k: "ᴋ", l: "ʟ", m: "ᴍ", n: "ɴ", o: "ᴏ", p: "ᴘ", q: "ǫ", r: "ʀ",
  s: "ꜱ", t: "ᴛ", u: "ᴜ", v: "ᴠ", w: "ᴡ", x: "x", y: "ʏ", z: "ᴢ",
};

const UPSIDE_DOWN_MAP: Record<string, string> = {
  a: "ɐ", b: "q", c: "ɔ", d: "p", e: "ǝ", f: "ɟ", g: "ƃ", h: "ɥ", i: "ᴉ",
  j: "ɾ", k: "ʞ", l: "l", m: "ɯ", n: "u", o: "o", p: "d", q: "b", r: "ɹ",
  s: "s", t: "ʇ", u: "n", v: "ʌ", w: "ʍ", x: "x", y: "ʎ", z: "z", "?": "¿", "!": "¡",
};

function mapMathAlpha(ch: string, upperStart: number, lowerStart: number): string {
  const code = ch.charCodeAt(0);
  if (code >= 65 && code <= 90) return String.fromCodePoint(upperStart + (code - 65));
  if (code >= 97 && code <= 122) return String.fromCodePoint(lowerStart + (code - 97));
  return ch;
}

export function stylizeUnicodeText(text: string, style: SocialTextStyle): string {
  if (style === "bold") return Array.from(text).map((c) => mapMathAlpha(c, 0x1d5d4, 0x1d5ee)).join("");
  if (style === "italic") return Array.from(text).map((c) => mapMathAlpha(c, 0x1d608, 0x1d622)).join("");
  if (style === "script") return Array.from(text).map((c) => mapMathAlpha(c, 0x1d4d0, 0x1d4ea)).join("");
  if (style === "bubble") return Array.from(text).map((c) => mapMathAlpha(c, 0x24b6, 0x24d0)).join("");
  if (style === "smallcaps") return Array.from(text.toLowerCase()).map((c) => SMALL_CAPS_MAP[c] ?? c).join("");
  if (style === "strikethrough") return Array.from(text).map((c) => `${c}\u0336`).join("");
  return Array.from(text.toLowerCase())
    .reverse()
    .map((c) => UPSIDE_DOWN_MAP[c] ?? c)
    .join("");
}

export function stripFancyUnicodeToPlain(text: string): string {
  return text.normalize("NFKC").replace(/[\u0300-\u036f]/g, "");
}

function escapeXmlAttr(v: string): string {
  return v
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function generateSeoMetaHtml(opts: {
  title: string;
  description: string;
  url: string;
  image?: string;
  siteName?: string;
}): string {
  const t = escapeXmlAttr(opts.title);
  const d = escapeXmlAttr(opts.description);
  const u = escapeXmlAttr(opts.url);
  const lines = [
    `<title>${t}</title>`,
    `<meta name="description" content="${d}" />`,
    `<link rel="canonical" href="${u}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${t}" />`,
    `<meta property="og:description" content="${d}" />`,
    `<meta property="og:url" content="${u}" />`,
  ];
  if (opts.siteName) lines.push(`<meta property="og:site_name" content="${escapeXmlAttr(opts.siteName)}" />`);
  if (opts.image) lines.push(`<meta property="og:image" content="${escapeXmlAttr(opts.image)}" />`);
  lines.push(`<meta name="twitter:card" content="summary_large_image" />`);
  lines.push(`<meta name="twitter:title" content="${t}" />`);
  lines.push(`<meta name="twitter:description" content="${d}" />`);
  return lines.join("\n");
}

export function generateSitemapXml(urls: string[], changefreq = "weekly"): string {
  const items = urls
    .map((u) => u.trim())
    .filter(Boolean)
    .map((u) => `  <url>\n    <loc>${escapeXmlAttr(u)}</loc>\n    <changefreq>${escapeXmlAttr(changefreq)}</changefreq>\n  </url>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items}\n</urlset>`;
}

export function generateRobotsTxt(opts: { allowAll: boolean; sitemapUrl?: string; disallowPaths?: string[] }): string {
  const lines = ["User-agent: *"];
  if (!opts.allowAll) {
    lines.push("Disallow: /");
  } else {
    const dis = opts.disallowPaths?.filter(Boolean) ?? [];
    if (dis.length) {
      for (const p of dis) lines.push(`Disallow: ${p}`);
    } else {
      lines.push("Allow: /");
    }
  }
  if (opts.sitemapUrl?.trim()) lines.push(`Sitemap: ${opts.sitemapUrl.trim()}`);
  return lines.join("\n");
}

export function generateJsonLdSchema(opts: {
  type: "WebApplication" | "Article" | "Organization" | "Product";
  name: string;
  url: string;
  description: string;
}): string {
  return JSON.stringify(
    {
      "@context": "https://schema.org",
      "@type": opts.type,
      name: opts.name,
      url: opts.url,
      description: opts.description,
    },
    null,
    2,
  );
}
