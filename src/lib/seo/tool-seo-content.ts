import { canonicalUrl } from "@/config/site";
import { TOOL_REGISTRY, isToolSupported } from "@/lib/tools/registry";
import {
  OPENJELLYKIT_CATEGORY_LABELS,
  getActiveSubToolAliases,
  resolveActiveAlias,
  formatAliasName,
} from "@/lib/tools/sub-tool-aliases";
import type { FaqEntry } from "@/lib/seo/json-ld";
import type { OpenJellyKitCategory, SubToolAlias, ToolCategory, ToolMeta } from "@/types/omni";

export interface CategorySeoInfo {
  id: OpenJellyKitCategory;
  label: string;
  headline: string;
  description: string;
  engineStack: string;
  keywords: string[];
  faqs: FaqEntry[];
}

const CATEGORY_SEO_DATA: Record<OpenJellyKitCategory, Omit<CategorySeoInfo, "id" | "label">> = {
  pdf: {
    headline: "Free Online PDF Tools — Merge, Split, Compress, Sign, Redact & OCR Offline",
    description:
      "Edit, merge, split, compress, stamp, redact, compare, and run OCR on PDF files directly inside your browser using @cantoo/pdf-lib and PDF.js with zero uploads.",
    engineStack: "@cantoo/pdf-lib + Mozilla PDF.js Worker + Tesseract OCR",
    keywords: ["merge pdf free", "compress pdf offline", "split pdf online", "pdf ocr zero upload", "redact pdf browser"],
    faqs: [
      {
        question: "Are PDF files uploaded to a cloud server when using ZenoDeck?",
        answer: "No. Every PDF merge, split, watermark, redaction, and OCR job runs inside your browser memory using client-side JavaScript and WebAssembly.",
      },
      {
        question: "Can I process confidential contracts or tax PDFs offline?",
        answer: "Yes. Because zero bytes leave your machine, sensitive legal and financial PDFs remain private and even work offline.",
      },
    ],
  },
  image: {
    headline: "Free Batch Image Converter, Lossless Compressor, EXIF Stripper & Darkroom FX",
    description:
      "Convert WebP, AVIF, PNG, JPG, SVG, ICO & TIFF, resize images, inspect or wipe EXIF GPS metadata, remove backgrounds, and generate ASCII or palette kits on-device.",
    engineStack: "HTML5 OffscreenCanvas + UTIF + piexifjs + WebGL 2",
    keywords: ["image converter offline", "lossless image compressor", "remove exif metadata online", "webp to png free", "ascii generator"],
    faqs: [
      {
        question: "Does ZenoDeck compress or degrade photo quality unnecessarily?",
        answer: "You control exact format, pixel dimensions, color space, and lossless or target-KB quality sliders directly on-device.",
      },
      {
        question: "Does wiping EXIF metadata remove GPS camera coordinates?",
        answer: "Yes. The EXIF & privacy scrubber strips camera make/model, timestamps, thumbnails, and GPS coordinates locally.",
      },
    ],
  },
  media: {
    headline: "Free WebAssembly Video Converter, 4K Compressor, 8D Audio Studio & Downloader",
    description:
      "Transcode MP4/MKV/MOV/WebM, compress 4K video, create GIFs, engineer 8D spatial audio, extract lossless WAV/FLAC stems, edit subtitles (SRT/VTT), and capture screens locally.",
    engineStack: "FFmpeg WebAssembly (SIMD Pthreads) + WebAudio API DSP",
    keywords: ["ffmpeg wasm converter", "video compressor 4k", "8d audio maker online", "slowed reverb generator", "subtitle converter srt vtt"],
    faqs: [
      {
        question: "Is there any file duration or upload limit for video & audio tools?",
        answer: "No cloud upload queues or account paywalls apply because encoding executes on your device CPU and browser memory.",
      },
      {
        question: "What audio and video formats are supported?",
        answer: "MP4, WebM, MOV, MKV, GIF, MP3, WAV, FLAC, M4A, OGG, Opus, and SRT/VTT/ASS subtitle tracks.",
      },
    ],
  },
  files: {
    headline: "Free Online Archive Extractor, ZIP/GZIP Packer, Checksum & Binary File Inspector",
    description:
      "Create or extract ZIP/GZIP archives, verify SHA-256/MD5 checksums, inspect ELF/PE/APK manifests, hex-dump binaries, and parse EML/MSG email files client-side.",
    engineStack: "fflate Zlib/Deflate + @kenjiuno/msgreader + WebCrypto Hashing",
    keywords: ["zip extractor browser", "sha256 file checksum", "apk manifest inspector", "hex viewer online", "eml viewer free"],
    faqs: [
      {
        question: "Can I inspect confidential APKs, executables, or email archives privately?",
        answer: "Yes. Binary headers, hex bytes, ZIP trees, and EML/MSG attachments are parsed locally in browser RAM without transmitting files.",
      },
      {
        question: "Are large archive extractions handled safely?",
        answer: "Archive trees and hex previews are paginated and bounded so your tab stays responsive without freezing.",
      },
    ],
  },
  code: {
    headline: "Developer Workbench — JSON/SQL Formatter, Regex Lab, Diff, CIDR & Codecs",
    description:
      "Format and minify JSON/TypeScript/SQL/HTML/CSS, generate TypeScript interfaces, test regular expressions, parse cron & CIDR subnets, compare diffs, and encode Base58/64/UUIDs.",
    engineStack: "Pure TypeScript Parsers + sql-formatter + js-beautify + diff",
    keywords: ["json to typescript online", "sql formatter free", "regex tester browser", "cidr subnet calculator", "base64 ulid generator"],
    faqs: [
      {
        question: "Is it safe to paste production JSON, SQL queries, or .env snippets?",
        answer: "Yes. Formatting, diffing, regex evaluation, and codec conversions stay strictly inside your browser tab with zero server logging.",
      },
      {
        question: "Can I inspect diffs and export syntax-highlighted code snippets?",
        answer: "Yes. Dev Formatter Workbench supports unified line diffs and instant copy or PNG code-card exports.",
      },
    ],
  },
  data: {
    headline: "Free CSV, Excel XLSX, Parquet, JSON, YAML, TOML & Statistical Workbench",
    description:
      "View and clean spreadsheets, convert between CSV/TSV/XLSX/Parquet/JSON/YAML/TOML/XML, flatten nested JSON, query tables, inspect GeoJSON, and run statistics offline.",
    engineStack: "PapaParse + read-excel-file + write-excel-file + hyparquet + js-yaml + smol-toml",
    keywords: ["parquet viewer online", "csv to json converter", "excel xlsx editor offline", "yaml to toml converter", "json flattener"],
    faqs: [
      {
        question: "Does ZenoDeck open Apache Parquet and Excel .xlsx files without a backend?",
        answer: "Yes. Parquet column decoding via hyparquet and XLSX reading/writing execute 100% locally in JavaScript.",
      },
      {
        question: "Can I sanitize or deduplicate large CSV exports?",
        answer: "Yes. You can trim whitespace, fill empty cells, deduplicate rows, transpose tables, and export clean CSV or XLSX files.",
      },
    ],
  },
  security: {
    headline: "Client-Side Cryptography — AES-256-GCM File Vault, Hashes, JWT, Keys & TOTP",
    description:
      "Encrypt files and secrets with PBKDF2 AES-256-GCM, compute SHA-256/SHA3/BLAKE3/Bcrypt hashes, generate RSA/ECDSA PEM keys, inspect JWTs, generate 2FA TOTP codes & redact PII.",
    engineStack: "WebCrypto SubtleCrypto + @noble/hashes + @noble/ciphers + bcryptjs + otpauth",
    keywords: ["aes 256 gcm file encrypt", "blake3 hash generator", "jwt decoder offline", "totp 2fa generator", "password entropy checker"],
    faqs: [
      {
        question: "Should private keys, passwords, or JWTs ever be sent to online tools?",
        answer: "Never send secrets to remote servers. ZenoDeck computes WebCrypto keys, Bcrypt hashes, TOTP tokens, and AES-GCM ciphers offline on your hardware.",
      },
      {
        question: "Are keys generated with cryptographically secure randomness?",
        answer: "Yes. Random bytes, salts, nonces, and passwords rely directly on WebCrypto crypto.getRandomValues and SubtleCrypto.",
      },
    ],
  },
  design: {
    headline: "Color Science (OKLCH/WCAG), CSS Gradients, Glassmorphism & SVGO Vector Studio",
    description:
      "Convert HEX/RGB/HSL/OKLCH/Display-P3 colors, verify WCAG AA/AAA contrast & color-blindness, build CSS grid/shadows/clamp typography, optimize SVGs via SVGO & export React TSX.",
    engineStack: "culori OKLCH/P3 + svgo/browser + Fluid Clamp Calculator",
    keywords: ["wcag contrast checker", "oklch color converter", "svg optimizer svgo", "svg to react jsx", "css glassmorphism generator"],
    faqs: [
      {
        question: "Does the color converter check Display-P3 vs sRGB gamut clipping?",
        answer: "Yes. Every inspected color shows sRGB and P3 displayability alongside WCAG contrast ratios against white and black.",
      },
      {
        question: "Can I optimize SVGs and convert them to React TypeScript components?",
        answer: "Yes. CssSvgWorkbench runs SVGO multipass compression and exports clean SVGProps React components or 2x PNG/WebP rasters.",
      },
    ],
  },
  text: {
    headline: "Text Case Transforms, Markdown Split Editor, DOCX/EPUB Converter & Ciphers",
    description:
      "Transform camelCase/snake_case/kebab-case/slugs, clean & deduplicate lines, extract emails/URLs, preview Markdown + TOC, extract DOCX/EPUB text, mail-merge CSVs & encode ROT13/Morse.",
    engineStack: "Unicode NFD Pipelines + ReactMarkdown + fflate DOCX/EPUB Parser",
    keywords: ["case converter online", "markdown preview editor", "docx to markdown offline", "extract emails from text", "mail merge csv zip"],
    faqs: [
      {
        question: "Can I extract clean text or Markdown from .docx and .epub files offline?",
        answer: "Yes. fflate unzips document XML and XHTML chapters strictly on your device without external document converters.",
      },
      {
        question: "How does CSV Mail Merge export work?",
        answer: "Provide CSV columns and a {{field}} template to generate individual text messages bundled into a downloadable ZIP archive.",
      },
    ],
  },
  calc: {
    headline: "Scientific Math Parser, Arbitrary BigInt, Unit Converters, Timezones & Health",
    description:
      "Evaluate math expressions safely (zero eval), compute 100-digit BigInt ops, solve quadratics & Ohm's Law, convert length/weight/temp/data units, track world timezones, Pomodoro & BMI.",
    engineStack: "Recursive-Descent Math Parser + BigInt + Intl.DateTimeFormat + CSPRNG",
    keywords: ["scientific calculator online", "big number bigint calculator", "unit converter offline", "date difference workdays", "world timezone converter"],
    faqs: [
      {
        question: "Is the expression evaluator safe from script injection?",
        answer: "Yes. It uses a dedicated pure-TypeScript tokenizer and recursive-descent parser with zero eval() or dynamic code execution.",
      },
      {
        question: "Does the randomizer use cryptographic entropy?",
        answer: "Yes. Dice rolls and list picks use window.crypto.getRandomValues instead of predictable Math.random seeds.",
      },
    ],
  },
  business: {
    headline: "PDF Invoice Generator, Loan/EMI Amortization Charts, Barcodes & IBAN Validator",
    description:
      "Create crisp downloadable PDF invoices & quotes, visualize compound interest & EMI schedules with Recharts, validate IBAN mod-97 checksums, build EAN-13/CODE128 barcodes & scan receipts.",
    engineStack: "@cantoo/pdf-lib + Recharts + JsBarcode + Tesseract Receipt OCR",
    keywords: ["pdf invoice generator free", "loan emi amortization chart", "iban mod 97 validator", "barcode generator code128", "receipt scanner ocr"],
    faqs: [
      {
        question: "Do PDF invoices include ZenoDeck watermarks or account limits?",
        answer: "No. Built directly via @cantoo/pdf-lib on-device, generated invoices download cleanly with your custom company and tax details.",
      },
      {
        question: "How does the IBAN validator verify bank account numbers?",
        answer: "It follows ISO 13616 structural checks and full iterative Mod-97 verification locally without external API lookups.",
      },
    ],
  },
  social: {
    headline: "Headline Analyzer, Thread Splitter, Unicode Font Stylizer & Technical SEO Suite",
    description:
      "Score blog headlines & keyword density, split X/Threads posts cleanly, style bold/cursive/small-caps Unicode text, preview Google SERPs, and build Meta/OG, JSON-LD, robots.txt & sitemaps.",
    engineStack: "Unicode Codepoint Mapper + SERP Simulator + Schema JSON-LD / Sitemap Builder",
    keywords: ["headline analyzer free", "meta tag generator", "schema json ld generator", "sitemap xml generator", "bold fancy text unicode"],
    faqs: [
      {
        question: "Do generated sitemap.xml, robots.txt, and JSON-LD snippets validate on Google?",
        answer: "Yes. All XML and attribute outputs escape special characters strictly and follow Schema.org and sitemaps.org standards.",
      },
      {
        question: "Do Unicode stylized fonts work across X, LinkedIn, Instagram & YouTube bios?",
        answer: "Yes. Standard Unicode Mathematical Alphanumeric and circled symbols paste directly without special app plugins.",
      },
    ],
  },
};

