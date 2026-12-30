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
  children,
  style,
}: {
  kicker: string;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  metrics?: readonly HeroMetric[];
  children?: ReactNode;
  style?: ViewStyle;
}) {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  return (
    <View style={[styles.hero, { backgroundColor: palette.invertedBg }, style]}>
      <View style={[styles.accentRail, { backgroundColor: palette.accent }]} />
      <View style={styles.topRow}>
        <View style={styles.titleCol}>
          <View style={[styles.kickerPill, { backgroundColor: palette.invertedSurface }]}>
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
        <>
          <View style={styles.divider} />
          <View style={styles.metricsRow}>
            {metrics.map((m) => (
              <View key={m.label} style={styles.metricItem}>
                <RNText
                  style={[styles.metricValue, { color: palette.invertedFg }]}
                  numberOfLines={1}
                >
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
        </>
      ) : null}

      {children ? <View style={styles.childrenWrap}>{children}</View> : null}
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    hero: {
      backgroundColor: palette.invertedBg,
      borderRadius: 22,
      padding: 18,
      gap: 14,
      overflow: "hidden",
      shadowColor: "#000000",
      shadowOpacity: 0.18,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 8 },
      elevation: 7,
    },
    accentRail: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      height: 3,
      opacity: 0.9,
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
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
    },
    kicker: {
      fontFamily: MONO_FONT,
      fontSize: 10,
      fontWeight: "700",
      letterSpacing: 0.9,
      textTransform: "uppercase",
    },
    title: {
      fontSize: 22,
      fontWeight: "800",
      letterSpacing: -0.5,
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
      alignItems: "center",
      gap: 12,
    },
    metricItem: {
      flex: 1,
      gap: 2,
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
