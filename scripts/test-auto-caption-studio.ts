/**
 * Unit & Integration Verification — Offline AI Auto-Caption & Whisper Studio
 * Zero network, zero model downloads.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildBurnInFfmpegArgs,
  buildStyledAss,
  CAPTION_FONT_VIRTUAL_FILE,
  CAPTION_STYLE_PRESETS,
  chunksToSubtitleCues,
  deleteCue,
  escapeAssText,
  formatAssTimestamp,
  formatCuesToFormat,
  hexToAssColor,
  mergeAdjacentCues,
  needsAacTranscode,
  pcm16ToFloat32,
  resampleToMono16k,
  shiftCues,
  splitCueAtMidpoint,
  updateCueText,
  updateCueTiming,
  WHISPER_MODELS,
  type CaptionStylePresetId,
} from "../src/lib/captions/caption-engine";
import { TOOL_REGISTRY } from "../src/lib/tools/registry";
import { resolveSeoToolBySlug } from "../src/lib/seo/tool-seo-content";
import sitemap from "../src/app/sitemap";

const ROOT = path.resolve(__dirname, "..");

function assertFilesWithoutExt(dir: string, exts: string[]) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      assertFilesWithoutExt(full, exts);
    } else {
      const lower = entry.name.toLowerCase();
      for (const ext of exts) {
        assert.equal(lower.endsWith(ext), false, `Unexpected bundled binary ${full}`);
      }
    }
  }
}

// 1. resampleToMono16k
{
  const left = new Float32Array(48000).fill(0.5);
  const right = new Float32Array(48000).fill(-0.1);
  const out48 = resampleToMono16k([left, right], 48000, 16000);
  assert.equal(out48.length, 16000, "48 kHz -> 16 kHz length mismatch");
  for (let i = 0; i < out48.length; i += 200) {
    assert.ok(Math.abs(out48[i] - 0.2) < 1e-4, "Stereo downmix average mismatch");
    assert.ok(Number.isFinite(out48[i]) && out48[i] >= -1 && out48[i] <= 1);
  }

  const hot = new Float32Array(44100).fill(2.5);
  const out44 = resampleToMono16k([hot], 44100, 16000);
  assert.equal(out44.length, 16000, "44.1 kHz -> 16 kHz length mismatch");
  assert.ok(out44[0] <= 1 && out44[0] >= -1, "Sample must clamp to [-1, 1]");

  // Empty edge case
  assert.equal(resampleToMono16k([], 48000).length, 0);

  // pcm16ToFloat32 roundtrip
  const pcmBytes = new Uint8Array(6);
  const dv = new DataView(pcmBytes.buffer);
  dv.setInt16(0, -32768, true);
  dv.setInt16(2, 0, true);
  dv.setInt16(4, 32767, true);
  const f32 = pcm16ToFloat32(pcmBytes);
  assert.ok(Math.abs(f32[0] + 1) < 1e-4);
  assert.equal(f32[1], 0);
  assert.ok(Math.abs(f32[2] - 1) < 1e-4);
}

// 2. chunksToSubtitleCues
{
  const cues = chunksToSubtitleCues(
    [
      { text: "   ", timestamp: [0, 1] },
      { text: "one two three four five six seven eight", timestamp: [1.0, 5.0] },
      { text: "tail caption", timestamp: [4.5, null] },
    ],
    { maxWordsPerLine: 4, fallbackDurationSec: 8.5 },
  );
  assert.equal(cues.length, 3, "Expected 2 split Reels cues + 1 tail cue");
  assert.equal(cues[0].text, "one two three four");
  assert.equal(cues[1].text, "five six seven eight");
  assert.equal(cues[2].text, "tail caption");
  assert.ok(cues[2].startMs >= cues[1].endMs, "Cues must be monotonic non-overlapping");
  assert.equal(cues[2].endMs, 8500, "Null trailing timestamp must use fallbackDurationSec");
}

// 3. Cue editing helpers
{
  const base = [
    { startMs: 200, endMs: 2200, text: "hello world today" },
    { startMs: 2500, endMs: 4000, text: "second line" },
  ];
  const shifted = shiftCues(base, -500);
  assert.equal(shifted[0].startMs, 0, "shiftCues must clamp startMs at 0");
  assert.equal(shifted[1].startMs, 2000);

  const edited = updateCueText(base, 0, "updated text");
  assert.equal(edited[0].text, "updated text");

  const retimed = updateCueTiming(base, 0, { startMs: 500, endMs: 400 });
  assert.ok(retimed[0].endMs >= retimed[0].startMs + 100, "Minimum 100ms duration enforced");

  const split = splitCueAtMidpoint(base, 0);
  assert.equal(split.length, 3);
  assert.equal(split[0].text, "hello world");
  assert.equal(split[1].text, "today");
  assert.equal(split[0].endMs, split[1].startMs);

  const merged = mergeAdjacentCues(base, 0);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].startMs, 200);
  assert.equal(merged[0].endMs, 4000);
  assert.equal(merged[0].text, "hello world today second line");

  assert.equal(deleteCue(base, 0).length, 1);
}

// 4. ASS builder, escaping, color formatting, karaoke, and exports
{
  assert.equal(hexToAssColor("#FF00AA", 1), "&H00AA00FF");
  assert.equal(hexToAssColor("#000000", 0), "&HFF000000");
  assert.equal(formatAssTimestamp(3_723_450), "1:02:03.45");
  assert.equal(escapeAssText("a{b}c\\d\ne"), "a(b)c/d\\Ne");

  const sampleCues = [
    { startMs: 0, endMs: 2000, text: "hello {evil}\nworld" },
  ];
  for (const presetId of Object.keys(CAPTION_STYLE_PRESETS) as CaptionStylePresetId[]) {
    const ass = buildStyledAss(sampleCues, CAPTION_STYLE_PRESETS[presetId].config, {
      width: 1080,
      height: 1920,
    });
    assert.ok(ass.includes("PlayResX: 1080"), `${presetId} missing PlayResX`);
    assert.ok(ass.includes("PlayResY: 1920"), `${presetId} missing PlayResY`);
    assert.ok(!ass.includes("{evil}"), `${presetId} failed to escape raw ASS override braces`);
    assert.ok(ass.includes("\\N"), `${presetId} failed to encode newline as \\N`);
    if (CAPTION_STYLE_PRESETS[presetId].config.karaoke) {
      assert.ok(/\{\\k\d+\}/.test(ass), `${presetId} missing karaoke \\k tags`);
    }
  }

  const srt = formatCuesToFormat(sampleCues, "srt");
  const vtt = formatCuesToFormat(sampleCues, "vtt");
  const txt = formatCuesToFormat(sampleCues, "txt");
  assert.ok(srt.includes("00:00:00,000 --> 00:00:02,000"));
  assert.ok(vtt.startsWith("WEBVTT"));
  assert.ok(txt.includes("hello {evil}"));
}

// 5. buildBurnInFfmpegArgs & AAC container helper
{
  const copyArgs = buildBurnInFfmpegArgs({
    inputPath: "/mnt_0/clip.mp4",
    assPath: "captions.ass",
    outputPath: "out.mp4",
    fontsDir: ".",
    audioMode: "copy",
  });
  assert.ok(copyArgs.includes("-i") && copyArgs.includes("/mnt_0/clip.mp4"));
  assert.ok(copyArgs.includes(`ass=captions.ass:fontsdir=.`));
  assert.ok(copyArgs.includes("yuv420p"));
  assert.ok(copyArgs.includes("+faststart"));
  assert.ok(copyArgs.includes("copy"));

  const aacArgs = buildBurnInFfmpegArgs({
    inputPath: "/mnt_0/clip.webm",
    assPath: "captions.ass",
    outputPath: "out.mp4",
    audioMode: "aac",
  });
  assert.ok(aacArgs.includes("aac"));
  assert.equal(needsAacTranscode("demo.mp4"), false);
  assert.equal(needsAacTranscode("demo.mkv"), true);
  assert.equal(CAPTION_FONT_VIRTUAL_FILE, "caption.ttf");
  assert.equal(WHISPER_MODELS["tiny-en"].multilingual, false);
  assert.equal(WHISPER_MODELS.tiny.multilingual, true);
  assert.equal(WHISPER_MODELS.base.multilingual, true);
}

// 6. Integration parity & zero binary bloat check
{
  const tool = TOOL_REGISTRY.find((t) => t.id === "auto-caption-studio");
  assert.ok(tool, "auto-caption-studio missing from TOOL_REGISTRY");
  assert.equal(tool.requiresEngine, false, "auto-caption-studio must lazy-load engines");

  const appShellSrc = fs.readFileSync(path.join(ROOT, "src/components/shell/app-shell.tsx"), "utf8");
  assert.ok(appShellSrc.includes('"auto-caption-studio": AutoCaptionStudio'));

  const modalSrc = fs.readFileSync(
    path.join(ROOT, "src/components/dialogs/save-result-modal.tsx"),
    "utf8",
  );
  assert.ok(modalSrc.includes('handleHandoff("auto-caption-studio"'));

  const seo = resolveSeoToolBySlug("auto-caption-studio");
  assert.ok(seo, "auto-caption-studio missing from resolveSeoToolBySlug");

  const urls = sitemap();
  assert.ok(
    urls.some((u) => u.url.endsWith("/tools/auto-caption-studio/")),
    "auto-caption-studio missing from sitemap()",
  );

  const nextConfig = fs.readFileSync(path.join(ROOT, "next.config.ts"), "utf8");
  assert.ok(nextConfig.includes("sharp$: false"));
  assert.ok(nextConfig.includes('"onnxruntime-node$": false'));
  assert.ok(nextConfig.includes("ort-wasm") && nextConfig.includes("emit: false"));

  assertFilesWithoutExt(path.join(ROOT, "public"), [".onnx", ".ttf", ".otf"]);
}

console.log("✅ test-auto-caption-studio: all assertions passed");