export const ALL_OPENJELLYKIT_CATEGORIES: OpenJellyKitCategory[] = Object.keys(
  CATEGORY_SEO_DATA,
) as OpenJellyKitCategory[];

export function getCategorySeoInfo(category: OpenJellyKitCategory): CategorySeoInfo {
  return {
    id: category,
    label: OPENJELLYKIT_CATEGORY_LABELS[category],
    ...CATEGORY_SEO_DATA[category],
  };
}

export interface ResolvedSeoTool {
  slug: string;
  name: string;
  title: string;
  description: string;
  intro: string;
  targetToolId: string;
  initialSubMode: string | null;
  sourceCategory: OpenJellyKitCategory;
  categoryLabel: string;
  engineStack: string;
  keywords: string[];
  howToSteps: string[];
  faqs: FaqEntry[];
  relatedTools: { slug: string; name: string }[];
}

function mapToolCategoryToOpenJelly(cat: ToolCategory): OpenJellyKitCategory {
  const map: Record<ToolCategory, OpenJellyKitCategory> = {
    video: "media",
    audio: "media",
    studio: "media",
    documents: "pdf",
    imaging: "image",
    files: "files",
    developer: "code",
    data: "data",
    security: "security",
    design: "design",
    text: "text",
    utilities: "calc",
    system: "files",
  };
  return map[cat] ?? "media";
}

