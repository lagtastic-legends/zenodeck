# ZenoDeck & ZenoTap v1.0.48 Release Notes

**Release Date:** December 11, 2026  
**Build:** Signed Universal & Split-ABI Release APKs + Apple iOS `.mobileconfig` Configuration Profile (`versionName 1.0.48`, `versionCode 10048`)  
**Engine:** Waves 0–4 Complete (`60` Consolidated Studios · `845` Local Modes), Lean On-Device TypeScript & WebAssembly Architecture, Capacitor 8, Next.js 16 / React 19

---

## 🌟 Executive Overview
ZenoDeck & ZenoTap `v1.0.48` delivers the complete **Waves 0–4 expansion**—growing the local privacy suite to **60 curated studio modules** and **845 searchable, deep-linkable tools** running 100% on-device with zero cloud uploads, paired with multi-viewport Chromium QA hardening across Desktop, Tablet, and Mobile.

---

## 🚀 Key Highlights

### 1. 🧩 UI/UX Scale Architecture (`Wave 0`)
- **Omni-Launcher & Deep-Link Routing (`#slug` / `?tool=slug`)**: Search and launch any of **845 live modes** across `12` source categories via Super-Sector tabs, collapsible Sector sidebars, Quick Jump Pinned/Recent strips, breadcrumb sub-mode pills, and accessible `StudioFrame` / `StudioModeBar` controls (`>= 44px` mobile touch targets).

### 2. 📄 Docs, Imaging, Archives & Media Utilities (`Wave 1` — `8` Studios)
- `PdfPageStudio`, `PdfStampRedact`, `PdfConvertOcr` (with offline `pdf.worker.min.mjs`), `ImageConverterBatch`, `ImageDarkroomFx`, `MockupFrameStudio`, `ArchiveFileInspector`, and `MediaUtilitySuite` (subtitles, synth/DTMF/tuner, waveform export, WAV joiner).

### 3. 💻 Developer, Data Spreadsheets & Cryptography (`Wave 2` — `5` Studios)
- `DevFormatterWorkbench`, `DevRegexNetworkLab`, `DevCodecEncodingLab`, `DataSpreadsheetStudio` (CSV/XLSX/Parquet/JSON/YAML/TOML/XML, pivot, SQL, GeoJSON & hypothesis stats), and `SecurityCryptoVault` (WebCrypto AES-256-GCM, SHA/BLAKE3/HMAC/Bcrypt, ECDSA/RSA keypairs, TOTP, JWT & PII redaction).

### 4. 🎨 Design Systems, CSS/SVG & Text/Markdown (`Wave 3` — `4` Studios)
- `DesignColorStudio` (`culori` OKLCH/P3/WCAG contrast + color vision simulation), `CssSvgWorkbench` (CSS gradients/glassmorphism/clamp/grid, `svgo/browser` optimizer, React JSX & Canvas rasterizer), `TextWritingWorkbench` (12 case modes, cleaners, extractors, ROT13/Morse/NATO/Braille), and `MarkdownDocsStudio` (split preview, TOC, DOCX/EPUB extraction, CSV Mail Merge ZIP).

### 5. 🧮 Math, Units, Business Finance & Social/SEO (`Wave 4` — `4` Studios)
- `CalcMathScienceDeck` (zero-`eval` parser, `BigInt`, algebra, geometry, Ohm's Law), `CalcUnitTimeHealth` (unit converter, world clock, Pomodoro, BMI, CSPRNG picker), `BusinessFinanceSuite` (`@cantoo/pdf-lib` invoices, `recharts` amortization & compound charts, IBAN mod-97, `jsbarcode`, offline receipt OCR), and `SocialSeoStudio` (headline scorer, thread splitter, Unicode font stylizer, SERP/OG/JSON-LD/`sitemap.xml`).

### 6. 🛠️ Cross-Viewport Polish & Quality Assurance
- Eliminated cold-start React hydration `#418`, fixed same-document `hashchange` routing, resolved TopBar label spacing across `955px`–`1440px`, fixed mobile `100vw` scrollbar overflow (`0px` horizontal shift at `390×844`), resolved browser ESM `js-yaml` import warnings, staged local `/sounds/*.wav` assets, and passed full CI (`typecheck`, `lint`, `test:ci`, `build:mobile`, `build`).
