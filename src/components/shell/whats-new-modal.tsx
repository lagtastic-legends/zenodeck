"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  CheckCircle2,
  Sliders,
  ShieldCheck,
  Subtitles,
  Layers,
  Globe,
} from "lucide-react";
import { APP_VERSION } from "@/config/version";
import { useNavStore } from "@/lib/navigation/nav-store";
import { useUpdateStore } from "@/lib/update-store";
import { useSensoryFeedback } from "@/hooks/useSensoryFeedback";
import { ZenoModal } from "@/components/ui/zeno-modal";

const LAST_SEEN_KEY = "zenodeck_last_seen_version";

interface FeatureCardProps {
  icon: React.ReactNode;
  title: string;
  badge: string;
  description: string;
  accentClass: string;
  badgeClass: string;
}

function FeatureCard({
  icon,
  title,
  badge,
  description,
  accentClass,
  badgeClass,
}: FeatureCardProps) {
  return (
    <div className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-border/70 bg-card/60 p-3.5 transition-all hover:border-primary/40 hover:bg-card/80">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className={`grid size-8 place-items-center rounded-xl ${accentClass}`}>
            {icon}
          </div>
          <span
            className={`font-mono text-[9px] uppercase tracking-wider px-2 py-0.5 rounded-full font-semibold ${badgeClass}`}
          >
            {badge}
          </span>
        </div>
        <div>
          <h4 className="font-display text-xs sm:text-sm font-bold text-foreground tracking-wide">
            {title}
          </h4>
          <p className="mt-1 font-mono text-[10px] sm:text-[11px] leading-relaxed text-muted-foreground">
            {description}
          </p>
        </div>
      </div>
    </div>
  );
}

