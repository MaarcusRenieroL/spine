import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps, ReactNode } from "react";
import {
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

type IconName = ComponentProps<typeof Ionicons>["name"];

/** Surface card with an optional accent rail on the left edge. */
export function HudCard({
  children,
  accent,
  onPress,
  onLongPress,
  style,
}: {
  children: ReactNode;
  /** Color of the left rail; omit for a plain card. */
  accent?: string;
  onPress?: () => void;
  onLongPress?: () => void;
  style?: ViewStyle;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const body = (
    <>
      {accent ? (
        <>
          <View style={[styles.railBleed, { backgroundColor: accent }]} />
          <View style={[styles.rail, { backgroundColor: accent }]} />
        </>
      ) : null}
      <View style={[styles.tickTR, { borderColor: accent ?? palette.borderStrong }]} />
      <View style={[styles.tickBL, { borderColor: accent ?? palette.borderStrong }]} />
      {children}
    </>
  );
  if (!onPress && !onLongPress) {
    return <View style={[styles.card, accent ? styles.cardRail : null, style]}>{body}</View>;
  }
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.card,
        accent ? styles.cardRail : null,
        style,
        pressed && styles.pressed,
      ]}
    >
      {body}
    </Pressable>
  );
}

/** Compact value + label tile. */
export function StatTile({
  label,
  value,
  icon,
  color,
}: {
  label: string;
  value: string;
  icon?: IconName;
  color?: string;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const accent = color ?? palette.accent;
  return (
    <View style={styles.tile}>
      <View style={[styles.tileTopBar, { backgroundColor: accent }]} />
      {icon ? <Ionicons name={icon} size={15} color={accent} /> : null}
      <RNText
        style={[styles.tileValue, { color: color ?? palette.fg }, TABULAR_NUMS]}
        numberOfLines={1}
      >
        {value}
      </RNText>
      <RNText style={styles.tileLabel} numberOfLines={1}>
        {label}
      </RNText>
    </View>
  );
}

const BAR_SEGMENTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;

/** Segmented cyber energy bar; `pct` is clamped to 0–100. */
export function ProgressBar({
  pct,
  color,
  height = 9,
}: { pct: number; color?: string; height?: number }) {
  const palette = useThemePalette();
  const tone = color ?? palette.accent;
  const clamped = Math.min(100, Math.max(0, pct));
  const filled = clamped === 0 ? 0 : Math.max(1, Math.round((clamped / 100) * BAR_SEGMENTS.length));
  return (
    <View
      style={{
        flexDirection: "row",
        gap: 2.5,
        padding: 2,
        borderRadius: 8,
        backgroundColor: palette.bgSecondary,
        borderWidth: 1,
        borderColor: palette.border,
      }}
    >
      {BAR_SEGMENTS.map((seg) => {
        const active = seg < filled;
        const isLead = seg === filled - 1 && filled > 0;
        return (
          <View
            key={`bar-${seg}`}
            style={{
              flex: 1,
              height: Math.max(5, height - 3),
              borderRadius: 2.5,
              backgroundColor: active ? (isLead ? palette.fg : tone) : palette.surfaceAlt,
            }}
          />
        );
      })}
    </View>
  );
}

/** Horizontally scrolling single-select chip row. */
export function ChipRow<T extends string>({
  options,
  value,
  onChange,
  accent,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
  accent?: string;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const tone = accent ?? palette.accent;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chipRow}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={[styles.chip, active && { backgroundColor: tone, borderColor: tone }]}
          >
            <RNText style={[styles.chipText, active && { color: palette.accentFg }]}>
              {o.label}
            </RNText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Empty-list placeholder with an icon, headline, hint and optional action. */
export function HudEmpty({
  icon = "file-tray-outline",
  title,
  hint,
  action,
}: {
  icon?: IconName;
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={24} color={palette.fgMuted} />
      </View>
      <RNText style={styles.emptyTitle}>{title}</RNText>
      {hint ? <RNText style={styles.emptyHint}>{hint}</RNText> : null}
      {action}
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    card: {
      borderRadius: 20,
      borderWidth: 1,
      borderColor: palette.border,
      borderTopColor: palette.isDark ? "rgba(255,255,255,0.08)" : palette.border,
      backgroundColor: palette.surface,
      padding: 16,
      gap: 12,
      overflow: "hidden",
    },
    cardRail: { paddingLeft: 20 },
    rail: { position: "absolute", left: 0, top: 0, bottom: 0, width: 4 },
    railBleed: { position: "absolute", left: 0, top: 0, bottom: 0, width: 16, opacity: 0.14 },
    tickTR: {
      position: "absolute",
      top: 7,
      right: 7,
      width: 8,
      height: 8,
      borderTopWidth: 1.5,
      borderRightWidth: 1.5,
      opacity: 0.55,
    },
    tickBL: {
      position: "absolute",
      bottom: 7,
      left: 7,
      width: 8,
      height: 8,
      borderBottomWidth: 1.5,
      borderLeftWidth: 1.5,
      opacity: 0.35,
    },
    pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
    tile: {
      flex: 1,
      gap: 3,
      borderRadius: 14,
      paddingTop: 11,
      paddingBottom: 10,
      paddingHorizontal: 12,
      backgroundColor: palette.bgSecondary,
      borderWidth: 1,
      borderColor: palette.border,
      overflow: "hidden",
    },
    tileTopBar: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      height: 2,
      opacity: 0.85,
    },
    tileValue: { fontSize: 18, fontWeight: "800", letterSpacing: -0.3 },
    tileLabel: {
      fontFamily: MONO_FONT,
      fontSize: 9.5,
      fontWeight: "700",
      letterSpacing: 0.8,
      textTransform: "uppercase",
      color: palette.fgMuted,
    },
    chipRow: { flexDirection: "row", gap: 8, paddingVertical: 2 },
    chip: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    chipText: { fontSize: 12.5, fontWeight: "700", color: palette.fgMuted },
    empty: { alignItems: "center", gap: 8, paddingVertical: 32, paddingHorizontal: 24 },
    emptyIcon: {
      width: 54,
      height: 54,
      borderRadius: 18,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: palette.bgSecondary,
      borderWidth: 1,
      borderColor: palette.border,
    },
    emptyTitle: { fontSize: 15, fontWeight: "800", color: palette.fg },
    emptyHint: { fontSize: 12.5, color: palette.fgMuted, textAlign: "center" },
  });
