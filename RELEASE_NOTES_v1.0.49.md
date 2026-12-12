# ZenoDeck & ZenoTap v1.0.49 Release Notes

**Release Date:** December 12, 2026  
**Build:** Signed Universal & Split-ABI Release APKs + Apple iOS `.mobileconfig` Configuration Profile (`versionName 1.0.49`, `versionCode 10049`)  
**Engine:** Google / Brave Search / Bing / DuckDuckGo Technical SEO (`914` Canonical Sitemap URLs, Schema.org JSON-LD, Hero LCP, `1200×630` `/opengraph-image`, IndexNow), Waves 0–4 (`60` Studios · `845` Tools), Capacitor 8, Next.js 16 / React 19

---

## 🌟 Executive Overview
ZenoDeck & ZenoTap `v1.0.49` unlocks full **search engine discoverability** across Google, Brave Search, Bing, DuckDuckGo, and Yandex—exposing **914 canonical trailing-slash URLs** across `/tools/`, `12` category pillar hubs (`/category/[category]/`), and per-tool interactive SSR/ISR landing pages (`/tools/[slug]/`) complete with Schema.org rich snippets and automated IndexNow submission, while keeping Capacitor Android APKs lean and fast.

---

## 🚀 Key Highlights

### 1. 🌐 Crawlable Direct Tool & Category Landing Pages (`/tools/`, `/category/*`, `/tools/*`)
- **All Tools Directory (`/tools/`)**: Full SSR HTML catalog organizing all `845` ZenoDeck tools across `12` categories with instant client search filtering.
- **12 Category Pillar Hubs (`/category/[category]/`)**: Statically generated category pages (`PDF`, `Images`, `Audio & Video`, `Files`, `Developer`, `Data & CSV`, `Security`, `Design & CSS`, `Text`, `Calculators`, `Business`, `Social & SEO`) with `CollectionPage`, `BreadcrumbList`, and `FAQPage` JSON-LD.
- **Live Interactive Tool Pages (`/tools/[slug]/`)**: Pre-renders `72` flagship studios/aliases at build time and caches all remaining tools via Edge ISR (`revalidate = 86400`), mounting the active studio workspace above a crawlable Technical Guide, 3-step workflow, visible FAQs, and Related Tools internal link mesh.

### 2. 📊 Schema.org JSON-LD, Core Web Vitals LCP & `1200×630` OpenGraph Card
- **Rich Snippets (`json-ld.ts`)**: XSS-safe `WebSite` (`SearchAction`), `Organization`, `WebApplication`, `BreadcrumbList`, `FAQPage`, and `CollectionPage` structured data across Home, Category, and Tool routes.
- **Immediate Hero `<h1>` Paint (`dashboard-view.tsx`)**: Eliminated initial `opacity: 0` Framer Motion delay blocking First/Largest Contentful Paint (`FCP`/`LCP`).
- **Social & SERP Preview Card (`src/app/opengraph-image.tsx`)**: Static `1200×630` obsidian PNG preview replacing square icon fallbacks.

### 3. 📡 Complete `sitemap.xml`, `robots.txt` & IndexNow Submission
- Expanded `sitemap.ts` from `4` -> **`914`** trailing-slash URLs matching `trailingSlash: true`, added explicit `Googlebot` / `Bingbot` / `*` directives in `robots.ts`, wired env-driven Search Console/Webmaster verification tags (`src/config/site.ts`), and added `/api/indexnow` + `scripts/submit-indexnow.ts` (`public/zenodeck845tools00indexnowkey2026.txt`).
- Updated `scripts/build-mobile-export.ts` to cleanly stash and restore dynamic `[slug]` & `[category]` routes during `MOBILE_EXPORT=1` APK builds (`27/27` static pages verified, `0` APK/WASM bloat).
