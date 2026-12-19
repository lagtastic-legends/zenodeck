"use client";

/**
 * AppShell — top-level composition: ambient background, top bar, and the
 * animated view switcher between the Dashboard and individual tool views.
 */

import { motion } from "framer-motion";
import { Compass, Database, Layers, Loader2, Scissors, Sparkles, Video } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { AuthGateway } from "@/components/auth/auth-gateway";
import { AuthGuard } from "@/components/auth/auth-guard";
import { AuroraBackground } from "@/components/shell/aurora-background";
import { AppFooter } from "@/components/shell/footer";
import { TopBar } from "@/components/shell/top-bar";
import { StickyMobileCta } from "@/components/shell/sticky-mobile-cta";
import { FloatingToolbar } from "@/components/ui/floating-toolbar";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { ToolShell } from "@/components/tools/tool-shell";
import { resolveInitialRouteFromLocation, useNavStore } from "@/lib/navigation/nav-store";
import { useRecentToolsStore } from "@/hooks/useRecentToolsStore";
import { useAiStore } from "@/store/useAiStore";
import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { BackConfirmDialog } from "@/components/navigation/back-confirm-dialog";
import { PermissionGate } from "@/components/shell/permission-gate";
import { useAuth } from "@/lib/auth/auth-context";
import { DesktopSidebar } from "@/components/shell/desktop-sidebar";
import { DesktopInspector } from "@/components/shell/desktop-inspector";
import { WorkstationRibbon } from "@/components/shell/workstation-ribbon";
import { ToolErrorBoundary } from "@/components/shell/tool-error-boundary";
import { ToolLaunchShell } from "@/components/shell/tool-launch-shell";
import { TOOL_REGISTRY } from "@/lib/tools/registry";
import {
  HUB_PARALLAX_SPRING,
  GPU_ACCELERATED_STYLE,
} from "@/constants/motion";

const AskOmni = lazy(() => import("@/components/AskOmni"));
const SaveResultModal = lazy(() =>
  import("@/components/dialogs/save-result-modal").then((m) => ({ default: m.SaveResultModal })),
);
const WhatsNewModal = lazy(() =>
  import("@/components/shell/whats-new-modal").then((m) => ({ default: m.WhatsNewModal })),
);

