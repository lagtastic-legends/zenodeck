"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import {
  Subtitles,
  Music2,
  Activity,
  AudioLines,
  Film,
  Volume2,
  Play,
  Square,
  Copy,
  Mic,
} from "lucide-react";
import { StudioFrame } from "@/components/tools/studio-frame";
import type { StudioModeOption } from "@/components/tools/studio-mode-bar";
import { DropZone } from "@/components/media/drop-zone";
import { OutputCard } from "@/components/media/output-card";
import { ParamPanel, ParamSelect, ParamSlider } from "@/components/audio/param-controls";
import { useStudioMode, makeJobOutput, reportStudioTelemetry } from "@/hooks/useStudioMode";
import type { JobOutput } from "@/hooks/use-media-job";
import { setClipboardText } from "@/lib/clipboard";
import {
  autoCorrelatePitchHz,
  convertAndShiftSubtitles,
  encodeWavPcm16,
  hzToMusicalNote,
  prependId3v2Tags,
  processPcmChannels,
  renderWaveformPngCanvas,
  strToU8,
  zipSync,
} from "@/lib/media/media-utilities-engine";

type MediaUtilMode = "subtitles" | "synth" | "analyze" | "audio-join" | "video-frames";

const VALID_MODES: readonly MediaUtilMode[] = [
  "subtitles",
  "synth",
  "analyze",
  "audio-join",
  "video-frames",
];

const MODE_OPTIONS: StudioModeOption<MediaUtilMode>[] = [
  { id: "subtitles", label: "Subtitle Converter & Sync", icon: Subtitles, description: "Convert .SRT <-> .VTT <-> .ASS <-> Plain Text and shift cue timestamps cleanly." },
  { id: "synth", label: "Synth, Metronome & TTS", icon: Music2, description: "WebAudio Tone, DTMF, Binaural Beats, Noise Generator, Piano, Metronome & Text-to-Speech." },
  { id: "analyze", label: "BPM, Tuner & Waveform PNG", icon: Activity, description: "Tap Tempo, Chromatic Mic Tuner, RMS Loudness & crisp Waveform PNG exporter." },
  { id: "audio-join", label: "Audio Join, Normalize & ID3", icon: AudioLines, description: "Zero-WASM WAV normalize, fade, silence trim, mono/stereo fold, joiner & MP3 ID3v2 tagger." },
  { id: "video-frames", label: "Video Frames & Grid PNG", icon: Film, description: "Extract video frames, generate thumbnail contact grids, and audit metadata instantaneously." },
];

const DTMF_FREQS: Record<string, [number, number]> = {
  "1": [697, 1209], "2": [697, 1336], "3": [697, 1477],
  "4": [770, 1209], "5": [770, 1336], "6": [770, 1477],
  "7": [852, 1209], "8": [852, 1336], "9": [852, 1477],
  "*": [941, 1209], "0": [941, 1336], "#": [941, 1477],
};

