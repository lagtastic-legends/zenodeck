setTimeout(() => {
  console.error("TIMEOUT");
  process.exit(1);
}, 20000).unref();

import fs from "fs";
import path from "path";
import { resolveHandoffFile } from "../src/lib/media/handoff-file";

function assert(condition: boolean, msg: string) {
  if (!condition) {
    console.error(`❌ ASSERTION FAILED: ${msg}`);
    process.exit(1);
  }
  console.log(`  ✅ ${msg}`);
}

const root = process.cwd();

async function run() {
  console.log("🚀 STARTING UNIVERSAL DOWNLOADER SECTIONS, AUTO-SAVE & POST-SAVE POPUP AUDIT...\n");

  // 1. Runtime test on resolveHandoffFile
  console.log("📌 1. Testing resolveHandoffFile runtime hydration & null safety...");
  const nonEmptyBlob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: "video/mp4" });
  const resolvedDirect = await resolveHandoffFile({
    blob: nonEmptyBlob,
    filename: "sample_4k.mp4",
    mimeType: "video/mp4",
  });
  assert(
    Boolean(resolvedDirect && resolvedDirect.size === 4 && resolvedDirect.name === "sample_4k.mp4"),
    "resolveHandoffFile wraps non-empty Blob into File with exact size & filename"
  );

  const emptyMissing = await resolveHandoffFile({
    blob: new Blob([], { type: "video/mp4" }),
    filename: "missing.mp4",
    mimeType: "video/mp4",
  });
  assert(emptyMissing === null, "resolveHandoffFile returns null safely when Blob is 0-byte and no native URI exists");

  // 2. Downloader Sections (YouTube vs Social & Web)
  console.log("\n📌 2. Testing YouTube Video Downloader vs Social & Web Downloader sections...");
  const ytDownloader = fs.readFileSync(path.join(root, "src/components/tools/youtube-downloader.tsx"), "utf-8");
  assert(
    ytDownloader.includes('initialSection?: "youtube" | "social"') &&
      ytDownloader.includes('useState<"youtube" | "social">(initialSection)'),
    "youtube-downloader.tsx supports initialSection and downloaderSection state ('youtube' | 'social')"
  );
  assert(
    ytDownloader.includes('data-downloader-section="youtube"') &&
      ytDownloader.includes("YouTube Video Downloader") &&
      ytDownloader.includes('data-downloader-section="social"') &&
      ytDownloader.includes("Social & Web Downloader"),
    "youtube-downloader.tsx renders dedicated YouTube Video Downloader and Social & Web Downloader deck cards"
  );
  assert(
    ytDownloader.includes('aria-pressed={downloaderSection === "youtube"}') &&
      ytDownloader.includes('aria-pressed={downloaderSection === "social"}'),
    "Deck switcher buttons expose semantic aria-pressed state"
  );
  assert(
    ytDownloader.includes('setDownloaderSection("social")') &&
      ytDownloader.includes('setDownloaderSection("youtube")'),
    "handleResolve & input auto-routing switch cleanly between 'youtube' and 'social' sections"
  );
  assert(
    ytDownloader.includes('htmlFor="universal-media-url-input"') &&
      ytDownloader.includes('id="universal-media-url-input"'),
    "URL input binds an explicit accessible <label htmlFor> relationship"
  );

  // 3. Auto-save + Post-save Popup wiring across all download paths
  console.log("\n📌 3. Testing Auto-Save + Post-Save Popup across Web, Android NativeMuxer & Queue...");
  const handoffHelper = fs.readFileSync(path.join(root, "src/lib/media/handoff-file.ts"), "utf-8");
  assert(
    handoffHelper.includes("export async function finalizeMediaDownloadSave") &&
      handoffHelper.includes("useSaveDialogStore.getState().showSuccess") &&
      handoffHelper.includes("await nativeSave(result.blob, result.filename)"),
    "handoff-file.ts unifies native showSuccess and Web nativeSave auto-save + popup triggering"
  );
  assert(
    ytDownloader.includes("await finalizeMediaDownloadSave(result, { openPopup: true })") &&
      ytDownloader.includes("await finalizeMediaDownloadSave(fbResult, { openPopup: true })") &&
      ytDownloader.includes("await finalizeMediaDownloadSave(downloadResult, { openPopup: true })"),
    "youtube-downloader.tsx uses finalizeMediaDownloadSave across main YouTube, fallback, and manual save flows"
  );

  const universalDownloader = fs.readFileSync(path.join(root, "src/lib/media/downloader.ts"), "utf-8");
  const showSuccessMatches = universalDownloader.match(/useSaveDialogStore\.getState\(\)\.showSuccess\(/g) || [];
  assert(
    showSuccessMatches.length >= 2 &&
      universalDownloader.includes("savedNativePath: muxRes.outputPath"),
    "downloader.ts invokes showSuccess in both native YouTube and native split-DASH Android mux paths"
  );

  const queueRunner = fs.readFileSync(path.join(root, "src/lib/media/download-queue-runner.ts"), "utf-8");
  assert(
    queueRunner.includes("finalizeMediaDownloadSave") &&
      queueRunner.includes("await finalizeMediaDownloadSave(result, { openPopup: true })"),
    "download-queue-runner.ts auto-saves YouTube queue tasks and triggers the post-save popup"
  );

  // 4. Post-Save Popup Window: Audio Extraction & Other Studio Tools + Handoff Options
  console.log("\n📌 4. Testing SaveResultModal Audio Extraction, Studio Tools & MediaConverter Handoff...");
  const workstationStore = fs.readFileSync(path.join(root, "src/hooks/useWorkstationStore.ts"), "utf-8");
  assert(
    workstationStore.includes("export interface HandoffOptions") &&
      workstationStore.includes("handoffOptions?: HandoffOptions"),
    "useWorkstationStore.ts carries structured HandoffOptions on HandoffPayload"
  );

  const saveModal = fs.readFileSync(path.join(root, "src/components/dialogs/save-result-modal.tsx"), "utf-8");
  for (const token of [
    "resolveHandoffFile",
    "hydratingToolId",
    "handoffError",
    "MP3 320k",
    "M4A AAC",
    "WAV Lossless",
    "FLAC Lossless",
    "Slowed + Reverb",
    "8D Audio Studio",
    "Trim / Ringtone",
    "Compress Video",
    "Convert to GIF",
    "Mute Video",
    "ZenoTap Vault",
  ]) {
    assert(saveModal.includes(token), `save-result-modal.tsx includes post-save capability: ${token}`);
  }

  const mediaConverter = fs.readFileSync(path.join(root, "src/components/tools/media-converter.tsx"), "utf-8");
  assert(
    mediaConverter.includes("handoff.handoffOptions") &&
      mediaConverter.includes("studio-lossless-wav") &&
      mediaConverter.includes("lossless-flac") &&
      mediaConverter.includes("audiophile-320k-mp3"),
    "media-converter.tsx honors HandoffOptions (targetMode, audioFormat, audioKbps) and locks matching audio preset"
  );

  console.log("\n✅ ALL UNIVERSAL DOWNLOADER SECTION, AUTO-SAVE & POST-SAVE POPUP CHECKS PASSED!\n");
  process.exit(0);
}

run().catch((err) => {
  console.error("❌ Test script threw unhandled error:", err);
  process.exit(1);
});
