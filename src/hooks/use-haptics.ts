"use client";

import { useCallback, useMemo } from "react";
import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";

export type HapticImpact = "light" | "medium" | "heavy";
export type HapticNotification = "success" | "warning" | "error";

/**
 * useHaptics — 120Hz-tuned physical tactile feedback engine.
 *
 * Interfaces natively with @capacitor/haptics on Android/iOS
 * and gracefully falls back to the Web Vibration API on supported mobile browsers,
 * or silent no-op on non-haptic hardware.
 */
export function useHaptics() {
  const isNative = typeof window !== "undefined" && Capacitor.isNativePlatform?.() === true;

  const impact = useCallback(
    async (style: HapticImpact = "light") => {
      try {
        if (isNative) {
          const styleMap = {
            light: ImpactStyle.Light,
            medium: ImpactStyle.Medium,
            heavy: ImpactStyle.Heavy,
          };
          await Haptics.impact({ style: styleMap[style] });
        } else if (
          typeof navigator !== "undefined" &&
          "vibrate" in navigator &&
          navigator.userActivation?.hasBeenActive
        ) {
          const durations = {
            light: 10,
            medium: 25,
            heavy: 50,
          };
          navigator.vibrate(durations[style]);
        }
      } catch {
        // Silently degrade on unsupported hardware or permission block
      }
    },
    [isNative]
  );

  const notification = useCallback(
    async (type: HapticNotification = "success") => {
      try {
        if (isNative) {
          const typeMap = {
            success: NotificationType.Success,
            warning: NotificationType.Warning,
            error: NotificationType.Error,
          };
          await Haptics.notification({ type: typeMap[type] });
        } else if (
          typeof navigator !== "undefined" &&
          "vibrate" in navigator &&
          navigator.userActivation?.hasBeenActive
        ) {
          const patterns = {
            success: [15, 50, 20],
            warning: [20, 60, 20],
            error: [40, 60, 40, 60, 40],
          };
          navigator.vibrate(patterns[type]);
        }
      } catch {
        // Silently degrade
      }
    },
    [isNative]
  );

  const selectionStart = useCallback(async () => {
    try {
      if (isNative) {
        await Haptics.selectionStart();
      }
    } catch {}
  }, [isNative]);

  const selectionChanged = useCallback(async () => {
    try {
      if (isNative) {
        await Haptics.selectionChanged();
      } else if (
        typeof navigator !== "undefined" &&
        "vibrate" in navigator &&
        navigator.userActivation?.hasBeenActive
      ) {
        navigator.vibrate(6);
      }
    } catch {}
  }, [isNative]);

  const selectionEnd = useCallback(async () => {
    try {
      if (isNative) {
        await Haptics.selectionEnd();
      }
    } catch {}
  }, [isNative]);

  const light = useCallback(() => impact("light"), [impact]);
  const medium = useCallback(() => impact("medium"), [impact]);
  const heavy = useCallback(() => impact("heavy"), [impact]);
  const success = useCallback(() => notification("success"), [notification]);
  const error = useCallback(() => notification("error"), [notification]);
  const warning = useCallback(() => notification("warning"), [notification]);

  return useMemo(
    () => ({
      impact,
      notification,
      selectionStart,
      selectionChanged,
      selectionEnd,
      light,
      medium,
      heavy,
      success,
      error,
      warning,
    }),
    [
      impact,
      notification,
      selectionStart,
      selectionChanged,
      selectionEnd,
      light,
      medium,
      heavy,
      success,
      error,
      warning,
    ],
  );
}
