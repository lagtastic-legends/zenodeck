"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import {
  Apple,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { TOOL_REGISTRY } from "@/lib/tools/registry";
import { useHaptics } from "@/hooks/use-haptics";
import {
  buildIosProfileApiPath,
  DEFAULT_IOS_ORIGIN,
  type IosEnvironmentInfo,
  MAX_WEBCLIP_LABEL_LENGTH,
} from "@/lib/ios/mobileconfig";

interface IosProfileCardProps {
  iosEnv: IosEnvironmentInfo;
}

export function IosProfileCard({ iosEnv }: IosProfileCardProps) {
  const haptics = useHaptics();
  const [label, setLabel] = useState("ZenoDeck");
  const [selectedTool, setSelectedTool] = useState<string>("");
  const [fullscreen, setFullscreen] = useState(true);
  const [ignoreScope, setIgnoreScope] = useState(true);
  const [removable, setRemovable] = useState(true);
  const [showCustomizer, setShowCustomizer] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const onlineTools = useMemo(
    () => TOOL_REGISTRY.filter((tool) => tool.status === "online"),
    [],
  );

  const isCapacitorNative =
    typeof window !== "undefined" && Capacitor.isNativePlatform();

  const profileHref = useMemo(
    () =>
      buildIosProfileApiPath({
        label,
        tool: selectedTool || null,
        fullscreen,
        ignoreScope,
        removable,
        baseOrigin: isCapacitorNative ? DEFAULT_IOS_ORIGIN : undefined,
      }),
    [label, selectedTool, fullscreen, ignoreScope, removable, isCapacitorNative],
  );

  const absoluteShareUrl = useMemo(() => {
    if (isCapacitorNative || typeof window === "undefined") {
      return buildIosProfileApiPath({
        label,
        tool: selectedTool || null,
        fullscreen,
        ignoreScope,
        removable,
        baseOrigin: DEFAULT_IOS_ORIGIN,
      });
    }
    return new URL(profileHref, window.location.origin).toString();
  }, [isCapacitorNative, label, selectedTool, fullscreen, ignoreScope, removable, profileHref]);

  const handleCopyUrl = async () => {
    void haptics.light();
    try {
      await navigator.clipboard.writeText(absoluteShareUrl);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard write unavailable in restricted context
    }
  };

  return (
    <div
      data-testid="ios-profile-card"
      className={`rounded-2xl border border-sky-500/40 bg-background/60 p-4 transition-all hover:border-sky-400/70 ${
        iosEnv.isIos ? "order-first ring-1 ring-sky-500/25" : "order-2"
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Apple className="size-4 text-sky-400 shrink-0" />
            <span className="font-display text-xs sm:text-sm font-bold uppercase tracking-wide text-foreground">
              iPhone &amp; iPad Configuration Profile
            </span>
            <span className="rounded-full border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 font-mono text-[9px] font-bold text-sky-300">
              .mobileconfig
            </span>
            {iosEnv.isIos && (
              <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[9px] font-bold text-emerald-300">
                Recommended for This Device
              </span>
            )}
          </div>
          <p className="font-mono text-xs text-muted-foreground leading-relaxed">
            Installs ZenoDeck directly onto your iOS Home Screen via Apple&apos;s native Web Clip profile — launches full-screen without Safari address bars and can target a specific tool.
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
          {/* CRITICAL iOS Safari requirement: do NOT add HTML `download` attr so iOS triggers Profile Installer instead of saving XML to Files */}
          <a
            href={profileHref}
            onClick={() => void haptics.medium()}
            data-testid="ios-install-profile-link"
            className="flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-500 px-3.5 py-2 font-display text-xs font-bold uppercase tracking-wider text-white shadow-glow hover:opacity-95 active:scale-95 transition-all cursor-pointer"
          >
            <ExternalLink className="size-3.5" />
            <span>Install Profile</span>
          </a>

          <button
            type="button"
            onClick={() => void handleCopyUrl()}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-border/80 bg-card/70 px-3 py-2 font-mono text-xs font-semibold text-foreground hover:bg-secondary active:scale-95 transition-all cursor-pointer"
            title="Copy Safari installation link"
          >
            {copied ? (
              <>
                <Check className="size-3.5 text-emerald-400" />
                <span className="text-emerald-300">Copied</span>
              </>
            ) : (
              <>
                <Copy className="size-3.5 text-sky-400" />
                <span>Copy Link</span>
              </>
            )}
          </button>
        </div>
      </div>

      {iosEnv.isIos && !iosEnv.isSafari && !iosEnv.isStandalone && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/45 bg-amber-500/10 px-3 py-2 font-mono text-[11px] text-amber-200"
        >
          <AlertTriangle className="size-4 shrink-0 text-amber-400 mt-0.5" />
          <span>
            Apple only allows installing <code>.mobileconfig</code> profiles from{" "}
            <strong className="text-amber-100">Safari</strong>. Copy the link above and open it in Safari to install on your iPhone.
          </span>
        </div>
      )}

      {/* iOS Installation Steps */}
      <div className="mt-3 rounded-xl border border-border/70 bg-card/40 px-3 py-2.5 space-y-1.5 font-mono text-[11px] text-muted-foreground">
        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-sky-300">
          <ShieldCheck className="size-3.5 text-sky-400" />
          <span>iPhone / iPad Installation Steps</span>
        </div>
        <ol className="list-decimal list-inside space-y-1 text-[11px] leading-relaxed">
          <li>
            Tap <strong className="text-foreground">Install Profile</strong> in{" "}
            <strong className="text-foreground">Safari</strong>, then choose{" "}
            <strong className="text-foreground">Allow</strong>.
          </li>
          <li>
            Open iPhone <strong className="text-foreground">Settings → General → VPN &amp; Device Management</strong>.
          </li>
          <li>
            Tap <strong className="text-foreground">ZenoDeck for iOS</strong> under Downloaded Profile and confirm{" "}
            <strong className="text-foreground">Install</strong>.
          </li>
        </ol>
      </div>

      {/* Expandable Custom Profile Builder */}
      <div className="mt-3 pt-2.5 border-t border-border/60">
        <button
          type="button"
          onClick={() => {
            void haptics.light();
            setShowCustomizer((prev) => !prev);
          }}
          className="flex items-center justify-between w-full font-mono text-[11px] font-bold text-sky-400 hover:text-sky-300 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            <SlidersHorizontal className="size-3.5" />
            <span>Customize iPhone Home Screen Label &amp; Quick-Launch Tool</span>
          </span>
          {showCustomizer ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
        </button>

        {showCustomizer && (
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-border/70 bg-card/50 p-3">
            <label className="space-y-1 block">
              <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Home Screen Name
              </span>
              <input
                type="text"
                maxLength={MAX_WEBCLIP_LABEL_LENGTH}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="ZenoDeck"
                className="w-full rounded-lg border border-border/80 bg-background/80 px-2.5 py-1.5 font-mono text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-sky-400"
              />
            </label>

            <label className="space-y-1 block">
              <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Quick-Launch Destination
              </span>
              <select
                value={selectedTool}
                onChange={(e) => setSelectedTool(e.target.value)}
                className="w-full rounded-lg border border-border/80 bg-background/80 px-2.5 py-1.5 font-mono text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-sky-400"
              >
                <option value="">All Tools Dashboard (Default)</option>
                {onlineTools.map((tool) => (
                  <option key={tool.id} value={tool.id}>
                    {tool.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="sm:col-span-2 flex flex-wrap gap-3 pt-1 font-mono text-[11px] text-foreground">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fullscreen}
                  onChange={(e) => setFullscreen(e.target.checked)}
                  className="accent-sky-500 rounded"
                />
                <span>Full-screen standalone mode</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ignoreScope}
                  onChange={(e) => setIgnoreScope(e.target.checked)}
                  className="accent-sky-500 rounded"
                />
                <span>Keep links inside ZenoDeck scope</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={removable}
                  onChange={(e) => setRemovable(e.target.checked)}
                  className="accent-sky-500 rounded"
                />
                <span>Removable from Home Screen</span>
              </label>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
