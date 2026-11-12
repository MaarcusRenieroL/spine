import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, Text as RNText, StyleSheet, View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLiveSurfaceStore } from "../lib/live-surface";
import { MONO_FONT, useThemedStyles } from "../theme/bw";
import type { ThemePalette } from "../theme/themes";

function formatMmSs(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function hardBlockAccent(palette: ThemePalette): string {
  // On dark themes, invertedBg is light; palette.danger is often too light for 4.5:1 contrast.
  // Darken palette.danger until it reaches WCAG AA (4.5:1) against invertedBg.
  // On light themes, invertedBg is dark and palette.danger already contrasts well.
  if (!palette.isDark) return palette.danger;
  let factor = 1.0;
  let current = palette.danger;
  const targetLum = luminance(palette.invertedBg);
  // Required luminance for 4.5:1: (L_light + 0.05) / (L_dark + 0.05) >= 4.5
  // => L_dark <= (L_light + 0.05) / 4.5 - 0.05
  const maxDarkLum = (targetLum + 0.05) / 4.5 - 0.05;
  let currentLum = luminance(current);
  while (currentLum > maxDarkLum && factor > 0.1) {
    factor -= 0.02;
    current = darkenHex(palette.danger, factor);
    currentLum = luminance(current);
  }
  return current;
}

function luminance(hex: string): number {
  const r = Number.parseInt(hex.slice(1, 3), 16) / 255;
  const g = Number.parseInt(hex.slice(3, 5), 16) / 255;
  const b = Number.parseInt(hex.slice(5, 7), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function darkenHex(hex: string, factor: number): string {
  const r = Math.round(Number.parseInt(hex.slice(1, 3), 16) * factor);
  const g = Math.round(Number.parseInt(hex.slice(3, 5), 16) * factor);
  const b = Math.round(Number.parseInt(hex.slice(5, 7), 16) * factor);
  const toHex = (v: number) => v.toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function LiveSurfacePill() {
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const current = useLiveSurfaceStore((s) => s.current);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!current || current.kind !== "FOCUS" || current.isPaused) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [current]);

  if (!current) return null;

  const isHardBlock = current.kind === "HARD_BLOCK";
  const remainingSec =
    current.kind === "FOCUS"
      ? current.endsAtMs
        ? Math.max(0, Math.floor((current.endsAtMs - nowMs) / 1000))
        : current.remainingSec
      : 0;

  const wrapStyle = { ...styles.wrap, top: insets.top + 52 } as ViewStyle;

  return (
    <View style={wrapStyle} pointerEvents="box-none">
      <Pressable
        onPress={() => {
          if (current.kind === "FOCUS") {
            router.push("/modules/focus");
          } else if (current.kind === "GYM_REST") {
            router.push("/modules/health");
          }
        }}
        style={({ pressed }: { pressed: boolean }) => [
          styles.pill,
          isHardBlock && styles.pillHardBlock,
          pressed && styles.pillPressed,
        ]}
      >
        <View style={[styles.dot, isHardBlock && styles.dotHardBlock]} />
        <RNText style={styles.title} numberOfLines={1}>
          {current.title}
        </RNText>
        <RNText style={[styles.trailing, isHardBlock && styles.trailingHardBlock]}>
          {isHardBlock
            ? "GATE"
            : current.kind === "FOCUS" && current.isPaused
              ? "PAUSED"
              : formatMmSs(remainingSec)}
        </RNText>
      </Pressable>
    </View>
  );
}

const createStyles = (palette: ThemePalette) => {
  const hbAccent = hardBlockAccent(palette);
  return StyleSheet.create({
    wrap: {
      position: "absolute",
      top: 52,
      left: 0,
      right: 0,
      alignItems: "center",
      zIndex: 60,
    },
    pill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      maxWidth: 260,
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 999,
      backgroundColor: palette.invertedBg,
      borderWidth: 1,
      borderColor: palette.borderStrong,
      shadowColor: "#000",
      shadowOpacity: 0.2,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 3 },
    },
    pillPressed: {
      opacity: 0.8,
    },
    pillHardBlock: {
      borderColor: hbAccent,
    },
    dot: {
      width: 7,
      height: 7,
      borderRadius: 4,
      backgroundColor: palette.invertedFg,
    },
    dotHardBlock: {
      backgroundColor: hbAccent,
    },
    title: {
      flexShrink: 1,
      color: palette.invertedFg,
      fontSize: 12,
      fontWeight: "600",
    },
    trailing: {
      color: palette.invertedFg,
      fontFamily: MONO_FONT,
      fontSize: 12,
      fontWeight: "700",
    },
    trailingHardBlock: {
      color: hbAccent,
    },
  });
};
