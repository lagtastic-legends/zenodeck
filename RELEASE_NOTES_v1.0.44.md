# ZenoDeck & ZenoTap v1.0.44 Release Notes

**Release Date:** December 2, 2026  
**Build:** Signed Universal & Split-ABI Release APKs + Apple iOS `.mobileconfig` Configuration Profile (`versionName 1.0.44`, `versionCode 10044`)  
**Engine:** Dedicated YouTube vs. Social Downloader Decks, Unified Auto-Save Pipeline, Post-Save Audio Extraction & Studio Handoff Modal, Capacitor 8, Next.js 16 / React 19

---

## 🌟 Executive Overview
ZenoDeck & ZenoTap `v1.0.44` separates the **Universal Media Downloader** into dedicated **YouTube Video Downloader** and **Social & Web Downloader** sections, unifies **automatic device saving** across every Web, Android `MediaMuxer`, and background queue download path, and automatically launches an upgraded **Post-Save Popup Window (`SaveResultModal`)** featuring one-tap **Audio Extraction** (`MP3 320k`, `M4A AAC`, `WAV Lossless`, `FLAC Lossless`) and **Studio Tools** (`Slowed + Reverb`, `8D Audio Studio`, `Trim / Ringtone`, `Compress Video`, `Convert to GIF`, `Mute Video`, `ZenoTap Vault`).

---

## 🚀 Key Highlights

### 1. 🎬 Dedicated YouTube Video Downloader vs. Social & Web Downloader Sections
- **Section Deck Switcher (`src/components/tools/youtube-downloader.tsx`)**: Separates **YouTube Video Downloader** (`4K/8K DASH Mux · Shorts · Batch Playlists · Subtitles`) from **Social & Web Downloader** (`TikTok No-WM · Instagram Reels · X/Twitter · Reddit DASH · Facebook · Vimeo · Twitch`) with `aria-pressed` semantic toggles, non-color-only active underline/badge indicators, interactive platform strip pills, explicit `<label htmlFor>` input linkage, and automatic platform routing when typing, pasting, loading the 4K sample, or resolving URLs.

### 2. 💾 Unified Auto-Save & Android Native Blob Hydration
- **`finalizeMediaDownloadSave` & `resolveHandoffFile` (`src/lib/media/handoff-file.ts`, `downloader.ts`, `download-queue-runner.ts`, `youtube-downloader.tsx`)**: Routes all completed YouTube, yt-dlp fallback, Universal/Social direct/HLS/DASH, Android `MediaMuxer` (`savedNativePath`), and background queue downloads through automatic Web/Android device saving followed immediately by opening `SaveResultModal`.
- **Zero-Byte Android Placeholder Resolution**: Automatically hydrates 0-byte native mux placeholder `Blob`s via `Capacitor.convertFileSrc` HTTP fetch with `@capacitor/filesystem` base64 fallback so downstream converters and editors receive a full non-empty `File` object seamlessly.

### 3. 🎵 Post-Save Popup Window: Audio Extraction & Studio Tools
- **Audio Extraction & Preset Pre-Loading (`save-result-modal.tsx`, `useWorkstationStore.ts`, `media-converter.tsx`)**: Added structured `HandoffOptions` (`targetMode`, `audioFormat`, `audioKbps`) so picking `MP3 320k`, `M4A AAC`, `WAV Lossless`, or `FLAC Lossless` from the post-save modal opens **Media Converter** pre-configured to that exact format and quality preset alongside quick handoffs to `Slowed + Reverb`, `8D Audio Studio`, `Trim / Ringtone`, `Compress Video`, `Convert to GIF`, `Mute Video`, and `ZenoTap Vault`.
- **Verification**: Added `scripts/test-downloader-sections-and-postsave.ts` and `scripts/test-v1-0-44-release.ts` to `test:ci` with `0` TypeScript/ESLint errors and full Web + Capacitor mobile export parity.