/* Dynamic code-split tool modules to control memory & isolate thread workloads */
const MediaConverter = lazy(() => import("@/components/tools/media-converter").then((m) => ({ default: m.MediaConverter })));
const VideoCompressor = lazy(() => import("@/components/tools/video-compressor").then((m) => ({ default: m.VideoCompressor })));
const VideoMute = lazy(() => import("@/components/tools/video-mute").then((m) => ({ default: m.VideoMute })));
const GifMaker = lazy(() => import("@/components/tools/gif-maker").then((m) => ({ default: m.GifMaker })));
const ImageToPdf = lazy(() => import("@/components/tools/image-to-pdf").then((m) => ({ default: m.ImageToPdf })));
const TextToPdf = lazy(() => import("@/components/tools/text-to-pdf").then((m) => ({ default: m.TextToPdf })));
const LockPdf = lazy(() => import("@/components/tools/lock-pdf").then((m) => ({ default: m.LockPdf })));
const ScanToPdf = lazy(() => import("@/components/tools/scan-to-pdf").then((m) => ({ default: m.ScanToPdf })));
const PaletteExtractor = lazy(() => import("@/components/tools/palette-extractor").then((m) => ({ default: m.PaletteExtractor })));
const ImageCompressor = lazy(() => import("@/components/tools/image-compressor").then((m) => ({ default: m.ImageCompressor })));
const AsciiGenerator = lazy(() => import("@/components/tools/ascii-generator").then((m) => ({ default: m.AsciiGenerator })));
const WatermarkRemover = lazy(() => import("@/components/tools/watermark-remover").then((m) => ({ default: m.WatermarkRemover })));
const VaultView = lazy(() => import("@/components/vault/vault-view").then((m) => ({ default: m.VaultView })));
const StudioRecorder = lazy(() => import("@/components/tools/studio-recorder").then((m) => ({ default: m.StudioRecorder })));
const QrStudio = lazy(() => import("@/components/tools/qr-studio").then((m) => ({ default: m.QrStudio })));
const KeyboardDeckTool = lazy(() => import("@/components/tools/keyboard-deck-manager").then((m) => ({ default: m.KeyboardDeckManager })));
const UnifiedAudioStudio = lazy(() => import("@/components/audio/UnifiedAudioStudio").then((m) => ({ default: m.UnifiedAudioStudio })));
const MacroStudioView = lazy(() => import("@/components/macros/MacroStudioView").then((m) => ({ default: m.MacroStudioView })));
const YouTubeDownloader = lazy(() => import("@/components/tools/youtube-downloader").then((m) => ({ default: m.YouTubeDownloader })));
const PdfPageStudio = lazy(() => import("@/components/tools/pdf-page-studio").then((m) => ({ default: m.PdfPageStudio })));
const PdfStampRedact = lazy(() => import("@/components/tools/pdf-stamp-redact").then((m) => ({ default: m.PdfStampRedact })));
const PdfConvertOcr = lazy(() => import("@/components/tools/pdf-convert-ocr").then((m) => ({ default: m.PdfConvertOcr })));
const ImageConverterBatch = lazy(() => import("@/components/tools/image-converter-batch").then((m) => ({ default: m.ImageConverterBatch })));
const ImageDarkroomFx = lazy(() => import("@/components/tools/image-darkroom-fx").then((m) => ({ default: m.ImageDarkroomFx })));
const MockupFrameStudio = lazy(() => import("@/components/tools/mockup-frame-studio").then((m) => ({ default: m.MockupFrameStudio })));
const ArchiveFileInspector = lazy(() => import("@/components/tools/archive-file-inspector").then((m) => ({ default: m.ArchiveFileInspector })));
const MediaUtilitySuite = lazy(() => import("@/components/tools/media-utility-suite").then((m) => ({ default: m.MediaUtilitySuite })));
const DevFormatterWorkbench = lazy(() => import("@/components/tools/dev-formatter-workbench").then((m) => ({ default: m.DevFormatterWorkbench })));
const DevRegexNetworkLab = lazy(() => import("@/components/tools/dev-regex-network-lab").then((m) => ({ default: m.DevRegexNetworkLab })));
const DevCodecEncodingLab = lazy(() => import("@/components/tools/dev-codec-encoding-lab").then((m) => ({ default: m.DevCodecEncodingLab })));
const DataSpreadsheetStudio = lazy(() => import("@/components/tools/data-spreadsheet-studio").then((m) => ({ default: m.DataSpreadsheetStudio })));
const SecurityCryptoVault = lazy(() => import("@/components/tools/security-crypto-vault").then((m) => ({ default: m.SecurityCryptoVault })));
const DesignColorStudio = lazy(() => import("@/components/tools/design-color-studio").then((m) => ({ default: m.DesignColorStudio })));
const CssSvgWorkbench = lazy(() => import("@/components/tools/css-svg-workbench").then((m) => ({ default: m.CssSvgWorkbench })));
const TextWritingWorkbench = lazy(() => import("@/components/tools/text-writing-workbench").then((m) => ({ default: m.TextWritingWorkbench })));
const MarkdownDocsStudio = lazy(() => import("@/components/tools/markdown-docs-studio").then((m) => ({ default: m.MarkdownDocsStudio })));
const CalcMathScienceDeck = lazy(() => import("@/components/tools/calc-math-science-deck").then((m) => ({ default: m.CalcMathScienceDeck })));
const CalcUnitTimeHealth = lazy(() => import("@/components/tools/calc-unit-time-health").then((m) => ({ default: m.CalcUnitTimeHealth })));
const BusinessFinanceSuite = lazy(() => import("@/components/tools/business-finance-suite").then((m) => ({ default: m.BusinessFinanceSuite })));
const SocialSeoStudio = lazy(() => import("@/components/tools/social-seo-studio").then((m) => ({ default: m.SocialSeoStudio })));
const AutoCaptionStudio = lazy(() => import("@/components/tools/auto-caption-studio").then((m) => ({ default: m.AutoCaptionStudio })));