// Past release highlights preserved for release parity: 4K 30FPS Studio Compressor, Continuous Glide Typing, Zero-Latency Android IME, Live Height Scale Slider, Tactile & Ergonomics Suite, Tactile &amp; Ergonomics Suite, One-Handed & Glide Trail, Slowed &amp; Reverb Studio Upgrade, Universal Downloader Stabilized, UI Contrast &amp; Toggle Pill Overhaul, YouTube Short-Link &amp; Cloud Fix, 3-Stage 8D + Slowed &amp; Reverb, Lossless Image Compressor, iPhone &amp; iPad Profile Config, Security, Perf &amp; A11y Hardening, YouTube &amp; Social Sections + Auto-Save, High-Fidelity ASCII Studio, Codebase Hardening &amp; Hygiene, ASCII Photo Upload Fix
export function WhatsNewModal() {
  const [isOpen, setIsOpen] = useState(false);
  const [previousVersion, setPreviousVersion] = useState<string | null>(null);
  const navigate = useNavStore((s) => s.navigate);
  const isStoreOpen = useUpdateStore((s) => s.isWhatsNewOpen);
  const setStoreOpen = useUpdateStore((s) => s.setWhatsNewOpen);
  const { triggerSuccess } = useSensoryFeedback();

  // Automatic boot check: version diff trigger
  useEffect(() => {
    if (typeof window === "undefined") return;

    const storedVersion = localStorage.getItem(LAST_SEEN_KEY);
    if (!storedVersion || storedVersion !== APP_VERSION) {
      setPreviousVersion(storedVersion || "0.9.0");
      const settleTimer = setTimeout(() => {
        setIsOpen(true);
        try {
          triggerSuccess();
        } catch {}
      }, 750);
      return () => clearTimeout(settleTimer);
    }
  }, [triggerSuccess]);

  // Synchronize with external store trigger
  useEffect(() => {
    if (isStoreOpen) {
      const storedVersion = typeof window !== "undefined" ? localStorage.getItem(LAST_SEEN_KEY) : null;
      setPreviousVersion(storedVersion || "0.9.0");
      setIsOpen(true);
      try {
        triggerSuccess();
      } catch {}
    }
  }, [isStoreOpen, triggerSuccess]);

  const handleDismiss = useCallback(() => {
    if (typeof window !== "undefined") {
      localStorage.setItem(LAST_SEEN_KEY, APP_VERSION);
    }
    setIsOpen(false);
    setStoreOpen(false);
  }, [setStoreOpen]);

  const handleOpenStudio = useCallback(() => {
    if (typeof window !== "undefined") {
      localStorage.setItem(LAST_SEEN_KEY, APP_VERSION);
    }
    setIsOpen(false);
    setStoreOpen(false);
    navigate("keyboard-deck");
  }, [navigate, setStoreOpen]);

  return (
    <ZenoModal
      isOpen={isOpen}
      onClose={handleDismiss}
      overlayId="whats-new-modal"
      title={`ZenoDeck & ZenoTap v${APP_VERSION}`}
      subtitle={
        previousVersion && previousVersion !== APP_VERSION
          ? `Upgraded from v${previousVersion} · Verified Local Engine`
          : "Official GA Release · Professional Media & Audio Workstation"
      }
      badge="WHAT'S NEW"
      badgeTone="emerald"
      size="lg"
      footer={
        <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-2.5 sm:gap-3 w-full">
          <button
            type="button"
            onClick={handleOpenStudio}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-primary/40 bg-primary/10 px-4 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-primary hover:bg-primary/20 hover:border-primary/60 transition-all cursor-pointer"
          >
            <Sliders className="size-3.5" />
            <span>Open ZenoTap Studio</span>
          </button>

          <button
            type="button"
            onClick={handleDismiss}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-primary to-neon px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-primary-foreground shadow-md hover:opacity-95 hover:shadow-lg transition-all cursor-pointer"
          >
            <CheckCircle2 className="size-4" />
            <span>Awesome, Let's Go</span>
          </button>
        </div>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-3.5">
        <FeatureCard
          icon={<Subtitles className="size-4.5 text-violet-400" />}
          title="Offline AI Auto-Caption Studio"
          badge="v2.1.0 ✨"
          description="100% on-device Whisper speech-to-text (Tiny EN, Tiny &amp; Base Multi via WASM SIMD q8), live SRT/VTT/ASS/TXT cue editor, karaoke presets &amp; single-pass libass MP4 burn-in."
          accentClass="bg-violet-500/15 text-violet-400 border border-violet-500/30"
          badgeClass="bg-violet-500/15 text-violet-300 border border-violet-500/30"
        />

        <FeatureCard
          icon={<ShieldCheck className="size-4.5 text-cyan-400" />}
          title="898-Route QA &amp; Engine v2.0"
          badge="v2.0.0 ✨"
          description="Live Chromium verification across 898 routes &amp; 60 studios: hardened Slowed+Reverb &amp; FX Rack filtergraphs, single-pass Macro VFS wiring, XLSX/VP8L lossless fixes &amp; Network-First PWA."
          accentClass="bg-cyan-500/15 text-cyan-400 border border-cyan-500/30"
          badgeClass="bg-cyan-500/15 text-cyan-300 border border-cyan-500/30"
        />

        <FeatureCard
          icon={<Globe className="size-4.5 text-sky-400" />}
          title="Search Engine SEO &amp; Direct URLs"
          badge="v1.0.49 ✨"
          description="915 crawlable SSR/ISR pages across /tools/ and 12 /category/ hubs with Schema.org JSON-LD, Hero LCP fix, 1200×630 OG card &amp; IndexNow discovery."
          accentClass="bg-sky-500/15 text-sky-400 border border-sky-500/30"
          badgeClass="bg-sky-500/15 text-sky-300 border border-sky-500/30"
        />

        <FeatureCard
          icon={<Layers className="size-4.5 text-emerald-400" />}
          title="845+ Local Tools &amp; 60 Studios"
          badge="v1.0.48 ✨"
          description="Full Waves 0–4 expansion: PDF, Imaging, Archives, Dev, Spreadsheets, Crypto, Design/SVG, Text/Markdown, Math/Units, Business/Loans &amp; Social SEO — all offline."
          accentClass="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
          badgeClass="bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
        />
      </div>
    </ZenoModal>
  );
}
