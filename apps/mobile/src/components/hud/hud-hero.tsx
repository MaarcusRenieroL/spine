import type { XpSummary } from "@spine/core";
import { type ReactNode, useEffect, useRef } from "react";
import { Animated, Text as RNText, StyleSheet, View } from "react-native";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { getHunterRank } from "./rank";

export interface HudStat {
  label: string;
  value: string;
  /** Optional accent for the value (defaults to foreground). */
  color?: string;
}

const XP_SEGMENT_SLOTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] as const;

/**
 * Solo Leveling / Cyber System player-card header:
 * 4 neon HUD corner brackets, layered radial aura, pulsing SYSTEM ONLINE beacon,
 * Hunter Rank crest (E..MONARCH), streak flame badge, 16-segment XP bar, and stat tiles.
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
  const hunter = getHunterRank(level);
  const pct = Math.min(100, Math.max(0, summary?.levelInfo.progressPct ?? 0));
  const bank = summary?.availableXp ?? 0;
  const todayXp = summary?.todayXp ?? 0;
  const streak = summary?.dailyStreakDays ?? 0;
  const mult = summary?.streakMultiplier ?? 1;

  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.3, duration: 900, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 900, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const filledSegments = Math.max(
    pct > 0 ? 1 : 0,
    Math.round((pct / 100) * XP_SEGMENT_SLOTS.length),
  );

  return (
    <View style={[styles.card, { borderColor: palette.borderStrong, shadowColor: tone }]}>
      {/* Layered Android-safe neon aura + diagonal holographic sheen */}
      <View style={[styles.glowOuter, { backgroundColor: tone }]} />
      <View style={[styles.glowInner, { backgroundColor: hunter.color }]} />
      <View style={[styles.sheenStrip, { backgroundColor: tone }]} />

      {/* 4 HUD corner reticle brackets */}
      <View style={[styles.bracketTL, { borderColor: tone }]} />
      <View style={[styles.bracketTR, { borderColor: tone }]} />
      <View style={[styles.bracketBL, { borderColor: tone }]} />
      <View style={[styles.bracketBR, { borderColor: tone }]} />

      <View style={styles.topRow}>
        {/* Hunter Rank Crest */}
        <View
          style={[styles.crestOuter, { borderColor: hunter.color, backgroundColor: hunter.glow }]}
        >
          <View style={[styles.crestInner, { borderColor: tone }]}>
            <RNText style={[styles.rankTier, { color: hunter.color }]} numberOfLines={1}>
              {hunter.tier === "MONARCH" ? "MNR" : `${hunter.tier}-RNK`}
            </RNText>
            <RNText style={[styles.levelValue, TABULAR_NUMS]}>{level}</RNText>
            <RNText style={styles.levelCaption}>LVL</RNText>
          </View>
        </View>

        <View style={styles.titleCol}>
          <View style={styles.kickerRow}>
            <Animated.View style={[styles.onlineDot, { backgroundColor: tone, opacity: pulse }]} />
            <RNText style={[styles.kicker, { color: tone }]} numberOfLines={1}>
              {kicker}
            </RNText>
          </View>
          <RNText style={styles.title} numberOfLines={2}>
            {title}
          </RNText>
          <View style={styles.rankMetaRow}>
            <View
              style={[styles.rankChip, { borderColor: hunter.color, backgroundColor: hunter.glow }]}
            >
              <RNText style={[styles.rankChipText, { color: hunter.color }]} numberOfLines={1}>
                {hunter.label}
              </RNText>
            </View>
            {streak > 0 ? (
              <View style={[styles.streakChip, { borderColor: palette.warning }]}>
                <RNText style={[styles.streakText, { color: palette.warning }, TABULAR_NUMS]}>
                  {streak}D · {mult.toFixed(1)}X
                </RNText>
              </View>
            ) : null}
          </View>
        </View>

        {right ? <View>{right}</View> : null}
      </View>

      {/* 16-segment glowing neon XP bar */}
      <View style={styles.xpBlock}>
        <View style={styles.xpSegmentTrack}>
          {XP_SEGMENT_SLOTS.map((seg) => {
            const active = seg < filledSegments;
            const isLead = seg === filledSegments - 1 && filledSegments > 0;
            return (
              <View
                key={`seg-${seg}`}
                style={[
                  styles.xpSegment,
                  active
                    ? {
                        backgroundColor: isLead ? palette.fg : tone,
                        shadowColor: tone,
                        shadowOpacity: 0.9,
                        shadowRadius: 6,
                      }
                    : { backgroundColor: palette.bgSecondary },
                ]}
              />
            );
          })}
        </View>
        <View style={styles.xpFooter}>
          <RNText style={[styles.xpCaption, TABULAR_NUMS]}>
            LVL {level} · {pct}% (+{todayXp} TODAY)
          </RNText>
          <RNText style={[styles.xpBank, { color: tone }, TABULAR_NUMS]}>{bank} XP BANK</RNText>
        </View>
      </View>

      {stats && stats.length > 0 ? (
        <View style={styles.statsRow}>
          {stats.map((s) => (
            <View key={s.label} style={styles.statTile}>
              <View style={[styles.statTopBar, { backgroundColor: s.color ?? tone }]} />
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
      borderRadius: 24,
      padding: 18,
      gap: 15,
      overflow: "hidden",
      backgroundColor: palette.surface,
      borderWidth: 1.5,
      borderTopColor: palette.isDark ? "rgba(0, 240, 255, 0.28)" : palette.borderStrong,
      shadowOpacity: palette.isDark ? 0.34 : 0.1,
      shadowRadius: 20,
      shadowOffset: { width: 0, height: 8 },
      elevation: 10,
    },
    glowOuter: {
      position: "absolute",
      top: -75,
      right: -55,
      width: 210,
      height: 210,
      borderRadius: 105,
      opacity: palette.isDark ? 0.14 : 0.08,
    },
    glowInner: {
      position: "absolute",
      bottom: -85,
      left: -45,
      width: 170,
      height: 170,
      borderRadius: 85,
      opacity: palette.isDark ? 0.12 : 0.06,
    },
    sheenStrip: {
      position: "absolute",
      top: -40,
      left: 70,
      width: 44,
      height: 300,
      opacity: palette.isDark ? 0.035 : 0.025,
      transform: [{ rotate: "24deg" }],
    },
    bracketTL: {
      position: "absolute",
      top: 8,
      left: 8,
      width: 12,
      height: 12,
      borderTopWidth: 2,
      borderLeftWidth: 2,
      borderTopLeftRadius: 4,
    },
    bracketTR: {
      position: "absolute",
      top: 8,
      right: 8,
      width: 12,
      height: 12,
      borderTopWidth: 2,
      borderRightWidth: 2,
      borderTopRightRadius: 4,
    },
    bracketBL: {
      position: "absolute",
      bottom: 8,
      left: 8,
      width: 12,
      height: 12,
      borderBottomWidth: 2,
      borderLeftWidth: 2,
      borderBottomLeftRadius: 4,
    },
    bracketBR: {
      position: "absolute",
      bottom: 8,
      right: 8,
      width: 12,
      height: 12,
      borderBottomWidth: 2,
      borderRightWidth: 2,
      borderBottomRightRadius: 4,
    },
    topRow: { flexDirection: "row", alignItems: "center", gap: 14 },
    crestOuter: {
      width: 72,
      height: 76,
      borderRadius: 20,
      borderWidth: 2,
      padding: 3,
      alignItems: "center",
      justifyContent: "center",
    },
    crestInner: {
      width: "100%",
      height: "100%",
      borderRadius: 15,
      borderWidth: 1,
      backgroundColor: palette.bgSecondary,
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: 2,
    },
    rankTier: {
      fontFamily: MONO_FONT,
      fontSize: 9,
      fontWeight: "900",
      letterSpacing: 0.9,
    },
    levelValue: { fontSize: 25, lineHeight: 27, fontWeight: "900", color: palette.fg },
    levelCaption: {
      fontFamily: MONO_FONT,
      fontSize: 8.5,
      fontWeight: "800",
      letterSpacing: 1.4,
      color: palette.fgMuted,
    },
    titleCol: { flex: 1, gap: 4 },
    kickerRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    onlineDot: { width: 7, height: 7, borderRadius: 3.5 },
    kicker: {
      fontFamily: MONO_FONT,
      fontSize: 10,
      fontWeight: "800",
      letterSpacing: 1.2,
      textTransform: "uppercase",
    },
    title: {
      fontSize: 21,
      lineHeight: 25,
      fontWeight: "900",
      letterSpacing: -0.5,
      color: palette.fg,
    },
    rankMetaRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
    rankChip: {
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
      borderWidth: 1,
    },
    rankChipText: {
      fontFamily: MONO_FONT,
      fontSize: 10,
      fontWeight: "800",
      letterSpacing: 0.4,
    },
    streakChip: {
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
      borderWidth: 1,
      backgroundColor: "rgba(255, 184, 0, 0.12)",
    },
    streakText: {
      fontFamily: MONO_FONT,
      fontSize: 10,
      fontWeight: "800",
    },
    xpBlock: { gap: 7 },
    xpSegmentTrack: {
      flexDirection: "row",
      gap: 3,
      padding: 3,
      borderRadius: 10,
      backgroundColor: palette.bgSecondary,
      borderWidth: 1,
      borderColor: palette.border,
    },
    xpSegment: {
      flex: 1,
      height: 8,
      borderRadius: 3,
    },
    xpFooter: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    xpCaption: { fontFamily: MONO_FONT, fontSize: 10.5, fontWeight: "700", color: palette.fgMuted },
    xpBank: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: "900", letterSpacing: 0.5 },
    statsRow: { flexDirection: "row", gap: 8 },
    statTile: {
      flex: 1,
      gap: 3,
      borderRadius: 14,
      paddingTop: 10,
      paddingBottom: 9,
      paddingHorizontal: 10,
      backgroundColor: palette.bgSecondary,
      borderWidth: 1,
      borderColor: palette.border,
      overflow: "hidden",
    },
    statTopBar: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      height: 2,
      opacity: 0.85,
    },
    statValue: { fontSize: 17, fontWeight: "900", letterSpacing: -0.3 },
    statLabel: {
      fontFamily: MONO_FONT,
      fontSize: 9,
      fontWeight: "800",
      letterSpacing: 0.8,
      textTransform: "uppercase",
      color: palette.fgMuted,
    },
  });