const AudioDspTool = () => <UnifiedAudioStudio initialToolId="spatial-8d" />;
const VocalRemoverTool = () => <UnifiedAudioStudio initialToolId="vocal-remover" />;
const ReverbTool = () => <UnifiedAudioStudio initialToolId="reverb" />;
const AutoPannerTool = () => <UnifiedAudioStudio initialToolId="auto-panner" />;
const NoiseReducerTool = () => <UnifiedAudioStudio initialToolId="noise-reducer" />;
const PitchShifterTool = () => <UnifiedAudioStudio initialToolId="pitch-shifter" />;
const TempoChangerTool = () => <UnifiedAudioStudio initialToolId="tempo-changer" />;
const Spatial8DStudioTool = () => <UnifiedAudioStudio initialToolId="spatial-8d" />;
const BassBoosterStudioTool = () => <UnifiedAudioStudio initialToolId="bass-booster" />;
const EqualizerStudioTool = () => <UnifiedAudioStudio initialToolId="equalizer" />;
const ReverseAudioStudioTool = () => <UnifiedAudioStudio initialToolId="reverse-audio" />;
const StereoPannerStudioTool = () => <UnifiedAudioStudio initialToolId="stereo-panner" />;
const VolumeChangerStudioTool = () => <UnifiedAudioStudio initialToolId="volume-changer" />;
const TrimmerStudioTool = () => <UnifiedAudioStudio initialToolId="trimmer" />;
const AudioEditorStudioTool = () => <UnifiedAudioStudio initialToolId="audio-editor" />;
const RingtoneMakerStudioTool = () => <UnifiedAudioStudio initialToolId="ringtone-maker" />;
const SlowedReverbStudioTool = () => <UnifiedAudioStudio initialToolId="slowed-reverb" />;
const AudioEffectsStudioTool = () => <UnifiedAudioStudio initialToolId="audio-effects" />;
const FXRackStudioTool = () => <UnifiedAudioStudio initialStudioMode="fx-rack" />;
const StemSeparatorStudioTool = () => <UnifiedAudioStudio initialStudioMode="stem-mixer" />;

function ToolSkeleton() {
  return (
    <div className="panel-hud relative flex min-h-[320px] flex-col items-center justify-center gap-4 rounded-2xl border border-primary/20 bg-card/40 p-8 text-center shadow-elevation2">
      <div className="relative grid size-12 place-items-center">
        <span className="absolute inset-0 animate-ping rounded-full bg-primary/20" />
        <Loader2 className="size-6 animate-spin text-primary" />
      </div>
      <div className="space-y-1">
        <p className="font-display text-xs font-bold tracking-[0.2em] text-foreground">
          MOUNTING MODULE WORKSPACE…
        </p>
        <p className="font-mono text-[11px] text-muted-foreground">
          100% On-Device · Allocating isolated sandbox memory
        </p>
      </div>
      <div className="mx-auto h-1 w-32 overflow-hidden rounded-full bg-border/60">
        <div className="h-full w-2/3 animate-[pulse_1.2s_ease-in-out_infinite] rounded-full bg-gradient-to-r from-primary via-plasma to-neon" />
      </div>
    </div>
  );
}

/** tool id → module implementation (grows every phase) */
const TOOL_COMPONENTS: Record<string, React.ComponentType> = {
  "youtube-downloader": YouTubeDownloader,
  "video-converter": MediaConverter,
  "video-compressor": VideoCompressor,
  "video-mute": VideoMute,
  "gif-maker": GifMaker,
  "auto-caption-studio": AutoCaptionStudio,
  "audio-editor": AudioEditorStudioTool,
  "slowed-reverb": SlowedReverbStudioTool,
  "bass-booster": BassBoosterStudioTool,
  "spatial-8d": Spatial8DStudioTool,
  "equalizer": EqualizerStudioTool,
  "reverse-audio": ReverseAudioStudioTool,
  "stereo-panner": StereoPannerStudioTool,
  "volume-changer": VolumeChangerStudioTool,
  "trimmer": TrimmerStudioTool,
  "ringtone-maker": RingtoneMakerStudioTool,
  "image-to-pdf": ImageToPdf,
  "text-to-pdf": TextToPdf,
  "lock-pdf": LockPdf,
  "scan-to-pdf": ScanToPdf,
  "palette-extractor": PaletteExtractor,
  "image-compressor": ImageCompressor,
  "ascii-generator": AsciiGenerator,
  "watermark-remover": WatermarkRemover,
  vault: VaultView,
  "studio-recorder": StudioRecorder,
  "qr-studio": QrStudio,
  "keyboard-deck": KeyboardDeckTool,
  "auth-gateway": AuthGateway,
  "audio-dsp": AudioDspTool,
  "vocal-remover": VocalRemoverTool,
  "reverb": ReverbTool,
  "auto-panner": AutoPannerTool,
  "noise-reducer": NoiseReducerTool,
  "pitch-shifter": PitchShifterTool,
  "tempo-changer": TempoChangerTool,
  "audio-effects": AudioEffectsStudioTool,
  "fx-rack": FXRackStudioTool,
  "stem-separator": StemSeparatorStudioTool,
  "8d-audio": Spatial8DStudioTool,
  "compressor": AudioEffectsStudioTool,
  "voice-changer": PitchShifterTool,
  "normalizer": VolumeChangerStudioTool,
  "macro-studio": MacroStudioView,
  "pdf-page-studio": PdfPageStudio,
  "pdf-stamp-redact": PdfStampRedact,
  "pdf-convert-ocr": PdfConvertOcr,
  "image-converter-batch": ImageConverterBatch,
  "image-darkroom-fx": ImageDarkroomFx,
  "mockup-frame-studio": MockupFrameStudio,
  "archive-file-inspector": ArchiveFileInspector,
  "media-utility-suite": MediaUtilitySuite,
  "dev-formatter-workbench": DevFormatterWorkbench,
  "dev-regex-network-lab": DevRegexNetworkLab,
  "dev-codec-encoding-lab": DevCodecEncodingLab,
  "data-spreadsheet-studio": DataSpreadsheetStudio,
  "security-crypto-vault": SecurityCryptoVault,
  "design-color-studio": DesignColorStudio,
  "css-svg-workbench": CssSvgWorkbench,
  "text-writing-workbench": TextWritingWorkbench,
  "markdown-docs-studio": MarkdownDocsStudio,
  "calc-math-science-deck": CalcMathScienceDeck,
  "calc-unit-time-health": CalcUnitTimeHealth,
  "business-finance-suite": BusinessFinanceSuite,
  "social-seo-studio": SocialSeoStudio,
};


