import type { OpenJellyKitCategory, SubToolAlias } from "@/types/omni";

type ModeBuckets = Record<string, string[]>;

const ACRONYM_MAP: Record<string, string> = {
  pdf: "PDF",
  pdfs: "PDFs",
  jpg: "JPG",
  png: "PNG",
  webp: "WebP",
  avif: "AVIF",
  heic: "HEIC",
  tiff: "TIFF",
  bmp: "BMP",
  gif: "GIF",
  ico: "ICO",
  svg: "SVG",
  ocr: "OCR",
  docx: "DOCX",
  xlsx: "XLSX",
  pptx: "PPTX",
  csv: "CSV",
  tsv: "TSV",
  json: "JSON",
  json5: "JSON5",
  ndjson: "NDJSON",
  xml: "XML",
  yaml: "YAML",
  toml: "TOML",
  sql: "SQL",
  html: "HTML",
  css: "CSS",
  js: "JS",
  jsx: "JSX",
  ts: "TS",
  jwt: "JWT",
  url: "URL",
  urls: "URLs",
  utm: "UTM",
  http: "HTTP",
  httpie: "HTTPie",
  ip: "IP",
  ipv6: "IPv6",
  cidr: "CIDR",
  mac: "MAC",
  uuid: "UUID",
  ascii: "ASCII",
  utf: "UTF",
  bom: "BOM",
  dpi: "DPI",
  lut: "LUT",
  exif: "EXIF",
  bpm: "BPM",
  dtmf: "DTMF",
  mp3: "MP3",
  mp4: "MP4",
  wav: "WAV",
  flac: "FLAC",
  ogg: "OGG",
  m4a: "M4A",
  mov: "MOV",
  webm: "WebM",
  opus: "Opus",
  "8d": "8D",
  a4: "A4",
  zip: "ZIP",
  gzip: "GZIP",
  apk: "APK",
  pe: "PE",
  elf: "ELF",
  eml: "EML",
  msg: "MSG",
  ics: "ICS",
  vcf: "VCF",
  odt: "ODT",
  epub: "EPUB",
  qr: "QR",
  vcard: "vCard",
  wifi: "WiFi",
  ai: "AI",
  api: "API",
  rsa: "RSA",
  ssh: "SSH",
  pem: "PEM",
  der: "DER",
  csr: "CSR",
  jwk: "JWK",
  csp: "CSP",
  totp: "TOTP",
  pin: "PIN",
  rot13: "ROT13",
  nato: "NATO",
  px: "px",
  rem: "rem",
  em: "em",
  rgb: "RGB",
  gcd: "GCD",
  lcm: "LCM",
  bmi: "BMI",
  gpa: "GPA",
  est: "EST",
  cst: "CST",
  pst: "PST",
  utc: "UTC",
  cagr: "CAGR",
  emi: "EMI",
  eoq: "EOQ",
  npv: "NPV",
  irr: "IRR",
  roi: "ROI",
  roas: "ROAS",
  cpc: "CPC",
  cpm: "CPM",
  ctr: "CTR",
  saas: "SaaS",
  iban: "IBAN",
  vat: "VAT",
  nda: "NDA",
  swot: "SWOT",
  sip: "SIP",
  ean: "EAN",
  upc: "UPC",
  seo: "SEO",
  serp: "SERP",
  rss: "RSS",
  toc: "TOC",
  gpx: "GPX",
  kml: "KML",
  geojson: "GeoJSON",
  xpath: "XPath",
  jsonpath: "JSONPath",
  ini: "INI",
  dotenv: ".env",
  unix: "Unix",
  github: "GitHub",
  readme: "README",
};

