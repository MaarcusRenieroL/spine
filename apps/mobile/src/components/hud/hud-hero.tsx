import type { XpSummary } from "@spine/core";
import type { ReactNode } from "react";
import { Text as RNText, StyleSheet, View } from "react-native";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

export interface HudStat {
  label: string;
  value: string;
  /** Optional accent for the value (defaults to foreground). */
  color?: string;
}

/**
 * Player-card header: level badge, rank, glowing XP bar and a row of stat tiles.
 * Replaces HeroBanner + XpHudCard on gamified screens.
 */
export function HudHero({
  kicker,
  title,
  summary,
  stats,
  accent,
  right,
}: {
  kicker: string;
  title: string;
  summary: XpSummary | null;
  stats?: readonly HudStat[];
  accent?: string;
  right?: ReactNode;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const tone = accent ?? palette.accent;

  const level = summary?.levelInfo.level ?? 1;
  const rank = summary?.levelInfo.rankTitle ?? "Initiate";
  const pct = Math.min(100, Math.max(0, summary?.levelInfo.progressPct ?? 0));
  const bank = summary?.availableXp ?? 0;
  const streak = summary?.dailyStreakDays ?? 0;

  return (
    <View style={[styles.card, { shadowColor: tone }]}>
      <View style={[styles.glow, { backgroundColor: tone }]} />
      <View style={styles.topRow}>
        <View style={[styles.levelBadge, { borderColor: tone }]}>
          <RNText style={[styles.levelCaption, { color: tone }]}>LVL</RNText>
          <RNText style={[styles.levelValue, TABULAR_NUMS]}>{level}</RNText>
        </View>
        <View style={styles.titleCol}>
          <RNText style={[styles.kicker, { color: tone }]} numberOfLines={1}>
            {kicker}
          </RNText>
          <RNText style={styles.title} numberOfLines={2}>
            {title}
          </RNText>
          <RNText style={styles.rank} numberOfLines={1}>
            {rank}
            {streak > 0 ? ` · ${streak}d streak` : ""}
          </RNText>
        </View>
        {right ? <View>{right}</View> : null}
      </View>

      <View style={styles.xpBlock}>
        <View style={styles.xpTrack}>
          <View
            style={[
              styles.xpFill,
              { width: `${Math.max(3, pct)}%`, backgroundColor: tone, shadowColor: tone },
            ]}
          />
        </View>
        <View style={styles.xpFooter}>
          <RNText style={[styles.xpCaption, TABULAR_NUMS]}>{pct}% to next level</RNText>
          <RNText style={[styles.xpCaption, { color: tone }, TABULAR_NUMS]}>
            {bank} XP banked
          </RNText>
        </View>
      </View>

      {stats && stats.length > 0 ? (
        <View style={styles.statsRow}>
          {stats.map((s) => (
            <View key={s.label} style={styles.statTile}>
              <RNText
                style={[styles.statValue, { color: s.color ?? palette.fg }, TABULAR_NUMS]}
                numberOfLines={1}
              >
                {s.value}
              </RNText>
              <RNText style={styles.statLabel} numberOfLines={1}>
                {s.label}
              </RNText>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    card: {
      borderRadius: 26,
      padding: 18,
      gap: 16,
      overflow: "hidden",
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.borderStrong,
      borderTopColor: palette.isDark ? "rgba(255,255,255,0.14)" : palette.borderStrong,
      shadowOpacity: palette.isDark ? 0.28 : 0.1,
      shadowRadius: 22,
      shadowOffset: { width: 0, height: 8 },
      elevation: 8,
    },
    glow: {
      position: "absolute",
      top: -70,
      right: -50,
      width: 190,
      height: 190,
      borderRadius: 95,
      opacity: palette.isDark ? 0.13 : 0.08,
    },
    topRow: { flexDirection: "row", alignItems: "center", gap: 14 },
    levelBadge: {
      width: 66,
      height: 66,
      borderRadius: 22,
      borderWidth: 2,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: palette.bgSecondary,
    },
    levelCaption: { fontFamily: MONO_FONT, fontSize: 10, fontWeight: "800", letterSpacing: 1.4 },
    levelValue: { fontSize: 28, lineHeight: 30, fontWeight: "900", color: palette.fg },
    titleCol: { flex: 1, gap: 2 },
    kicker: {
      fontFamily: MONO_FONT,
      fontSize: 10,
      fontWeight: "800",
      letterSpacing: 1.1,
      textTransform: "uppercase",
    },
    title: {
      fontSize: 22,
      lineHeight: 26,
      fontWeight: "800",
      letterSpacing: -0.5,
      color: palette.fg,
    },
    rank: { fontSize: 12.5, color: palette.fgMuted },
    xpBlock: { gap: 7 },
    xpTrack: {
      height: 10,
      borderRadius: 999,
      overflow: "hidden",
      backgroundColor: palette.bgSecondary,
      borderWidth: 1,
      borderColor: palette.border,
    },
    xpFill: {
      height: "100%",
      borderRadius: 999,
      shadowOpacity: 0.9,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 0 },
    },
    xpFooter: { flexDirection: "row", justifyContent: "space-between" },
    xpCaption: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: "700", color: palette.fgMuted },
    statsRow: { flexDirection: "row", gap: 8 },
    statTile: {
      flex: 1,
      gap: 3,
      borderRadius: 16,
      paddingVertical: 10,
      paddingHorizontal: 12,
      backgroundColor: palette.bgSecondary,
      borderWidth: 1,
      borderColor: palette.border,
    },
    statValue: { fontSize: 18, fontWeight: "800", letterSpacing: -0.3 },
    statLabel: {
      fontFamily: MONO_FONT,
      fontSize: 9.5,
      fontWeight: "700",
      letterSpacing: 0.8,
      textTransform: "uppercase",
      color: palette.fgMuted,
    },
  });
