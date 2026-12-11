/**
 * Wave 1 Zero-Latency Media, Subtitle & WebAudio Utilities Engine
 * ===============================================================
 * Pure TypeScript SRT/VTT/ASS subtitle parser & shifter, PCM WAV builder,
 * WebAudio DSP offline buffer operations (concat, normalize, fade, mono, silence trim),
 * pitch autocorrelation (tuner), waveform PNG generator & ID3v2 MP3 tag prepender.
 */

import { zipSync, strToU8 } from "fflate";

export interface SubtitleCue {
  startMs: number;
  endMs: number;
  text: string;
}

export function parseSubtitleTimestamp(ts: string): number {
  const clean = ts.trim().replace(",", ".");
  const parts = clean.split(":");
  if (parts.length === 3) {
    const h = Number.parseFloat(parts[0]) || 0;
    const m = Number.parseFloat(parts[1]) || 0;
    const s = Number.parseFloat(parts[2]) || 0;
    return Math.round((h * 3600 + m * 60 + s) * 1000);
  }
  if (parts.length === 2) {
    const m = Number.parseFloat(parts[0]) || 0;
    const s = Number.parseFloat(parts[1]) || 0;
    return Math.round((m * 60 + s) * 1000);
  }
  return 0;
}

export function formatSubtitleTimestamp(ms: number, separator: "," | "."): string {
  const clamped = Math.max(0, Math.round(ms));
  const h = Math.floor(clamped / 3_600_000);
  const m = Math.floor((clamped % 3_600_000) / 60_000);
  const s = Math.floor((clamped % 60_000) / 1000);
  const rem = clamped % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}${separator}${String(rem).padStart(3, "0")}`;
}

export function parseSubtitles(raw: string): SubtitleCue[] {
  const normalized = raw.replace(/\r\n?/g, "\n").replace(/^WEBVTT[^\n]*\n+/i, "").trim();
  if (!normalized) return [];

  // ASS/SSA Dialogue fallback
  if (/^Dialogue:/im.test(normalized)) {
    const cues: SubtitleCue[] = [];
    for (const line of normalized.split("\n")) {
      if (!line.startsWith("Dialogue:")) continue;
      const fields = line.slice(9).split(",");
      if (fields.length < 10) continue;
      const startMs = parseSubtitleTimestamp(fields[1]);
      const endMs = parseSubtitleTimestamp(fields[2]);
      const text = fields.slice(9).join(",").replace(/\{[^}]*\}/g, "").replace(/\\N/gi, "\n").trim();
      cues.push({ startMs, endMs, text });
    }
    return cues;
  }

  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];
  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trimEnd());
    const timingIdx = lines.findIndex((l) => l.includes("-->"));
    if (timingIdx === -1) continue;
    const [rawStart, rawEnd] = lines[timingIdx].split("-->").map((p) => p.trim().split(/\s+/)[0]);
    const text = lines.slice(timingIdx + 1).join("\n").trim();
    cues.push({
      startMs: parseSubtitleTimestamp(rawStart),
      endMs: parseSubtitleTimestamp(rawEnd),
      text,
    });
  }
  return cues;
}

export function convertAndShiftSubtitles(
  raw: string,
  targetFormat: "srt" | "vtt" | "ass" | "txt",
  shiftMs = 0,
): string {
  const cues = parseSubtitles(raw).map((c) => ({
    startMs: Math.max(0, c.startMs + shiftMs),
    endMs: Math.max(100, c.endMs + shiftMs),
    text: c.text,
  }));

  if (targetFormat === "txt") {
    return cues.map((c) => c.text).join("\n");
  }
  if (targetFormat === "vtt") {
    const body = cues
      .map((c) => `${formatSubtitleTimestamp(c.startMs, ".")} --> ${formatSubtitleTimestamp(c.endMs, ".")}\n${c.text}`)
      .join("\n\n");
    return `WEBVTT\n\n${body}\n`;
  }
  if (targetFormat === "ass") {
    const header = `[Script Info]\nScriptType: v4.00+\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Default,Arial,20,&H00FFFFFF,&H000000FF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,2,0,2,10,10,10,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text`;
    const events = cues.map((c) => {
      const s = formatSubtitleTimestamp(c.startMs, ".").slice(1, 11);
      const e = formatSubtitleTimestamp(c.endMs, ".").slice(1, 11);
      return `Dialogue: 0,${s},${e},Default,,0,0,0,,${c.text.replace(/\n/g, "\\N")}`;
    });
    return `${header}\n${events.join("\n")}\n`;
  }
  return cues
    .map((c, idx) => `${idx + 1}\n${formatSubtitleTimestamp(c.startMs, ",")} --> ${formatSubtitleTimestamp(c.endMs, ",")}\n${c.text}`)
    .join("\n\n") + "\n";
}

export function encodeWavPcm16(channels: Float32Array[], sampleRate: number): Uint8Array {
  const numChannels = Math.max(1, channels.length);
  const length = channels[0]?.length ?? 0;
  const dataBytes = length * numChannels * 2;
  const buf = new Uint8Array(44 + dataBytes);
  const view = new DataView(buf.buffer);

  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) buf[off + i] = s.charCodeAt(i);
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i] ?? 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return buf;
}

export function processPcmChannels(
  channels: Float32Array[],
  sampleRate: number,
  op: "normalize" | "fade" | "trim-silence" | "mono" | "stereo",
): Float32Array[] {
  const len = channels[0]?.length ?? 0;
  if (len === 0) return channels;

  if (op === "mono") {
    const mono = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      let sum = 0;
      for (const ch of channels) sum += ch[i];
      mono[i] = sum / channels.length;
    }
    return [mono];
  }
  if (op === "stereo") {
    if (channels.length >= 2) return [channels[0], channels[1]];
    return [new Float32Array(channels[0]), new Float32Array(channels[0])];
  }
  if (op === "normalize") {
    let peak = 0;
    for (const ch of channels) {
      for (let i = 0; i < ch.length; i++) peak = Math.max(peak, Math.abs(ch[i]));
    }
    const gain = peak > 1e-4 ? 0.96 / peak : 1;
    return channels.map((ch) => ch.map((v) => v * gain));
  }
  if (op === "fade") {
    const fadeSamples = Math.min(Math.floor(len / 3), Math.round(sampleRate * 1.5));
    return channels.map((ch) => {
      const copy = new Float32Array(ch);
      for (let i = 0; i < fadeSamples; i++) {
        const g = i / Math.max(1, fadeSamples);
        copy[i] *= g;
        copy[len - 1 - i] *= g;
      }
      return copy;
    });
  }
  // trim-silence
  const thresh = 0.012;
  let start = 0;
  let end = len - 1;
  while (start < end && channels.every((c) => Math.abs(c[start]) < thresh)) start++;
  while (end > start && channels.every((c) => Math.abs(c[end]) < thresh)) end--;
  return channels.map((c) => c.slice(start, end + 1));
}

export function prependId3v2Tags(
  mp3Bytes: Uint8Array,
  tags: { title?: string; artist?: string; album?: string },
): Uint8Array {
  // Skip existing ID3v2 header if present
  let bodyOffset = 0;
  if (mp3Bytes.length >= 10 && mp3Bytes[0] === 0x49 && mp3Bytes[1] === 0x44 && mp3Bytes[2] === 0x33) {
    const sz =
      ((mp3Bytes[6] & 0x7f) << 21) |
      ((mp3Bytes[7] & 0x7f) << 14) |
      ((mp3Bytes[8] & 0x7f) << 7) |
      (mp3Bytes[9] & 0x7f);
    bodyOffset = Math.min(mp3Bytes.length, 10 + sz);
  }
  const makeFrame = (id: string, val: string): Uint8Array => {
    const textBytes = strToU8(val);
    const payload = new Uint8Array(1 + textBytes.length);
    payload[0] = 0x03; // UTF-8 encoding
    payload.set(textBytes, 1);
    const frame = new Uint8Array(10 + payload.length);
    for (let i = 0; i < 4; i++) frame[i] = id.charCodeAt(i);
    const dv = new DataView(frame.buffer);
    dv.setUint32(4, payload.length, false);
    frame.set(payload, 10);
    return frame;
  };

  const frames: Uint8Array[] = [];
  if (tags.title?.trim()) frames.push(makeFrame("TIT2", tags.title.trim()));
  if (tags.artist?.trim()) frames.push(makeFrame("TPE1", tags.artist.trim()));
  if (tags.album?.trim()) frames.push(makeFrame("TALB", tags.album.trim()));
  const framesLen = frames.reduce((s, f) => s + f.length, 0);

  const header = new Uint8Array(10);
  header[0] = 0x49; header[1] = 0x44; header[2] = 0x33; // "ID3"
  header[3] = 0x04; header[4] = 0x00; // ID3v2.4
  header[6] = (framesLen >> 21) & 0x7f;
  header[7] = (framesLen >> 14) & 0x7f;
  header[8] = (framesLen >> 7) & 0x7f;
  header[9] = framesLen & 0x7f;

  const rest = mp3Bytes.subarray(bodyOffset);
  const out = new Uint8Array(10 + framesLen + rest.length);
  out.set(header, 0);
  let pos = 10;
  for (const f of frames) {
    out.set(f, pos);
    pos += f.length;
  }
  out.set(rest, pos);
  return out;
}

export function renderWaveformPngCanvas(samples: Float32Array, width = 1200, height = 320): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const ctx = c.getContext("2d");
  if (!ctx) return c;

  ctx.fillStyle = "#0a0813";
  ctx.fillRect(0, 0, width, height);
  const mid = height / 2;
  const step = Math.max(1, Math.floor(samples.length / width));
  const grad = ctx.createLinearGradient(0, 0, width, 0);
  grad.addColorStop(0, "#8b5cf6");
  grad.addColorStop(0.5, "#ec4899");
  grad.addColorStop(1, "#22d3ee");
  ctx.fillStyle = grad;

  for (let x = 0; x < width; x++) {
    let min = 1, max = -1;
    const base = x * step;
    for (let j = 0; j < step && base + j < samples.length; j++) {
      const v = samples[base + j];
      if (v < min) min = v;
      if (v > max) max = v;
    }
    const yTop = mid + min * mid * 0.9;
    const h = Math.max(2, (max - min) * mid * 0.9);
    ctx.fillRect(x, yTop, 1, h);
  }
  return c;
}

export function autoCorrelatePitchHz(buf: Float32Array, sampleRate: number): number {
  let rms = 0;
  for (let i = 0; i < buf.length; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / buf.length);
  if (rms < 0.015) return -1;

  const size = buf.length;
  let bestOffset = -1;
  let bestCorr = 0;
  const minOff = Math.floor(sampleRate / 1000);
  const maxOff = Math.floor(sampleRate / 60);

  for (let off = minOff; off <= maxOff && off < size / 2; off++) {
    let corr = 0;
    for (let i = 0; i < size / 2; i++) corr += Math.abs(buf[i] - buf[i + off]);
    corr = 1 - corr / (size / 2);
    if (corr > 0.9 && corr > bestCorr) {
      bestCorr = corr;
      bestOffset = off;
    }
  }
  return bestOffset > 0 ? sampleRate / bestOffset : -1;
}

export function hzToMusicalNote(hz: number): { note: string; cents: number } {
  const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const midi = 12 * (Math.log(hz / 440) / Math.log(2)) + 69;
  const rounded = Math.round(midi);
  const cents = Math.round((midi - rounded) * 100);
  const octave = Math.floor(rounded / 12) - 1;
  return { note: `${NOTE_NAMES[((rounded % 12) + 12) % 12]}${octave}`, cents };
}

export { zipSync, strToU8 };
