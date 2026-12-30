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
  const styles = useThemedStyles(createStyles);
  const body = (
    <>
      {accent ? <View style={[styles.rail, { backgroundColor: accent }]} /> : null}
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
  return (
    <View style={styles.tile}>
      {icon ? <Ionicons name={icon} size={15} color={color ?? palette.fgMuted} /> : null}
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

/** Glowing progress bar; `pct` is clamped to 0–100. */
export function ProgressBar({
  pct,
  color,
  height = 8,
}: { pct: number; color?: string; height?: number }) {
  const palette = useThemePalette();
  const tone = color ?? palette.accent;
  const clamped = Math.min(100, Math.max(0, pct));
  return (
    <View
      style={{
        height,
        borderRadius: 999,
        overflow: "hidden",
        backgroundColor: palette.bgSecondary,
        borderWidth: 1,
        borderColor: palette.border,
      }}
    >
      <View
        style={{
          width: `${clamped}%`,
          height: "100%",
          borderRadius: 999,
          backgroundColor: tone,
          shadowColor: tone,
          shadowOpacity: 0.8,
          shadowRadius: 6,
          shadowOffset: { width: 0, height: 0 },
        }}
      />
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
    pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
    tile: {
      flex: 1,
      gap: 3,
      borderRadius: 16,
      paddingVertical: 10,
      paddingHorizontal: 12,
      backgroundColor: palette.bgSecondary,
      borderWidth: 1,
      borderColor: palette.border,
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
