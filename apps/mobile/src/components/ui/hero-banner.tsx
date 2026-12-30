import type { ReactNode } from "react";
import { Text as RNText, StyleSheet, View, type ViewStyle } from "react-native";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

export interface HeroMetric {
  label: string;
  value: string;
}

export function HeroBanner({
  kicker,
  title,
  subtitle,
  right,
  metrics,
  accentColor,
  children,
  style,
}: {
  kicker: string;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  metrics?: readonly HeroMetric[];
  accentColor?: string;
  children?: ReactNode;
  style?: ViewStyle;
}) {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  const resolvedAccent = accentColor ?? palette.accent;
  return (
    <View style={[styles.hero, { backgroundColor: palette.invertedBg }, style]}>
      <View style={[styles.accentRail, { backgroundColor: resolvedAccent }]} />
      <View style={styles.topRow}>
        <View style={styles.titleCol}>
          <View
            style={[
              styles.kickerPill,
              { backgroundColor: palette.invertedSurface, borderColor: palette.invertedBorder },
            ]}
          >
            <View style={[styles.kickerDot, { backgroundColor: resolvedAccent }]} />
            <RNText style={[styles.kicker, { color: palette.invertedFg }]} numberOfLines={1}>
              {kicker}
            </RNText>
          </View>
          <RNText style={[styles.title, { color: palette.invertedFg }]} numberOfLines={2}>
            {title}
          </RNText>
          {subtitle ? (
            <RNText
              style={[styles.subtitle, { color: palette.invertedFg, opacity: 0.78 }]}
              numberOfLines={2}
            >
              {subtitle}
            </RNText>
          ) : null}
        </View>
        {right ? <View style={styles.rightCol}>{right}</View> : null}
      </View>

      {metrics && metrics.length > 0 ? (
        <View style={styles.metricsRow}>
          {metrics.map((m) => (
            <View
              key={m.label}
              style={[
                styles.metricItem,
                {
                  backgroundColor: palette.invertedSurface,
                  borderColor: palette.invertedBorder,
                },
              ]}
            >
              <RNText style={[styles.metricValue, { color: palette.invertedFg }]} numberOfLines={1}>
                {m.value}
              </RNText>
              <RNText
                style={[styles.metricLabel, { color: palette.invertedFg, opacity: 0.72 }]}
                numberOfLines={1}
              >
                {m.label}
              </RNText>
            </View>
          ))}
        </View>
      ) : null}

      {children ? <View style={styles.childrenWrap}>{children}</View> : null}
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    hero: {
      backgroundColor: palette.invertedBg,
      borderRadius: 24,
      padding: 20,
      gap: 16,
      overflow: "hidden",
      shadowColor: "#000000",
      shadowOpacity: palette.isDark ? 0.34 : 0.16,
      shadowRadius: 22,
      shadowOffset: { width: 0, height: 10 },
      elevation: 8,
    },
    accentRail: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      height: 3.5,
      opacity: 0.95,
    },
    topRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 12,
    },
    titleCol: {
      flex: 1,
      gap: 6,
      alignItems: "flex-start",
    },
    rightCol: {
      alignItems: "flex-end",
      justifyContent: "center",
    },
    kickerPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
      borderWidth: 1,
    },
    kickerDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
    },
    kicker: {
      fontFamily: MONO_FONT,
      fontSize: 10,
      fontWeight: "700",
      letterSpacing: 0.9,
      textTransform: "uppercase",
    },
    title: {
      fontSize: 26,
      lineHeight: 31,
      fontWeight: "800",
      letterSpacing: -0.6,
      color: palette.invertedFg,
    },
    subtitle: {
      fontSize: 13,
      lineHeight: 18,
      color: palette.invertedFgMuted,
    },
    divider: {
      height: 1,
      backgroundColor: palette.invertedBorder,
    },
    metricsRow: {
      flexDirection: "row",
      alignItems: "stretch",
      gap: 8,
    },
    metricItem: {
      flex: 1,
      gap: 3,
      borderRadius: 14,
      borderWidth: 1,
      paddingHorizontal: 11,
      paddingVertical: 10,
    },
    metricValue: {
      fontSize: 16,
      fontWeight: "700",
      color: palette.invertedFg,
      ...TABULAR_NUMS,
    },
    metricLabel: {
      fontSize: 11,
      fontWeight: "500",
      color: palette.invertedFgMuted,
    },
    childrenWrap: {
      gap: 10,
    },
  });
