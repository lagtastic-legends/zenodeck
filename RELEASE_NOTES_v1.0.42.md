# ZenoDeck & ZenoTap v1.0.42 Release Notes

**Release Date:** December 1, 2026  
**Build:** Signed Universal & Split-ABI Release APKs + Apple iOS `.mobileconfig` Configuration Profile (`versionName 1.0.42`, `versionCode 10042`)  
**Engine:** Customizable iPhone / iPad `.mobileconfig` Profile Configurator, Lossless Image Compressor, Universal Media Downloader, Studio Audio DSP Engine, Zero-Latency Android IME (`com.omnitool.app`), Capacitor 8, Next.js 16 / React 19

---

## 🌟 Executive Overview
ZenoDeck v1.0.42 delivers full **Apple iPhone & iPad Configuration Profile (`.mobileconfig`) support** and attaches the updated `.mobileconfig` profile directly to GitHub Releases alongside all Android APK variants. Users can install ZenoDeck directly onto their iOS Home Screen in full-screen standalone mode via Safari, customize Home Screen labels and quick-launch tool shortcuts (`?tool=<slug>`), and inspect clear Chrome/in-app browser warnings and `VPN & Device Management` install steps inside the unified **Get ZenoDeck** dialog.

---

## 🚀 Key Features & Upgrades

### 1. 🍏 Customizable Apple `.mobileconfig` Profile Engine & API (`src/lib/ios/mobileconfig.ts`, `src/app/api/ios-profile/route.ts`)
- **Dynamic iOS Web Clip Plist Generator**: Generates validated Apple `com.apple.webClip.managed` `.mobileconfig` payloads with embedded ZenoDeck PNG `<data>`, `FullScreen`, `IgnoreManifestScope: true`, `IsRemovable`, XML entity escaping (`escapeXml`), and deterministic RFC-4122 UUIDs for custom tool shortcuts alongside ZenoDeck's canonical UUIDs.
- **Origin & URL Security**: `validateIosProfileUrl` and `isSameTrustedOrigin` enforce strict same-origin tuple checks, HTTPS enforcement, credential blocking, and opaque `"null"` origin rejection before generating any profile.
- **Static Profile & GitHub Release Asset**: Updated `public/zenodeck.mobileconfig` with `<key>IgnoreManifestScope</key><true/>` and updated `.github/workflows/release.yml` so `zenodeck.mobileconfig` and `zenodeck-v1.0.42.mobileconfig` are automatically attached to GitHub Releases.

### 2. 📱 Interactive iPhone Setup UI, Deep Links & Apple PWA Polish (`src/components/dialogs/ios-profile-card.tsx`, `app-download-modal.tsx`, `layout.tsx`, `nav-store.ts`)
- **Auto-Promoted iPhone Card & Safari Link**: `IosProfileCard` promotes to the top on iOS/iPadOS (`order-first`), exposes Home Screen label customization, quick-launch tool selection from `TOOL_REGISTRY`, clipboard sharing, a Chrome/in-app browser warning when not opened in Safari, and an `<a href>` profile installer link intentionally omitting the HTML `download` attribute so iOS Safari launches Apple's Profile Installer sheet directly.
- **Apple Web App Metadata & `?tool=` Routing**: Added Next.js `appleWebApp` standalone tags + `/icons/icon-192.png` Apple touch icon in `src/app/layout.tsx`, `?tool=<slug>` deep-link resolution in `resolveInitialViewFromLocation` (`src/lib/navigation/nav-store.ts`), and `navigator.install()` / single-use `beforeinstallprompt` gating in `src/lib/pwa/pwa-store.ts`.

---

## 🧪 Verification & Release Packaging
- **iOS Profile Verification Suite (`scripts/test-ios-profile-config.ts`)**: Verified `.mobileconfig` plist generation, XML injection escaping, SSRF/origin validation, `/api/ios-profile` route responses & headers, `?tool=` routing, and Safari UI behavior.
- **Full Codebase & CI Suite**: `npx tsc --noEmit`, `npm test`, `npm run test:ci`, `scripts/test-full-codebase-integrity.ts`, `npm run build`, and `npm run build:mobile` all verified green cleanly.