function getToolByIdMap(): Map<string, ToolMeta> {
  return new Map(TOOL_REGISTRY.filter(isToolSupported).map((t) => [t.id, t]));
}

export function getCategoryTools(category: OpenJellyKitCategory): SubToolAlias[] {
  return getActiveSubToolAliases().filter((a) => a.sourceCategory === category);
}

/** Unique indexable slugs across all 845 active sub-tools + primary studios. */
export function getAllIndexableToolSlugs(): string[] {
  const activeAliases = getActiveSubToolAliases();
  const seen = new Set<string>();
  const out: string[] = [];

  for (const t of TOOL_REGISTRY.filter(isToolSupported)) {
    if (!seen.has(t.id)) {
      seen.add(t.id);
      out.push(t.id);
    }
  }
  for (const a of activeAliases) {
    if (!seen.has(a.id)) {
      seen.add(a.id);
      out.push(a.id);
    }
  }
  return out;
}

export function resolveSeoToolBySlug(rawSlug: string): ResolvedSeoTool | null {
  const slug = decodeURIComponent(rawSlug).trim().toLowerCase();
  if (!slug || !/^[a-z0-9-]{1,80}$/.test(slug)) return null;

  const toolMap = getToolByIdMap();
  const alias = resolveActiveAlias(slug);
  const directTool = toolMap.get(slug);

  if (!alias && !directTool) return null;

  const targetStudio = alias ? toolMap.get(alias.targetToolId) : directTool;
  if (!targetStudio) return null;

  const sourceCategory: OpenJellyKitCategory = alias
    ? alias.sourceCategory
    : mapToolCategoryToOpenJelly(targetStudio.category);
  const catInfo = getCategorySeoInfo(sourceCategory);
  const name = alias ? alias.name : directTool!.name;
  const subMode = alias ? (alias.initialMode === "default" ? null : alias.initialMode) : null;
  const modeSuffix = alias ? ` (${formatAliasName(alias.targetToolId)})` : "";

  const title = `${name} — Free Offline ${catInfo.label} Tool`;
  const description = alias
    ? `${name} online for free inside ZenoDeck's ${targetStudio.name}. Runs 100% locally on your device (${catInfo.engineStack}) with zero file uploads or sign-up.`
    : `${targetStudio.name}: ${targetStudio.description} Runs 100% locally in your browser with zero file uploads.`;

  const intro = alias
    ? `${name} executes directly inside your browser inside ZenoDeck's ${targetStudio.name}${modeSuffix}. Every computation stays inside local device memory via ${catInfo.engineStack}, ensuring complete data privacy, zero server upload wait times, and instant results offline.`
    : `${targetStudio.name} brings ${targetStudio.description} Directly powered on-device by ${catInfo.engineStack}, your files never leave your hardware.`;

  const siblings = getCategoryTools(sourceCategory)
    .filter((item) => item.id !== slug)
    .slice(0, 8)
    .map((item) => ({ slug: item.id, name: item.name }));

  const faqs: FaqEntry[] = [
    {
      question: `Is ${name} completely free and private?`,
      answer: `Yes. ${name} in ZenoDeck runs 100% client-side in your browser or Android APK with zero subscriptions, zero watermarks, and zero file uploads to remote servers.`,
    },
    {
      question: `How fast does ${name} process files?`,
      answer: `Because no file needs to upload or download across a server queue, processing begins immediately on your device CPU via ${catInfo.engineStack}.`,
    },
    {
      question: `What is the canonical link for ${name}?`,
      answer: `${name} is permanently hosted at ${canonicalUrl(`/tools/${slug}/`)} and works across desktop Chrome, Edge, Safari, Firefox, iOS Web Clip, and Android.`,
    },
  ];

  return {
    slug,
    name,
    title,
    description,
    intro,
    targetToolId: targetStudio.id,
    initialSubMode: subMode,
    sourceCategory,
    categoryLabel: catInfo.label,
    engineStack: catInfo.engineStack,
    keywords: [
      name.toLowerCase(),
      `${name.toLowerCase()} online`,
      `${name.toLowerCase()} free offline`,
      `zero upload ${sourceCategory} tool`,
      ...catInfo.keywords.slice(0, 3),
    ],
    howToSteps: [
      `Drop your file or paste input directly into the ${name} workspace above — nothing leaves your device.`,
      `Adjust processing parameters, presets, or target output formats inside the interactive studio controls.`,
      `Download or copy your verified result immediately with one tap, or vault it offline inside ZenoDeck.`,
    ],
    faqs,
    relatedTools: siblings,
  };
}
