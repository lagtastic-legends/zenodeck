# ZenoDeck & ZenoTap v1.0.43 Release Notes

**Release Date:** December 2, 2026  
**Build:** Signed Universal & Split-ABI Release APKs + Apple iOS `.mobileconfig` Configuration Profile (`versionName 1.0.43`, `versionCode 10043`)  
**Engine:** CSPRNG-Hardened ZenoTap Gateway, Strict SSRF/Origin Enforcement, Memoized Haptics, Deferred Lottie Search, Accessible Modal & Skip-Navigation Shell, Capacitor 8, Next.js 16 / React 19

---

## 🌟 Executive Overview
ZenoDeck & ZenoTap `v1.0.43` delivers a full-stack **Performance, UI/UX & Accessibility, and Security/Test Hardening** upgrade across web, API routes, Next.js build pipeline, Android manifest, and GitHub CI. Every automated CI check—now including ESLint (`0` errors), full-codebase integrity (`362/362`), and dedicated security/perf/a11y runtime tests—runs automatically on every commit.

---

## 🚀 Key Highlights

### 1. 🛡️ Security, Origin & SSRF Hardening
- **ZenoTap Cryptographic & Origin Guards (`src/lib/zenotap/security.ts`, `device/pair`, `sync`)**: Eliminated static HMAC secret fallbacks in favor of ephemeral `crypto.randomBytes(32)` generation when `ZENOTAP_SIGNING_SECRET` is unset, switched 6-digit pairing codes to `crypto.randomInt(100000, 1000000)`, added rate limiting to unauthenticated `GET` pair polling (`30 req/min`), bounded in-memory rate-limit key cardinality (`5,000` cap + expired sweep), and replaced `.includes()` origin checks with strict URL/Origin tuple validation + explicit Capacitor origin allowlisting.
- **AI Route, Media Proxy & Platform Lockdown (`/api/ai`, `/api/media/download`, `stream-security.ts`, `next.config.ts`, `AndroidManifest.xml`)**: Moved `GEMINI_API_KEY` out of upstream URL query strings into `x-goog-api-key`, added IP rate limiting (`20 req/min`), 64 KB body/turn caps, `AbortSignal.timeout(25_000)`, and sanitized error payloads. Unified `isYouTubeUrl()` and `getMediaUpstreamReferer()` in `stream-security.ts`, enforced `isAllowedStreamHost()` before streaming inside `/api/media/download`, added `X-Content-Type-Options`, `Referrer-Policy`, and `Permissions-Policy` response headers, and set `android:allowBackup="false"`.

### 2. ⚡ Performance & Bundle Optimization
- **Zero-Churn Haptics & Deferred Assets (`src/hooks/use-haptics.ts`, `search-lottie-icon.tsx`, `app-shell.tsx`, `tool-grid.tsx`, `next.config.ts`)**: Memoized `useHaptics()` with `useMemo` to prevent modal effect/listener re-subscriptions, deferred the 1,332-line `search-lottie.json` + `lottie-web` engine until user interaction (rendering an instant Lucide `<Search />` icon initially), removed 10 dead `lazy(...)` imports in `app-shell.tsx`, enabled `experimental.optimizePackageImports: ["lucide-react", "framer-motion"]`, and applied `.tool-card-deferred` (`content-visibility: auto; contain-intrinsic-size: auto none auto 136px;`) to off-screen below-the-fold tool tiles (`index >= 6`).

### 3. ♿ UI/UX, Accessibility & CI Verification
- **Nested-Safe `ZenoModal`, Skip Navigation & High-Contrast Focus (`zeno-modal.tsx`, `app-shell.tsx`, `globals.css`)**: Added ref-counted `activeModalStack`, `#zeno-app-root` `inert` background locking, focus capture/restore, topmost `Escape`/`Tab` scoping, `useId()` `aria-labelledby`/`aria-describedby`, and `overscroll-behavior: contain` scroll containment without mutating `body.style.overflow`. Added `.zeno-skip-link` targeting `#main-content`, global `:focus-visible` focus rings, and expanded `@media (prefers-reduced-motion: reduce)` handling.
- **CI & Test Expansion (`eslint.config.mjs`, `.github/workflows/ci.yml`, `package.json`)**: Re-enabled core non-OOM ESLint checks (fixing all surfaced errors), added `npm run lint` to GitHub Actions CI, created `scripts/test-security-perf-a11y-hardening.ts`, and wired `test-popups-and-presets.ts`, `test-responsive-all-devices.ts`, `test-zenotap-ui-ux.ts`, `test-audio-20-modules.ts`, `test-zenodeck-full-system.ts`, and `test-full-codebase-integrity.ts` directly into `test:ci`.