export function MediaUtilitySuite() {
  const [mode, setMode] = useStudioMode<MediaUtilMode>(VALID_MODES, "subtitles");
  const [file, setFile] = useState<File | null>(null);
  const [secondFile, setSecondFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<JobOutput | null>(null);

  // Subtitles state
  const [subInput, setSubInput] = useState("1\n00:00:01,000 --> 00:00:04,200\nWelcome to ZenoDeck Studio.\n\n2\n00:00:05,000 --> 00:00:08,500\nOffline subtitle conversion works cleanly.");
  const [subFormat, setSubFormat] = useState<"srt" | "vtt" | "ass" | "txt">("vtt");
  const [shiftMs, setShiftMs] = useState(0);
  const [subResult, setSubResult] = useState("");

  // Synth / TTS / Metronome state
  const ctxRef = useRef<AudioContext | null>(null);
  const oscStopRef = useRef<(() => void) | null>(null);
  const [playingAudio, setPlayingAudio] = useState(false);
  const [freqHz, setFreqHz] = useState(440);
  const [binauralBeatHz, setBinauralBeatHz] = useState(10);
  const [synthKind, setSynthKind] = useState<"sine" | "binaural" | "noise" | "sweep">("sine");
  const [ttsText, setTtsText] = useState("ZenoDeck on-device audio synthesizer online.");

  // BPM / Tuner state
  const [taps, setTaps] = useState<number[]>([]);
  const [detectedBpm, setDetectedBpm] = useState<number | null>(null);
  const [metronomeBpm, setMetronomeBpm] = useState(120);
  const [metronomeActive, setMetronomeActive] = useState(false);
  const [tunerNote, setTunerNote] = useState<{ note: string; cents: number; hz: number } | null>(null);
  const [tunerActive, setTunerActive] = useState(false);

  // Audio ops / ID3 state
  const [audioOp, setAudioOp] = useState<"normalize" | "fade" | "trim-silence" | "mono" | "stereo" | "id3">("normalize");
  const [id3Title, setId3Title] = useState("");
  const [id3Artist, setId3Artist] = useState("");
  const [analysisText, setAnalysisText] = useState("");

  const clearOutput = useCallback(() => {
    setOutput((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
    setAnalysisText("");
  }, []);

  const stopSynth = useCallback(() => {
    oscStopRef.current?.();
    oscStopRef.current = null;
    setPlayingAudio(false);
  }, []);

  useEffect(() => {
    return () => {
      stopSynth();
      if (output?.url) URL.revokeObjectURL(output.url);
      if (ctxRef.current) {
        void ctxRef.current.close().catch(() => {});
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [output, stopSynth]);

  useEffect(() => {
    if (!metronomeActive) return;
    const intervalMs = Math.max(150, Math.round(60_000 / metronomeBpm));
    const timer = window.setInterval(() => {
      const ac = ctxRef.current ?? new AudioContext();
      ctxRef.current = ac;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.frequency.value = 980;
      gain.gain.setValueAtTime(0.25, ac.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.045);
      osc.connect(gain).connect(ac.destination);
      osc.start();
      osc.stop(ac.currentTime + 0.05);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [metronomeActive, metronomeBpm]);

  useEffect(() => {
    if (!tunerActive) return;
    let raf = 0;
    let stream: MediaStream | null = null;
    let cancelled = false;
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        const ac = ctxRef.current ?? new AudioContext();
        ctxRef.current = ac;
        const src = ac.createMediaStreamSource(s);
        const analyser = ac.createAnalyser();
        analyser.fftSize = 2048;
        src.connect(analyser);
        const buf = new Float32Array(analyser.fftSize);
        const loop = () => {
          if (cancelled) return;
          analyser.getFloatTimeDomainData(buf);
          const hz = autoCorrelatePitchHz(buf, ac.sampleRate);
          if (hz > 40) {
            const noteInfo = hzToMusicalNote(hz);
            setTunerNote({ ...noteInfo, hz: Math.round(hz * 10) / 10 });
          }
          raf = requestAnimationFrame(loop);
        };
        loop();
      })
      .catch(() => {
        setError("Microphone access required for Chromatic Tuner.");
        setTunerActive(false);
      });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [tunerActive]);

  const startSynthTone = () => {
    stopSynth();
    const ac = ctxRef.current ?? new AudioContext();
    ctxRef.current = ac;
    if (synthKind === "noise") {
      const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const src = ac.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = ac.createGain();
      gain.gain.value = 0.14;
      src.connect(gain).connect(ac.destination);
      src.start();
      oscStopRef.current = () => {
        src.stop();
        src.disconnect();
      };
    } else if (synthKind === "binaural") {
      const merger = ac.createChannelMerger(2);
      const oL = ac.createOscillator();
      const oR = ac.createOscillator();
      const g = ac.createGain();
      g.gain.value = 0.18;
      oL.frequency.value = freqHz;
      oR.frequency.value = freqHz + binauralBeatHz;
      oL.connect(merger, 0, 0);
      oR.connect(merger, 0, 1);
      merger.connect(g).connect(ac.destination);
      oL.start();
      oR.start();
      oscStopRef.current = () => {
        oL.stop();
        oR.stop();
      };
    } else {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      g.gain.value = 0.2;
      osc.frequency.setValueAtTime(synthKind === "sweep" ? 80 : freqHz, ac.currentTime);
      if (synthKind === "sweep") {
        osc.frequency.exponentialRampToValueAtTime(12000, ac.currentTime + 6);
      }
      osc.connect(g).connect(ac.destination);
      osc.start();
      oscStopRef.current = () => {
        osc.stop();
      };
    }
    setPlayingAudio(true);
  };

  const playDtmf = (key: string) => {
    const [f1, f2] = DTMF_FREQS[key] ?? [697, 1209];
    const ac = ctxRef.current ?? new AudioContext();
    ctxRef.current = ac;
    const o1 = ac.createOscillator();
    const o2 = ac.createOscillator();
    const g = ac.createGain();
    g.gain.value = 0.15;
    o1.frequency.value = f1;
    o2.frequency.value = f2;
    o1.connect(g);
    o2.connect(g);
    g.connect(ac.destination);
    o1.start();
    o2.start();
    o1.stop(ac.currentTime + 0.18);
    o2.stop(ac.currentTime + 0.18);
  };

  const handleRun = async () => {
    setBusy(true);
    setError(null);
    clearOutput();
    const t0 = performance.now();
    reportStudioTelemetry({ toolId: "media-utility-suite", mode, status: "running" });

    try {
      if (mode === "subtitles") {
        const text = file ? await file.text() : subInput;
        const converted = convertAndShiftSubtitles(text, subFormat, shiftMs);
        setSubResult(converted);
        setOutput(makeJobOutput(`subtitles.${subFormat}`, strToU8(converted), "text/plain"));
      } else if (mode === "analyze") {
        if (!file) throw new Error("Upload an audio file to inspect waveform & RMS levels.");
        const ac = ctxRef.current ?? new AudioContext();
        ctxRef.current = ac;
        const decoded = await ac.decodeAudioData(await file.arrayBuffer());
        const ch = decoded.getChannelData(0);
        let peak = 0;
        let sq = 0;
        for (let i = 0; i < ch.length; i++) {
          const v = Math.abs(ch[i]);
          if (v > peak) peak = v;
          sq += ch[i] * ch[i];
        }
        const rmsDb = 20 * Math.log10(Math.max(1e-6, Math.sqrt(sq / ch.length)));
        const peakDb = 20 * Math.log10(Math.max(1e-6, peak));
        setAnalysisText(
          `Duration: ${decoded.duration.toFixed(2)}s\nSample Rate: ${decoded.sampleRate} Hz\nChannels: ${decoded.numberOfChannels}\nRMS Loudness: ${rmsDb.toFixed(1)} dBFS\nTrue Peak: ${peakDb.toFixed(1)} dBFS`,
        );
        const waveCanvas = renderWaveformPngCanvas(ch, 1280, 320);
        const blob = await new Promise<Blob>((res, rej) =>
          waveCanvas.toBlob((b) => (b ? res(b) : rej(new Error("Canvas failed"))), "image/png"),
        );
        setOutput(makeJobOutput(`${file.name.replace(/\.[^.]+$/, "")}-waveform.png`, blob, "image/png"));
      } else if (mode === "audio-join") {
        if (!file) throw new Error("Upload an audio file first.");
        if (audioOp === "id3") {
          const raw = new Uint8Array(await file.arrayBuffer());
          const tagged = prependId3v2Tags(raw, { title: id3Title, artist: id3Artist });
          setOutput(makeJobOutput(`${file.name.replace(/\.[^.]+$/, "")}-tagged.mp3`, tagged, "audio/mpeg"));
        } else {
          const ac = ctxRef.current ?? new AudioContext();
          ctxRef.current = ac;
          const d1 = await ac.decodeAudioData(await file.arrayBuffer());
          const ch1 = Array.from({ length: d1.numberOfChannels }, (_, i) => d1.getChannelData(i));
          let finalCh = processPcmChannels(ch1, d1.sampleRate, audioOp);
          if (secondFile) {
            const d2 = await ac.decodeAudioData(await secondFile.arrayBuffer());
            finalCh = finalCh.map((arr, ci) => {
              const b = d2.getChannelData(Math.min(ci, d2.numberOfChannels - 1));
              const merged = new Float32Array(arr.length + b.length);
              merged.set(arr, 0);
              merged.set(b, arr.length);
              return merged;
            });
          }
          const wav = encodeWavPcm16(finalCh, d1.sampleRate);
          setOutput(makeJobOutput(`${file.name.replace(/\.[^.]+$/, "")}-${audioOp}.wav`, wav, "audio/wav"));
        }
      } else if (mode === "video-frames") {
        if (!file) throw new Error("Upload a video file first.");
        const url = URL.createObjectURL(file);
        try {
          const video = document.createElement("video");
          video.muted = true;
          video.playsInline = true;
          video.src = url;
          await new Promise<void>((res, rej) => {
            video.onloadedmetadata = () => res();
            video.onerror = () => rej(new Error("Could not decode video container in browser."));
          });
          const count = 6;
          const cols = 3, rows = 2;
          const thumbW = Math.min(480, Math.max(160, video.videoWidth || 320));
          const thumbH = Math.round(thumbW * ((video.videoHeight || 180) / Math.max(1, video.videoWidth || 320)));
          const grid = document.createElement("canvas");
          grid.width = cols * thumbW;
          grid.height = rows * thumbH;
          const gCtx = grid.getContext("2d");
          const framesZip: Record<string, Uint8Array> = {};

          for (let i = 0; i < count; i++) {
            video.currentTime = Math.min(Math.max(0.1, (video.duration || 2) * ((i + 0.5) / count)), Math.max(0.1, (video.duration || 2) - 0.1));
            await new Promise<void>((res) => {
              video.onseeked = () => res();
            });
            const frameCanvas = document.createElement("canvas");
            frameCanvas.width = thumbW;
            frameCanvas.height = thumbH;
            frameCanvas.getContext("2d")?.drawImage(video, 0, 0, thumbW, thumbH);
            gCtx?.drawImage(frameCanvas, (i % cols) * thumbW, Math.floor(i / cols) * thumbH);
            const fBlob = await new Promise<Blob>((res) => frameCanvas.toBlob((b) => res(b!), "image/png"));
            framesZip[`frame-${i + 1}.png`] = new Uint8Array(await fBlob.arrayBuffer());
          }
          const gridBlob = await new Promise<Blob>((res) => grid.toBlob((b) => res(b!), "image/png"));
          framesZip["thumbnail-grid.png"] = new Uint8Array(await gridBlob.arrayBuffer());
          setAnalysisText(`Resolution: ${video.videoWidth}×${video.videoHeight}\nDuration: ${video.duration.toFixed(2)}s\nExtracted: 6 Keyframes + 3×2 Thumbnail Grid`);
          setOutput(makeJobOutput(`${file.name.replace(/\.[^.]+$/, "")}-frames-and-grid.zip`, zipSync(framesZip), "application/zip"));
        } finally {
          URL.revokeObjectURL(url);
        }
      }

      reportStudioTelemetry({ toolId: "media-utility-suite", mode, status: "done", durationMs: Math.round(performance.now() - t0) });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Media utility failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <StudioFrame
      archetype="compact-deck"
      modes={MODE_OPTIONS}
      activeMode={mode}
      onChangeMode={(m) => {
        setMode(m);
        clearOutput();
        setError(null);
      }}
      engineLabel="Zero-Wait WebAudio, Subtitle & Canvas Media Engine"
      error={error}
      onDismissError={() => setError(null)}
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-4">
          {mode === "subtitles" && (
            <div className="space-y-3">
              <DropZone
                accept=".srt,.vtt,.ass,.txt"
                file={file}
                onFile={setFile}
                onClear={() => setFile(null)}
                label="Optional: Upload .SRT / .VTT / .ASS Subtitle File"
              />
              <textarea
                value={subInput}
                onChange={(e) => setSubInput(e.target.value)}
                rows={7}
                className="w-full rounded-tactile border border-border/70 bg-background/70 p-3 font-mono text-base sm:text-xs"
              />
              {subResult && (
                <pre className="max-h-56 overflow-auto rounded-tactile border border-border/60 bg-card/50 p-3 font-mono text-[11px] whitespace-pre-wrap">
                  {subResult}
                </pre>
              )}
            </div>
          )}

          {mode === "synth" && (
            <div className="space-y-4">
              <div className="panel-hud rounded-tactile border border-border/70 bg-card/50 p-4 space-y-3">
                <p className="font-mono text-xs font-bold uppercase text-neon">DTMF Keypad & Metronome</p>
                <div className="grid grid-cols-3 gap-2 max-w-xs">
                  {Object.keys(DTMF_FREQS).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => playDtmf(k)}
                      className="min-h-[44px] rounded-xl border border-border/70 bg-background/60 font-mono text-sm font-bold hover:border-primary hover:bg-primary/15 cursor-pointer"
                    >
                      {k}
                    </button>
                  ))}
                </div>
              </div>

              <div className="panel-hud rounded-tactile border border-border/70 bg-card/50 p-4 space-y-2.5">
                <p className="font-mono text-xs font-bold uppercase text-primary">On-Device Text-to-Speech</p>
                <textarea
                  value={ttsText}
                  onChange={(e) => setTtsText(e.target.value)}
                  rows={3}
                  className="w-full rounded-xl border border-border/70 bg-background/70 p-2.5 font-mono text-base sm:text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (typeof window !== "undefined" && "speechSynthesis" in window) {
                      window.speechSynthesis.cancel();
                      window.speechSynthesis.speak(new SpeechSynthesisUtterance(ttsText));
                    }
                  }}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-primary/40 bg-primary/15 px-4 font-mono text-xs font-bold text-primary"
                >
                  <Volume2 className="size-4" /> Speak Aloud
                </button>
              </div>
            </div>
          )}

          {(mode === "analyze" || mode === "audio-join" || mode === "video-frames") && (
            <div className="space-y-4">
              <DropZone
                accept={mode === "video-frames" ? "video/*" : "audio/*,video/*"}
                file={file}
                onFile={(f) => {
                  setFile(f);
                  clearOutput();
                }}
                onClear={() => {
                  setFile(null);
                  clearOutput();
                }}
                label={mode === "video-frames" ? "Drop Video for Frame Extraction & Grid" : "Drop Audio File"}
              />

              {mode === "audio-join" && audioOp !== "id3" && (
                <DropZone
                  accept="audio/*"
                  file={secondFile}
                  onFile={setSecondFile}
                  onClear={() => setSecondFile(null)}
                  label="Optional: Second Audio Clip to Join / Concatenate"
                />
              )}

              {analysisText && (
                <div className="panel-hud rounded-tactile border border-border/70 bg-card/50 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold uppercase text-neon">Media Telemetry</span>
                    <button
                      type="button"
                      onClick={() => void setClipboardText(analysisText)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-border/70 px-2.5 font-mono text-[10px]"
                    >
                      <Copy className="size-3" /> Copy
                    </button>
                  </div>
                  <pre className="font-mono text-xs text-foreground whitespace-pre-wrap">{analysisText}</pre>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-4">
          <ParamPanel title="Controls & Generators">
            {mode === "subtitles" && (
              <>
                <ParamSelect
                  label="Target Subtitle Format"
                  value={subFormat}
                  onChange={(v) => setSubFormat(v as typeof subFormat)}
                  options={[
                    { value: "vtt", label: "WebVTT (.vtt)" },
                    { value: "srt", label: "SubRip (.srt)" },
                    { value: "ass", label: "SubStation Alpha (.ass)" },
                    { value: "txt", label: "Plain Transcript (.txt)" },
                  ]}
                />
                <ParamSlider
                  label="Timeline Sync Shift"
                  value={shiftMs}
                  min={-15000}
                  max={15000}
                  step={100}
                  display={(v) => `${v >= 0 ? "+" : ""}${(v / 1000).toFixed(1)}s`}
                  onChange={setShiftMs}
                />
              </>
            )}

            {mode === "synth" && (
              <>
                <ParamSelect
                  label="Generator Type"
                  value={synthKind}
                  onChange={(v) => setSynthKind(v as typeof synthKind)}
                  options={[
                    { value: "sine", label: "Pure Reference Tone (Hz)" },
                    { value: "binaural", label: "Binaural Beats (Stereo Beat)" },
                    { value: "noise", label: "White Noise Generator" },
                    { value: "sweep", label: "20Hz–12kHz Speaker Sweep" },
                  ]}
                />
                <ParamSlider label="Base Frequency" value={freqHz} min={60} max={2000} display={(v) => `${v} Hz`} onChange={setFreqHz} />
                {synthKind === "binaural" && (
                  <ParamSlider label="Binaural Beat Offset" value={binauralBeatHz} min={1} max={40} display={(v) => `${v} Hz`} onChange={setBinauralBeatHz} />
                )}
                <button
                  type="button"
                  onClick={playingAudio ? stopSynth : startSynthTone}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-tactile bg-gradient-to-r from-primary to-plasma px-5 font-display text-xs font-bold uppercase text-white cursor-pointer"
                >
                  {playingAudio ? <Square className="size-4" /> : <Play className="size-4" />}
                  {playingAudio ? "Stop Tone Generator" : "Play Generator"}
                </button>

                <ParamSlider label="Metronome Tempo" value={metronomeBpm} min={40} max={220} display={(v) => `${v} BPM`} onChange={setMetronomeBpm} />
                <button
                  type="button"
                  onClick={() => setMetronomeActive((v) => !v)}
                  className="min-h-[44px] w-full rounded-xl border border-primary/40 bg-primary/15 font-mono text-xs font-bold uppercase text-primary cursor-pointer"
                >
                  {metronomeActive ? "Stop Metronome" : "Start Metronome Click"}
                </button>
              </>
            )}

            {mode === "analyze" && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const now = performance.now();
                    const next = [...taps.filter((t) => now - t < 4000), now].slice(-8);
                    setTaps(next);
                    if (next.length >= 2) {
                      const diffs = next.slice(1).map((t, i) => t - next[i]);
                      const avg = diffs.reduce((a, b) => a + b, 0) / diffs.length;
                      setDetectedBpm(Math.round(60_000 / avg));
                    }
                  }}
                  className="min-h-[44px] w-full rounded-xl border border-primary/40 bg-primary/15 font-display text-xs font-bold uppercase text-primary cursor-pointer"
                >
                  Tap Tempo {detectedBpm ? `(${detectedBpm} BPM)` : "(Tap rhythm)"}
                </button>
                <button
                  type="button"
                  onClick={() => setTunerActive((v) => !v)}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-500/10 font-mono text-xs font-bold uppercase text-cyan-200 cursor-pointer"
                >
                  <Mic className="size-4" />
                  {tunerActive ? "Stop Guitar Tuner" : "Start Live Mic Tuner"}
                </button>
                {tunerNote && (
                  <div className="rounded-xl bg-background/70 p-3 text-center font-mono text-sm font-bold text-neon">
                    {tunerNote.note} · {tunerNote.hz} Hz ({tunerNote.cents >= 0 ? "+" : ""}{tunerNote.cents} cents)
                  </div>
                )}
              </>
            )}

            {mode === "audio-join" && (
              <>
                <ParamSelect
                  label="DSP / Container Operation"
                  value={audioOp}
                  onChange={(v) => setAudioOp(v as typeof audioOp)}
                  options={[
                    { value: "normalize", label: "Peak Normalize + Join -> WAV" },
                    { value: "fade", label: "Fade In/Out (1.5s) -> WAV" },
                    { value: "trim-silence", label: "Trim Leading/Trailing Silence -> WAV" },
                    { value: "mono", label: "Stereo -> Mono Fold -> WAV" },
                    { value: "stereo", label: "Mono -> Dual Stereo -> WAV" },
                    { value: "id3", label: "Write MP3 ID3v2 Title & Artist" },
                  ]}
                />
                {audioOp === "id3" && (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={id3Title}
                      onChange={(e) => setId3Title(e.target.value)}
                      placeholder="Track Title"
                      className="min-h-[44px] w-full rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs"
                    />
                    <input
                      type="text"
                      value={id3Artist}
                      onChange={(e) => setId3Artist(e.target.value)}
                      placeholder="Artist Name"
                      className="min-h-[44px] w-full rounded-xl border border-border/70 bg-background/70 px-3 font-mono text-base sm:text-xs"
                    />
                  </div>
                )}
              </>
            )}

            {mode !== "synth" && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRun()}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-tactile bg-gradient-to-r from-primary to-plasma px-5 font-display text-xs font-bold uppercase tracking-[0.18em] text-white shadow-tactile disabled:opacity-45 cursor-pointer"
              >
                {busy ? "Processing..." : `Run ${MODE_OPTIONS.find((m) => m.id === mode)?.label}`}
              </button>
            )}
          </ParamPanel>

          {output && <OutputCard output={output} badge="EXPORTED" onClear={clearOutput} />}
        </div>
      </div>
    </StudioFrame>
  );
}
