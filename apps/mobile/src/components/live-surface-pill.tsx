import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { useLiveSurfaceStore } from "../lib/live-surface";
import { MONO_FONT, useThemedStyles } from "../theme/bw";
import type { ThemePalette } from "../theme/themes";

function formatMmSs(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

export function LiveSurfacePill() {
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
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

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <Pressable
        onPress={() => {
          if (current.kind === "FOCUS") {
            router.push("/modules/focus");
          }
        }}
        style={[styles.pill, isHardBlock && styles.pillHardBlock]}
      >
        <View style={[styles.dot, isHardBlock && styles.dotHardBlock]} />
        <RNText style={styles.title} numberOfLines={1}>
          {current.title}
        </RNText>
        <RNText style={[styles.trailing, isHardBlock && styles.trailingHardBlock]}>
          {isHardBlock ? "GATE" : current.isPaused ? "PAUSED" : formatMmSs(remainingSec)}
        </RNText>
      </Pressable>
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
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
    pillHardBlock: {
      borderColor: "#EF4444",
    },
    dot: {
      width: 7,
      height: 7,
      borderRadius: 4,
      backgroundColor: palette.invertedFg,
    },
    dotHardBlock: {
      backgroundColor: "#EF4444",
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
      color: "#EF4444",
    },
  });