function ToolView({ toolId, hideHeader = true }: { toolId: string; hideHeader?: boolean }) {
  const resetNav = useNavStore((s) => s.reset);

  const Tool = TOOL_COMPONENTS[toolId];
  if (!Tool) {
    return (
      <div className="panel-hud flex flex-col items-center gap-3 rounded-2xl p-10 text-center">
        <Compass className="size-8 text-muted-foreground" />
        <p className="font-display text-sm font-bold text-foreground">
          MODULE NOT YET DEPLOYED
        </p>
        <p className="font-mono text-[11px] text-muted-foreground">
          This module ships in a later phase of the build sequence.
        </p>
        <button
          type="button"
          onClick={resetNav}
          className="mt-2 min-h-11 rounded-xl border border-border/70 bg-card/50 px-5 font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground hover:border-primary/40 hover:text-foreground"
        >
          back
        </button>
      </div>
    );
  }
  return (
    <ToolShell toolId={toolId} hideHeader={hideHeader}>
      <Suspense fallback={<ToolSkeleton />}>
        <Tool key={toolId} />
      </Suspense>
    </ToolShell>
  );
}

export function AppShell({
  initialRoute,
  seoSlot,
}: {
  initialRoute?: { view: string; subMode?: string | null; aliasId?: string | null };
  seoSlot?: React.ReactNode;
} = {}) {
  useEffect(() => {
    let capSub: Promise<{ remove: () => Promise<void> }> | null = null;
    if (Capacitor.isNativePlatform()) {
      capSub = CapacitorApp.addListener("backButton", () => {
        void useNavStore.getState().handleBack();
      });
    }

    const handlePopState = (e: PopStateEvent) => {
      e.preventDefault();
      if (typeof window !== "undefined") {
        const deep = resolveInitialRouteFromLocation(window.location.search, window.location.hash);
        const st = useNavStore.getState();
        if (deep.view !== "dashboard") {
          if (deep.view !== st.view || deep.subMode !== st.activeSubMode) {
            st.navigate(deep.aliasId || deep.view, { replace: true, subMode: deep.subMode });
          }
          return;
        }
      }
      void useNavStore.getState().handleBack().then(() => {
        const activeView = useNavStore.getState().view;
        if (typeof window !== "undefined") {
          const expectedHash = activeView === "dashboard" ? "" : `#${activeView}`;
          if (window.location.hash !== expectedHash) {
            try {
              window.history.pushState({ view: activeView }, "", window.location.pathname + expectedHash);
            } catch {
              // ignore
            }
          }
        }
      });
    };
    window.addEventListener("popstate", handlePopState);

    return () => {
      if (capSub) {
        capSub.then((s) => s.remove()).catch(() => {});
      }
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);

  /* Global Single-Stream Audio Coordinator: ensures never more than one audio/video element plays concurrently */
  useEffect(() => {
    const handlePlay = (e: Event) => {
      const target = e.target as HTMLMediaElement;
      if (!target || (target.tagName !== "AUDIO" && target.tagName !== "VIDEO")) return;
      document.querySelectorAll<HTMLMediaElement>("audio, video").forEach((media) => {
        if (media !== target && !media.paused) {
          try {
            media.pause();
          } catch {}
        }
      });
    };

    document.addEventListener("play", handlePlay, true);
    return () => {
      document.removeEventListener("play", handlePlay, true);
    };
  }, []);

  const view = useNavStore((s) => s.view);
  const activeSubMode = useNavStore((s) => s.activeSubMode);
  const activeAliasId = useNavStore((s) => s.activeAliasId);
  const navigate = useNavStore((s) => s.navigate);
  const reset = useNavStore((s) => s.reset);
  const [lastAnimatedToolId, setLastAnimatedToolId] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    setHydrated(true);
  }, []);
  const effectiveView = !hydrated && initialRoute ? initialRoute.view : view;
  const effectiveSubMode = !hydrated && initialRoute ? (initialRoute.subMode ?? null) : activeSubMode;
  const effectiveAliasId = !hydrated && initialRoute ? (initialRoute.aliasId ?? null) : activeAliasId;
  const isToolActive = Boolean(effectiveView && effectiveView !== "dashboard" && effectiveView !== "auth-gateway");
  const currentToolMeta = isToolActive ? TOOL_REGISTRY.find((t) => t.id === effectiveView) : null;

  useEffect(() => {
    if (isToolActive && effectiveView) {
      setLastAnimatedToolId(effectiveView);
      useRecentToolsStore.getState().recordLaunch({
        toolId: effectiveView,
        subMode: effectiveSubMode,
        aliasId: effectiveAliasId,
        label: currentToolMeta?.name ?? effectiveView,
      });
    }
  }, [isToolActive, effectiveView, effectiveSubMode, effectiveAliasId, currentToolMeta?.name]);
  const { isOpen: isAiOpen, toggleOpen: toggleAi } = useAiStore();
  const { mode, user } = useAuth();
  const isGuest =
    hydrated &&
    (localStorage.getItem("omni_guest_session") === "true" ||
      sessionStorage.getItem("omni_guest_session") === "true" ||
      user?.isGuest === true);
  const isLoginScreen = (mode === "configured" && !user && !isGuest) || effectiveView === "auth-gateway";

  useEffect(() => {
    (window as any).__omni_navigate = navigate;
    (window as any).__omni_nav_store = useNavStore;

    // Deep link routing: navigate directly to keyboard-deck if ?pair= param is in URL
    if (typeof window !== "undefined") {
      if (initialRoute) {
        navigate(initialRoute.aliasId || initialRoute.view, {
          replace: true,
          subMode: initialRoute.subMode ?? null,
          skipHistoryUpdate: true,
        });
      }

      const syncDeepLink = () => {
        const params = new URLSearchParams(window.location.search);
        if (params.has("pair")) {
          navigate("keyboard-deck");
          return;
        }
        const deep = resolveInitialRouteFromLocation(window.location.search, window.location.hash);
        if (deep.view !== "dashboard") {
          navigate(deep.aliasId || deep.view, { replace: true, subMode: deep.subMode });
        } else if (!initialRoute && window.location.hash === "" && useNavStore.getState().view !== "dashboard") {
          useNavStore.getState().forceReset();
        }
      };

      if (!initialRoute) {
        syncDeepLink();
      }

      // Android ACTION_SEND shared URL routing: open Media Studio
      if ((window as any).__zenodeck_pending_shared_url) {
        navigate("video-converter");
      }

      const handleSharedUrl = (e: any) => {
        if (e?.detail?.url) {
          navigate("video-converter");
        }
      };

      window.addEventListener("hashchange", syncDeepLink);
      window.addEventListener("zenodeck:shared-url", handleSharedUrl);
      return () => {
        window.removeEventListener("hashchange", syncDeepLink);
        window.removeEventListener("zenodeck:shared-url", handleSharedUrl);
      };
    }
  }, [navigate, initialRoute]);

  useEffect(() => {
    if (isAiOpen) {
      return useNavStore.getState().registerOverlay("ai-chat", () => {
        useAiStore.getState().setIsOpen(false);
        return true;
      });
    }
  }, [isAiOpen]);

  const floatingActions = [
    {
      id: "ai",
      label: "Ask Zeno AI",
      icon: Sparkles,
      accentClass: "text-neon border-neon/50 bg-neon/15 hover:bg-neon/25 shadow-[0_0_12px_rgba(0,240,255,0.3)]",
      onClick: () => toggleAi(),
    },
    { id: "matrix", label: "Tool Matrix", icon: Layers, onClick: () => reset() },
    { id: "converter", label: "Media Studio", icon: Scissors, onClick: () => navigate("video-converter") },
    { id: "vault", label: "File Vault", icon: Database, onClick: () => navigate("vault") },
    { id: "recorder", label: "Studio Recorder", icon: Video, onClick: () => navigate("studio-recorder") },
  ];

  return (
    <>
      <a href="#main-content" className="zeno-skip-link">
        Skip to main content
      </a>

      <div id="zeno-app-root" className="relative flex min-h-[100dvh] flex-col lg:h-screen lg:overflow-hidden">
        <AuroraBackground />
        <TopBar />
        <Suspense fallback={null}>
          <AskOmni />
        </Suspense>

        <div className="flex flex-1 w-full min-h-0 lg:overflow-hidden">
          <DesktopSidebar />

          <div className="flex flex-1 flex-col min-w-0 min-h-0 lg:h-full lg:overflow-y-auto scrollbar-thin scrollbar-thumb-border">
            <WorkstationRibbon />

            <main
              id="main-content"
              tabIndex={-1}
              className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-3 py-4 sm:px-6 sm:py-8 pb-[calc(7.5rem+env(safe-area-inset-bottom,0px))] lg:pb-8 focus:outline-none"
            >
              {effectiveView === "auth-gateway" ? (
                <ToolShell toolId="auth-gateway">
                  <AuthGateway />
                </ToolShell>
              ) : (
                <AuthGuard>
                  <div className="relative flex-1 flex flex-col w-full min-h-0">
                    {/* Recessed Background Bento Hub Parallax Layer (Compositor-pure, zero blur-thrashing) */}
                    <motion.div
                      animate={
                        isToolActive
                          ? { scale: 0.94, opacity: 0.32 }
                          : { scale: 1, opacity: 1 }
                      }
                      transition={HUB_PARALLAX_SPRING}
                      style={{
                        ...GPU_ACCELERATED_STYLE,
                        pointerEvents: isToolActive ? "none" : "auto",
                        transformOrigin: "center top",
                      }}
                      className="flex-1 w-full"
                    >
                      <DashboardView
                        activeOrLastToolId={isToolActive ? effectiveView : lastAnimatedToolId}
                        suppressHeroH1={Boolean(initialRoute)}
                      />
                    </motion.div>

                    {/* 120fps Shared FLIP Tool Launch Shell */}
                    <ToolLaunchShell
                      toolId={isToolActive ? effectiveView : null}
                      title={currentToolMeta?.name ?? (effectiveView ? effectiveView.toUpperCase() : "")}
                      subtitle={currentToolMeta?.description}
                      skipDeferredSkeleton={Boolean(initialRoute)}
                      icon={
                        currentToolMeta ? (
                          <currentToolMeta.icon className="h-5 w-5 text-primary" strokeWidth={1.75} />
                        ) : undefined
                      }
                      onClose={() => reset()}
                    >
                      <div className="mx-auto w-full max-w-6xl px-3 py-4 sm:px-6 sm:py-8 lg:px-8">
                        <ToolErrorBoundary toolId={effectiveView}>
                          <ToolView toolId={effectiveView} hideHeader={true} />
                        </ToolErrorBoundary>
                      </div>
                      {seoSlot}
                    </ToolLaunchShell>
                  </div>
                </AuthGuard>
              )}
              {!isToolActive ? seoSlot : null}
            </main>

            {/* Desktop Footer inside middle scroll container */}
            <div className="hidden lg:block">
              <AppFooter />
            </div>
          </div>

          <DesktopInspector />
        </div>

        {!isAiOpen && !isLoginScreen && view === "dashboard" && <FloatingToolbar actions={floatingActions} />}
        {!isLoginScreen && <StickyMobileCta />}
        <BackConfirmDialog />
        <Suspense fallback={null}>
          <SaveResultModal />
        </Suspense>
        <Suspense fallback={null}>
          <WhatsNewModal />
        </Suspense>
        {!isLoginScreen && <PermissionGate />}

        {/* Mobile Footer outside workstation columns */}
        {!isLoginScreen && (
          <div className="lg:hidden">
            <AppFooter />
          </div>
        )}
      </div>
    </>
  );
}