export function formatAliasName(slug: string): string {
  return slug
    .split("-")
    .map((part) => ACRONYM_MAP[part] ?? part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function buildGroup(
  targetToolId: string,
  sourceCategory: OpenJellyKitCategory,
  wave: 0 | 1 | 2 | 3 | 4,
  buckets: ModeBuckets,
  packModes?: Set<string>,
  descFn?: (mode: string, slug: string) => string,
): SubToolAlias[] {
  const out: SubToolAlias[] = [];
  for (const [initialMode, slugs] of Object.entries(buckets)) {
    for (const id of slugs) {
      const name = formatAliasName(id);
      out.push({
        id,
        name,
        description:
          descFn?.(initialMode, id) ??
          `${name} — on-device workspace mode inside ${formatAliasName(targetToolId)}`,
        sourceCategory,
        targetToolId,
        initialMode,
        keywords: [id, name.toLowerCase(), sourceCategory, targetToolId, initialMode],
        requiresOnDemandPack: packModes?.has(initialMode) || packModes?.has(id) || false,
        wave,
      });
    }
  }
  return out;
}

export const SUB_TOOL_ALIASES: SubToolAlias[] = [
  // =========================================================================
  // CATEGORY 1: PDF & DOCUMENTS (91 tools -> Existing + Wave 1 PDF Studios)
  // =========================================================================
  ...buildGroup("image-to-pdf", "pdf", 0, {
    default: ["add-image-to-pdf", "combine-pdf-and-images", "images-to-pdf", "jpg-to-pdf", "png-to-pdf"],
  }),
  ...buildGroup("text-to-pdf", "pdf", 0, {
    default: ["text-to-pdf"],
  }),
  ...buildGroup("lock-pdf", "pdf", 0, {
    default: ["protect-pdf", "change-pdf-password"],
  }),
  ...buildGroup("pdf-page-studio", "pdf", 1, {
    merge: ["merge-pdf"],
    split: [
      "split-pdf",
      "split-pdf-by-bookmarks",
      "split-pdf-by-size",
      "split-pdf-spreads",
      "extract-pdf-pages",
      "extract-odd-even-pages",
    ],
    organize: [
      "pdf-page-organizer",
      "reorder-pdf-pages",
      "rotate-pdf",
      "delete-pdf-pages",
      "remove-pdf-page-ranges",
      "remove-blank-pdf-pages",
      "duplicate-pdf-pages",
      "reverse-pdf-pages",
      "insert-blank-pdf-pages",
      "interleave-pdf-scans",
    ],
    resize: ["resize-pdf-pages", "resize-pdf-to-a4", "resize-pdf-to-letter", "add-pdf-margins", "crop-pdf"],
    "n-up": ["pdf-n-up", "pdf-booklet"],
    extract: ["extract-pdf-images"],
    compare: ["compare-pdfs", "search-multiple-pdfs"],
  }),
  ...buildGroup(
    "pdf-stamp-redact",
    "pdf",
    1,
    {
      watermark: ["watermark-pdf", "pdf-letterhead-overlay"],
      "headers-bates": ["add-pdf-page-numbers", "pdf-header-footer", "pdf-bates-numbering", "pdf-date-stamp"],
      sign: ["sign-pdf", "pdf-editor", "fill-pdf-form"],
      redact: ["redact-pdf"],
      metadata: ["pdf-metadata-editor", "remove-pdf-metadata", "pdf-bookmarks-editor"],
      security: ["unlock-pdf", "restrict-pdf-permissions"],
    },
    new Set(["unlock-pdf"]),
  ),
  ...buildGroup(
    "pdf-convert-ocr",
    "pdf",
    1,
    {
      "pdf-to-images": [
        "pdf-to-images",
        "pdf-to-png",
        "pdf-to-jpg",
        "pdf-to-webp",
        "pdf-to-long-image",
        "rasterize-pdf",
        "grayscale-pdf",
        "invert-pdf-colors",
        "pdf-scan-effect",
      ],
      compress: ["compress-pdf", "compress-pdf-to-size"],
      "doc-to-pdf": ["html-to-pdf", "markdown-to-pdf", "csv-to-pdf", "docx-to-pdf", "excel-to-pdf", "pptx-to-pdf", "heic-to-pdf"],
      "pdf-export": [
        "pdf-to-text",
        "pdf-to-markdown",
        "pdf-to-html",
        "pdf-to-csv",
        "pdf-table-extractor",
        "pdf-to-docx",
        "pdf-to-epub",
        "pdf-to-pptx",
        "read-pdf-aloud",
      ],
      ocr: ["ocr-pdf"],
      inspector: [
        "pdf-page-counter",
        "pdf-page-dimensions",
        "pdf-size-analyzer",
        "pdf-font-inspector",
        "pdf-color-space-inspector",
        "pdf-structure-inspector",
        "pdf-form-fields-inspector",
        "pdf-link-extractor",
        "pdf-annotations-exporter",
        "pdf-attachment-extractor",
        "pdf-version-checker",
        "pdf-word-counter",
        "pdf-accessibility-checker",
      ],
    },
    new Set(["ocr"]),
  ),

  // =========================================================================
  // CATEGORY 2: IMAGES (118 tools -> Existing + Wave 1 Imaging Studios)
  // =========================================================================
  ...buildGroup("image-compressor", "image", 0, {
    default: ["image-compressor", "batch-image-compressor", "compress-image-to-size", "web-image-optimizer"],
  }),
  ...buildGroup("ascii-generator", "image", 0, {
    default: ["image-to-ascii"],
  }),
  ...buildGroup("palette-extractor", "image", 0, {
    default: ["palette-from-image", "dominant-color-extractor"],
  }),
  ...buildGroup("gif-maker", "image", 0, {
    default: ["gif-maker", "gif-resizer-optimizer", "gif-speed-changer", "add-text-to-gif"],
  }),
  ...buildGroup("watermark-remover", "image", 0, {
    default: ["remove-solid-background", "remove-white-background"],
  }),
  ...buildGroup("image-converter-batch", "image", 1, {
    convert: [
      "image-converter",
      "batch-image-converter",
      "avif-to-jpg",
      "avif-to-png",
      "bmp-to-png",
      "gif-to-jpg",
      "gif-to-png",
      "heic-to-jpg",
      "heic-to-png",
      "heic-to-webp",
      "jpg-to-gif",
      "jpg-to-png",
      "jpg-to-webp",
      "png-to-gif",
      "png-to-jpg",
      "png-to-webp",
      "tiff-to-png",
      "webp-to-jpg",
      "webp-to-png",
    ],
    transform: [
      "image-resizer",
      "batch-image-resizer",
      "image-cropper",
      "batch-crop-to-ratio",
      "circle-crop",
      "make-image-square",
      "image-rotator",
      "batch-image-rotate",
      "image-flipper",
      "batch-image-transform",
      "image-dpi-changer",
    ],
    icons: ["image-to-ico", "png-to-ico", "favicon-generator", "app-icon-generator", "text-favicon"],
    stitch: [
      "image-splitter",
      "split-image-in-half",
      "poster-splitter",
      "image-combiner",
      "stitch-images-horizontal",
      "stitch-screenshots-vertical",
      "contact-sheet",
      "photo-collage-maker",
      "sprite-sheet-generator",
    ],
    base64: ["image-to-base64", "base64-to-image", "placeholder-image-generator"],
  }),
  ...buildGroup(
    "image-darkroom-fx",
    "image",
    1,
    {
      adjust: ["levels-curves-editor", "lut-color-grading", "auto-white-balance", "gamma-correction", "hue-shift"],
      filters: [
        "image-filters",
        "image-effects",
        "grayscale-image",
        "sepia-filter",
        "invert-colors",
        "blur-image",
        "sharpen-image",
        "image-denoise",
        "vignette-effect",
        "film-grain",
        "halftone-effect",
        "duotone-effect",
        "colorize-image",
        "posterize-image",
        "solarize-image",
        "threshold-image",
        "image-dithering",
        "pixel-art-effect",
        "photo-to-sketch",
        "edge-detection",
        "emboss-effect",
      ],
      chroma: ["chroma-key-remover", "replace-color", "add-background-to-image"],
      inspect: [
        "image-viewer",
        "image-compare",
        "image-dimensions",
        "image-histogram",
        "image-color-picker",
        "image-color-blindness-preview",
        "exif-editor",
        "image-metadata-viewer",
        "strip-image-metadata",
      ],
      ocr: ["image-to-text", "image-to-svg-tracer"],
    },
    new Set(["ocr"]),
  ),
  ...buildGroup("mockup-frame-studio", "image", 1, {
    mockups: ["browser-mockup", "mac-window-frame", "windows-window-frame", "phone-mockup", "laptop-mockup", "screenshot-studio"],
    frames: ["image-border-frame", "polaroid-frame-maker", "rounded-corners", "passport-photo-maker"],
    overlay: ["add-text-to-image", "add-caption-to-image", "add-logo-to-image", "image-overlay", "image-watermark", "meme-generator"],
    signature: ["signature-generator", "signature-extractor"],
  }),

  // =========================================================================
  // CATEGORY 3: AUDIO & VIDEO (80 tools -> Existing Audio/Video + Wave 1 Gaps)
  // =========================================================================
  ...buildGroup("spatial-8d", "media", 0, { "spatial-8d": ["8d-audio-converter"] }),
  ...buildGroup("equalizer", "media", 0, { equalizer: ["audio-equalizer"] }),
  ...buildGroup("reverse-audio", "media", 0, { "reverse-audio": ["reverse-audio"] }),
  ...buildGroup("ringtone-maker", "media", 0, { "ringtone-maker": ["ringtone-maker"] }),
  ...buildGroup("slowed-reverb", "media", 0, { "slowed-reverb": ["slowed-reverb-maker", "nightcore-maker"] }),
  ...buildGroup("vocal-remover", "media", 0, { "vocal-remover": ["vocal-remover"] }),
  ...buildGroup("pitch-shifter", "media", 0, { "pitch-shifter": ["audio-pitch-shifter", "voice-changer"] }),
  ...buildGroup("tempo-changer", "media", 0, { "tempo-changer": ["audio-speed-changer", "audio-tempo-changer"] }),
  ...buildGroup("trimmer", "media", 0, { trimmer: ["audio-trimmer"] }),
  ...buildGroup("volume-changer", "media", 0, { "volume-changer": ["audio-volume", "volume-booster"] }),
  ...buildGroup("stem-separator", "media", 0, { "stem-mixer": ["audio-mixer"] }),
  ...buildGroup("studio-recorder", "media", 0, {
    default: ["screen-recorder", "webcam-recorder", "webcam-photo", "voice-recorder", "mic-camera-test"],
  }),
  ...buildGroup("video-compressor", "media", 0, {
    default: ["compress-video", "resize-video"],
  }),
  ...buildGroup("video-mute", "media", 0, { default: ["mute-video"] }),
  ...buildGroup("gif-maker", "media", 0, {
    default: ["video-to-gif", "images-to-gif", "gif-frame-extractor"],
  }),
  ...buildGroup("video-converter", "media", 1, {
    video: [
      "video-converter",
      "mov-to-mp4",
      "mp4-to-webm",
      "webm-to-mp4",
      "crop-video",
      "rotate-flip-video",
      "trim-video",
      "video-speed-changer",
      "video-looper",
      "video-merger",
      "add-text-to-video",
      "video-volume-booster",
    ],
    audio: ["extract-audio-from-video", "video-to-mp3", "audio-to-mp3", "audio-to-opus", "audio-to-wav", "flac-to-mp3", "m4a-to-mp3", "mp3-to-wav", "ogg-to-mp3", "wav-to-mp3"],
  }),
  ...buildGroup("media-utility-suite", "media", 1, {
    subtitles: ["subtitle-converter", "subtitle-sync-shifter"],
    "video-frames": ["video-frame-extractor", "video-thumbnail-grid", "video-metadata", "images-to-video"],
    "audio-join": [
      "audio-fade",
      "normalize-audio",
      "remove-silence",
      "stereo-mono-converter",
      "audio-joiner",
      "audio-tag-editor",
    ],
    analyze: [
      "audio-inspector",
      "audio-spectrogram",
      "audio-waveform-image",
      "audiogram-video-maker",
      "bpm-detector",
      "tap-tempo",
      "guitar-tuner",
      "loudness-meter",
      "sound-level-meter",
    ],
    synth: [
      "metronome",
      "virtual-piano",
      "drum-machine",
      "tone-generator",
      "dtmf-tone-generator",
      "binaural-beats",
      "noise-generator",
      "frequency-sweep",
      "hearing-test",
      "speaker-test",
      "text-to-speech",
    ],
  }),

  // =========================================================================
  // CATEGORY 4: FILES & ARCHIVES (33 tools -> Wave 1 Archive & File Inspector)
  // =========================================================================
  ...buildGroup("image-converter-batch", "files", 1, {
    transform: ["batch-image-processor"],
  }),
  ...buildGroup("archive-file-inspector", "files", 1, {
    zip: ["zip-maker", "zip-browser", "zip-extractor", "encrypted-zip-creator", "gzip-tool"],
    folder: ["folder-overview", "folder-size-analyzer", "folder-tree-generator", "duplicate-file-finder", "batch-file-rename"],
    split: ["file-splitter-joiner", "dummy-file-generator", "file-compare", "checksum-file-tool"],
    inspect: ["file-inspector", "file-type-detector", "mime-type-lookup", "hex-viewer", "apk-inspector", "pe-elf-inspector", "plist-viewer", "torrent-file-inspector"],
    docs: ["docx-viewer", "odt-viewer", "eml-viewer", "outlook-msg-viewer", "ics-calendar-tool", "vcf-contacts-converter", "notebook-viewer"],
    textfiles: ["bom-remover", "line-ending-converter", "text-encoding-converter"],
  }),

  // =========================================================================
  // CATEGORY 5: DEVELOPER (83 tools -> Wave 2)
  // =========================================================================
  ...buildGroup("dev-formatter-workbench", "code", 2, {
    format: ["html-formatter", "css-formatter", "javascript-formatter", "json-formatter", "sql-formatter", "graphql-formatter", "html-validator"],
    minify: ["html-minifier", "css-minifier", "javascript-minifier", "sql-minifier"],
    convert: ["html-to-jsx", "typescript-to-javascript", "json-to-typescript", "html-table-generator"],
    diff: ["diff-checker", "code-to-image"],
    css: ["css-playground", "css-specificity-calculator"],
  }),
  ...buildGroup("dev-regex-network-lab", "code", 2, {
    regex: ["regex-tester", "regex-explainer", "regex-match-extractor", "regex-pattern-library", "regex-splitter", "regex-escape"],
    network: ["ip-address-converter", "ip-range-to-cidr", "ipv6-calculator", "subnet-calculator", "subnet-splitter", "random-ip-mac-generator", "common-ports-reference"],
    http: ["url-parser", "query-string-builder", "query-string-parser", "utm-link-builder", "utm-remover", "tracking-link-cleaner", "redirect-rule-generator", "http-headers-reference", "http-status-codes", "curl-generator", "curl-converter", "fetch-code-generator", "axios-code-generator", "httpie-command-generator"],
    devtools: ["cron-expression-helper", "semver-parser", "semver-calculator", "docker-run-to-compose", "git-command-reference", "git-branch-name-generator", "conventional-commit-builder", "gitignore-generator", "github-url-parser", "readme-generator", "user-agent-parser", "browser-info", "keyboard-event-inspector", "ai-token-counter"],
  }),
  ...buildGroup("dev-codec-encoding-lab", "code", 2, {
    base: ["base64", "base64-decoder", "base32-codec", "base58-base85-codec", "hex-to-text", "text-to-hex", "text-to-binary", "text-to-octal", "text-to-ascii-codes", "ascii-table"],
    web: ["url-encoder", "url-decoder", "punycode-converter", "html-entity-encoder", "html-entity-decoder", "string-escaper"],
    unicode: ["unicode-character-inspector", "unicode-code-points", "unicode-escape-converter"],
    ids: ["uuid-generator", "nanoid-generator", "jwt-decoder", "chmod-calculator"],
  }),

  // =========================================================================
  // CATEGORY 6: DATA & SPREADSHEETS (64 tools -> Wave 2)
  // =========================================================================
  ...buildGroup(
    "data-spreadsheet-studio",
    "data",
    2,
    {
      viewer: ["excel-viewer", "csv-analyzer", "parquet-viewer", "table-format-converter"],
      csv: [
        "csv-cleaner",
        "csv-delimiter-converter",
        "csv-diff",
        "csv-duplicate-rows",
        "csv-formatter",
        "csv-join",
        "csv-merge-columns",
        "csv-missing-values",
        "csv-pivot-table",
        "csv-random-sample",
        "csv-sort-filter",
        "csv-split-column",
        "csv-splitter",
        "csv-transpose",
        "csv-validator",
      ],
      convert: [
        "csv-json-converter",
        "csv-to-sql",
        "csv-to-tsv",
        "csv-to-xlsx",
        "tsv-to-csv",
        "xlsx-to-csv",
        "html-table-to-csv",
        "json-to-csv",
        "json-to-sql",
        "json-to-xml",
        "xml-to-json",
        "xml-formatter",
        "xml-validator",
        "yaml-formatter",
        "yaml-json-converter",
        "toml-json-converter",
        "dotenv-ini-converter",
        "ndjson-converter",
        "json5-to-json",
      ],
      json: [
        "json-diff",
        "json-flatten",
        "json-unflatten",
        "json-minifier",
        "json-sort-keys",
        "json-schema-generator",
        "json-string-escape",
        "json-string-unescape",
        "json-validator",
        "jsonpath-tester",
        "xpath-tester",
      ],
      sql: ["sql-in-clause-generator", "sql-insert-generator"],
      geo: ["geojson-viewer", "gpx-kml-geojson-converter"],
      mock: ["mock-csv-generator", "mock-data-generator", "mock-json-generator"],
      stats: ["average-calculator", "weighted-average-calculator", "frequency-counter", "percentile-calculator", "standard-deviation-calculator", "statistics-calculator", "linear-regression-calculator", "normal-distribution-calculator"],
    },
    new Set(["parquet-viewer"]),
  ),

  // =========================================================================
  // CATEGORY 7: SECURITY & PRIVACY (43 tools -> Wave 2 + Image Stego/EXIF)
  // =========================================================================
  ...buildGroup("image-darkroom-fx", "security", 1, {
    inspect: ["exif-viewer", "exif-remover", "image-steganography"],
  }),
  ...buildGroup("archive-file-inspector", "security", 1, {
    inspect: ["office-metadata-remover"],
    split: ["file-checksum"],
  }),
  ...buildGroup("security-crypto-vault", "security", 2, {
    encrypt: ["encrypt-file", "decrypt-file", "encrypt-text", "decrypt-text", "encrypted-share-link", "crypto-recipe-workbench"],
    hash: ["hash-generator", "hash-identifier", "bcrypt-generator", "argon2-hash"],
    keys: ["key-pair-generator", "rsa-key-generator", "ssh-key-generator", "ssh-key-fingerprint", "certificate-decoder", "csr-generator", "pem-der-converter", "jwk-pem-converter", "secret-key-generator", "totp-generator", "backup-codes-generator"],
    jwt: ["jwt-generator", "jwt-expiry-inspector"],
    passwords: ["password-generator", "passphrase-generator", "pin-generator", "password-strength-checker", "random-bytes-generator", "random-hex-generator", "random-string-generator"],
    audit: ["csp-generator", "security-headers-analyzer", "email-header-analyzer", "suspicious-url-analyzer", "homoglyph-detector", "browser-fingerprint-viewer", "luhn-card-validator", "text-redactor"],
  }),

  // =========================================================================
  // CATEGORY 8: DESIGN & COLOR (57 tools -> Wave 3)
  // =========================================================================
  ...buildGroup("design-color-studio", "design", 3, {
    converter: ["color-converter", "color-temperature-converter", "color-mixer", "random-color-generator", "css-filter-from-color"],
    contrast: ["contrast-checker", "color-blindness-simulator", "color-gamut-checker"],
    palette: ["palette-generator", "dark-mode-palette-generator"],
  }),
  ...buildGroup("css-svg-workbench", "design", 3, {
    gradients: ["background-generator", "css-gradient-generator", "mesh-gradient-generator", "gradient-text-generator"],
    surfaces: ["border-radius-generator", "dashed-border-generator", "box-shadow-generator", "text-shadow-generator", "glassmorphism-generator", "neumorphism-generator", "neo-brutalism-generator", "clip-path-maker", "css-triangle-generator"],
    patterns: ["css-blob-generator", "css-noise-generator", "css-pattern-generator", "noise-texture-generator", "pattern-generator", "pixel-art-editor"],
    layout: ["flexbox-playground", "css-grid-generator", "grid-snap-calculator", "spacing-scale-generator", "css-keyframes-generator", "css-loader-generator", "css-button-generator", "scrollbar-styler", "cubic-bezier-editor"],
    typography: ["font-pairing", "font-preview", "type-scale-generator", "css-clamp-generator", "px-rem-em-converter", "responsive-font-calculator", "viewport-unit-calculator", "golden-ratio-calculator"],
    svg: ["svg-viewer", "svg-inspector", "svg-optimizer", "svg-path-editor", "svg-sprite-builder", "svg-blob-generator", "svg-wave-generator", "svg-to-react-component", "svg-to-png", "svg-to-jpg", "svg-to-webp"],
  }),

  // =========================================================================
  // CATEGORY 9: TEXT & WRITING (75 tools -> Wave 3)
  // =========================================================================
  ...buildGroup("text-writing-workbench", "text", 3, {
    case: ["case-converter", "camel-case", "constant-case", "dot-case", "kebab-case", "lowercase", "pascal-case", "path-case", "sentence-case", "snake-case", "title-case", "uppercase", "slug-generator"],
    clean: ["text-cleaner", "trim-whitespace", "remove-extra-spaces", "remove-empty-lines", "remove-duplicate-lines", "remove-diacritics", "smart-quotes-to-straight", "transliterator", "unicode-normalizer", "whitespace-visualizer"],
    lines: ["sort-lines", "shuffle-lines", "reverse-lines", "reverse-text", "join-split-lines", "line-numbers", "add-prefix-suffix", "word-wrap", "find-and-replace", "text-repeater", "lorem-ipsum-generator"],
    extract: ["extract-emails", "extract-urls", "extract-phone-numbers", "extract-numbers", "extract-hashtags", "extract-mentions", "email-list-cleaner"],
    analyze: ["text-analyzer", "word-counter", "character-counter", "line-counter", "sentence-counter", "paragraph-counter", "reading-time-calculator", "letter-frequency", "duplicate-word-finder", "repeated-phrase-finder", "palindrome-checker", "text-diff", "word-cloud-generator", "typing-speed-test"],
    ciphers: ["rot13", "classical-ciphers", "morse-code-translator", "braille-translator", "nato-phonetic-alphabet", "ascii-art-banner"],
  }),
  ...buildGroup("markdown-docs-studio", "text", 3, {
    editor: ["markdown-editor", "markdown-preview", "markdown-formatter", "markdown-diff", "markdown-table-generator", "markdown-toc-generator", "markdown-link-extractor"],
    convert: ["markdown-to-html", "html-to-markdown", "rich-text-to-markdown", "strip-html-tags", "docx-to-markdown", "epub-to-text"],
    mailmerge: ["mail-merge"],
  }),

  // =========================================================================
  // CATEGORY 10: CALCULATORS & CONVERTERS (89 tools -> Wave 4)
  // =========================================================================
  ...buildGroup("calc-math-science-deck", "calc", 4, {
    calc: ["basic-calculator", "scientific-calculator", "scientific-calculator-pro", "big-number-calculator", "scientific-notation", "rounding-calculator", "significant-figures", "number-base-converter", "number-to-words", "roman-numeral-converter"],
    fractions: ["fraction-calculator", "percentage-calculator", "percentage-change-calculator", "ratio-calculator", "proportion-calculator", "modulo-calculator"],
    algebra: ["linear-equation-solver", "quadratic-equation-solver", "matrix-calculator", "exponent-root-calculator", "logarithm-calculator", "factorial-calculator", "permutation-combination", "probability-calculator", "prime-checker", "gcd-lcm-calculator"],
    geometry: ["circle-calculator", "triangle-calculator", "shape-area-volume"],
    tech: ["bitwise-calculator", "ohms-law", "resistor-color-code", "aspect-ratio-calculator", "resolution-calculator", "dpi-print-size-calculator"],
  }),
  ...buildGroup("calc-unit-time-health", "calc", 4, {
    units: ["unit-converter", "length-converter", "weight-converter", "area-converter", "volume-converter", "speed-converter", "temperature-converter", "data-size-converter", "cooking-converter", "shoe-size-converter"],
    clock: ["world-clock", "time-zone-converter", "cst-time-now", "est-time-now", "pst-time-now", "est-to-utc", "pst-to-cst", "timestamp-converter", "unix-timestamp-converter", "todays-date"],
    dates: ["date-difference-calculator", "add-subtract-days", "working-days-calculator", "date-format-converter", "day-of-week-finder", "week-number", "weeks-in-a-year", "relative-time-calculator", "printable-calendar", "age-calculator"],
    timers: ["stopwatch", "countdown-timer", "pomodoro-timer", "event-countdown", "time-calculator", "time-card-calculator", "duration-calculator"],
    everyday: ["speed-distance-time", "electricity-cost-calculator", "fuel-cost-calculator", "unit-price-comparison", "gpa-calculator", "final-grade-calculator", "bmi-calculator", "body-fat-calculator", "calorie-calculator", "running-pace-calculator", "sleep-calculator", "due-date-calculator"],
    random: ["random-number-generator", "random-name-generator", "random-picker", "random-team-generator", "dice-roller"],
  }),

  // =========================================================================
  // CATEGORY 11: BUSINESS & FINANCE (64 tools -> Existing QR + Wave 4)
  // =========================================================================
  ...buildGroup("qr-studio", "business", 0, {
    default: ["qr-code-scanner", "vcard-qr-code", "wifi-qr-code"],
  }),
  ...buildGroup(
    "business-finance-suite",
    "business",
    4,
    {
      docs: ["invoice-generator", "proforma-invoice", "quote-generator", "receipt-generator", "simple-bill-generator", "purchase-order-generator", "credit-note-generator", "packing-slip-generator", "expense-report", "timesheet-to-invoice", "business-card-maker", "email-signature-generator", "label-sheet-printer"],
      loans: ["loan-calculator", "mortgage-calculator", "emi-calculator", "simple-interest-calculator", "compound-interest-calculator", "sip-calculator", "savings-goal-calculator", "inflation-calculator", "rule-of-72", "net-worth-calculator", "salary-converter"],
      metrics: ["break-even-calculator", "cagr-calculator", "cash-flow-forecast", "commission-calculator", "conversion-rate-calculator", "cpc-calculator", "cpm-calculator", "ctr-calculator", "depreciation-calculator", "discount-calculator", "eoq-calculator", "freelance-rate-calculator", "markup-calculator", "meeting-cost-calculator", "npv-irr-calculator", "payback-period-calculator", "profit-margin-calculator", "revenue-calculator", "roas-calculator", "roi-calculator", "saas-metrics-calculator", "vat-sales-tax-calculator", "split-bill-calculator", "tip-calculator", "currency-formatter", "amount-in-words"],
      validators: ["iban-validator", "vat-number-validator"],
      strategy: ["swot-analysis", "business-model-canvas", "gantt-chart-maker", "nda-generator", "privacy-policy-generator"],
      barcodes: ["barcode-generator", "ean-13-barcode", "upc-a-barcode"],
      scanner: ["receipt-scanner"],
    },
    new Set(["scanner"]),
  ),

  // =========================================================================
  // CATEGORY 12: SOCIAL & MARKETING (48 tools -> QR + Mockup + Wave 4 Social/SEO)
  // =========================================================================
  ...buildGroup("qr-studio", "social", 0, {
    default: ["qr-code-generator"],
  }),
  ...buildGroup("mockup-frame-studio", "social", 1, {
    social: [
      "instagram-carousel-splitter",
      "instagram-post-image",
      "instagram-story-image",
      "youtube-thumbnail-image",
      "youtube-banner-image",
      "linkedin-post-image",
      "linkedin-banner-image",
      "x-post-image",
      "x-header-image",
      "facebook-cover-image",
      "pinterest-pin-image",
      "profile-picture-maker",
      "open-graph-image-maker",
      "quote-card-maker",
      "short-video-safe-zones",
      "social-image-maker",
      "social-image-resizer",
    ],
  }),
  ...buildGroup("social-seo-studio", "social", 4, {
    writing: [
      "headline-analyzer",
      "email-subject-tester",
      "keyword-density-checker",
      "social-character-counter",
      "thread-splitter",
      "caption-formatter",
      "hashtag-formatter",
      "hashtag-suggester",
      "line-break-formatter",
      "youtube-chapters-formatter",
      "blank-character-copier",
      "emoji-picker",
      "social-image-size-guide",
    ],
    stylizer: [
      "bold-text-generator",
      "italic-text-generator",
      "strikethrough-text",
      "bubble-text-generator",
      "cursive-text-generator",
      "small-caps-generator",
      "upside-down-text",
      "fancy-text-generator",
      "fancy-to-plain-text",
    ],
    seo: [
      "meta-tag-generator",
      "open-graph-preview",
      "schema-markup-generator",
      "serp-snippet-preview",
      "robots-txt-generator",
      "sitemap-xml-generator",
      "link-in-bio-builder",
      "rss-feed-viewer",
    ],
  }),
];

export const SUB_TOOL_ALIAS_BY_ID: ReadonlyMap<string, SubToolAlias> = new Map(
  SUB_TOOL_ALIASES.map((entry) => [entry.id, entry]),
);

/** Waves currently mounted and online in ZenoDeck UI. All 5 waves active (845/845 tools). */
export const ENABLED_WAVES = new Set<0 | 1 | 2 | 3 | 4>([0, 1, 2, 3, 4]);

export const OPENJELLYKIT_CATEGORY_LABELS: Record<OpenJellyKitCategory, string> = {
  pdf: "PDF",
  image: "Images",
  media: "Audio & Video",
  files: "Files & Archives",
  code: "Developer",
  data: "Data & CSV",
  security: "Security",
  design: "Design & CSS",
  text: "Text",
  calc: "Calculators",
  business: "Business",
  social: "Social & SEO",
};

export function getSubToolAlias(id: string): SubToolAlias | undefined {
  return SUB_TOOL_ALIAS_BY_ID.get(id);
}

export function resolveActiveAlias(id: string): SubToolAlias | undefined {
  const alias = SUB_TOOL_ALIAS_BY_ID.get(id);
  if (!alias || !ENABLED_WAVES.has(alias.wave)) return undefined;
  return alias;
}

export function getActiveSubToolAliases(): SubToolAlias[] {
  return SUB_TOOL_ALIASES.filter((a) => ENABLED_WAVES.has(a.wave));
}

export function getSubToolsForStudio(targetToolId: string): SubToolAlias[] {
  return SUB_TOOL_ALIASES.filter((a) => a.targetToolId === targetToolId);
}
