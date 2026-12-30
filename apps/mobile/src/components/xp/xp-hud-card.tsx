import { Ionicons } from "@expo/vector-icons";
import { DAILY_XP_TIERS, type XpSummary } from "@spine/core";
import { Text as RNText, StyleSheet, View } from "react-native";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { Card } from "../ui/card";

export function XpHudCard({
  summary,
  compact = false,
}: {
  summary: XpSummary | null;
  compact?: boolean;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);

  const level = summary?.levelInfo.level ?? 1;
  const rankTitle = summary?.levelInfo.rankTitle ?? "Initiate";
  const progressPct = summary?.levelInfo.progressPct ?? 0;
  const availableXp = summary?.availableXp ?? 0;
  const todayXp = summary?.todayXp ?? 0;
  const streakDays = summary?.dailyStreakDays ?? 0;
  const streakMultiplier = summary?.streakMultiplier ?? 1.0;

  return (
    <Card variant="elevated" style={styles.card}>
      <View style={styles.topRow}>
        <View style={styles.rankBadgeWrap}>
          <View style={[styles.levelPill, { backgroundColor: palette.accent }]}>
            <RNText style={[styles.levelText, { color: palette.accentFg }]}>LVL {level}</RNText>
          </View>
          <View>
            <RNText style={styles.rankTitle}>{rankTitle}</RNText>
            <RNText style={[styles.subLabel, TABULAR_NUMS]}>
              {todayXp} XP today · {streakMultiplier.toFixed(1)}x streak
            </RNText>
          </View>
        </View>

        <View style={styles.bankWrap}>
          <RNText style={[styles.bankValue, TABULAR_NUMS]}>{availableXp} XP</RNText>
          <RNText style={styles.bankLabel}>
            {streakDays > 0 ? `${streakDays}d streak` : "Available"}
          </RNText>
        </View>
      </View>

      <View style={styles.barWrap}>
        <View style={[styles.barTrack, { backgroundColor: palette.surfaceAlt }]}>
          <View
            style={[
              styles.barFill,
              {
                width: `${Math.max(4, progressPct)}%`,
                backgroundColor: palette.accent,
              },
            ]}
          />
        </View>
        <View style={styles.barFooter}>
          <RNText style={[styles.barCaption, TABULAR_NUMS]}>Level progress {progressPct}%</RNText>
          {summary?.nextTier ? (
            <RNText style={[styles.barCaption, TABULAR_NUMS]}>
              Next tier: {summary.nextTier.requiredXp - todayXp} XP to {summary.nextTier.name}
            </RNText>
          ) : (
            <RNText style={[styles.barCaption, { color: palette.success }]}>
              All daily tiers unlocked
            </RNText>
          )}
        </View>
      </View>

      {!compact ? (
        <View style={styles.tiersRow}>
          {DAILY_XP_TIERS.map((tier) => {
            const reached = todayXp >= tier.requiredXp;
            return (
              <View
                key={tier.tier}
                style={[
                  styles.tierChip,
                  {
                    backgroundColor: reached ? palette.surfaceAlt : palette.bgSecondary,
                    borderColor: reached ? palette.accent : palette.border,
                  },
                ]}
              >
                <Ionicons
                  name={reached ? "checkmark-circle" : "lock-closed-outline"}
                  size={13}
                  color={reached ? palette.accent : palette.fgSubtle}
                />
                <View style={styles.tierTextCol}>
                  <RNText
                    style={[styles.tierTitle, { color: reached ? palette.fg : palette.fgMuted }]}
                    numberOfLines={1}
                  >
                    {tier.name}
                  </RNText>
                  <RNText style={[styles.tierXp, TABULAR_NUMS]}>{tier.requiredXp} XP</RNText>
                </View>
              </View>
            );
          })}
        </View>
      ) : null}
    </Card>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    card: {
      gap: 12,
    },
    topRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    rankBadgeWrap: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      flex: 1,
    },
    levelPill: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 10,
    },
    levelText: {
      fontFamily: MONO_FONT,
      fontSize: 12,
      fontWeight: "800",
      letterSpacing: 0.6,
      ...TABULAR_NUMS,
    },
    rankTitle: {
      fontSize: 15,
      fontWeight: "800",
      color: palette.fg,
      letterSpacing: -0.2,
    },
    subLabel: {
      fontSize: 11.5,
      color: palette.fgMuted,
    },
    bankWrap: {
      alignItems: "flex-end",
    },
    bankValue: {
      fontSize: 18,
      fontWeight: "800",
      color: palette.fg,
      letterSpacing: -0.4,
    },
    bankLabel: {
      fontFamily: MONO_FONT,
      fontSize: 10,
      fontWeight: "700",
      color: palette.fgMuted,
      textTransform: "uppercase",
    },
    barWrap: {
      gap: 6,
    },
    barTrack: {
      height: 7,
      borderRadius: 999,
      overflow: "hidden",
    },
    barFill: {
      height: "100%",
      borderRadius: 999,
    },
    barFooter: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 8,
    },
    barCaption: {
      fontSize: 11,
      color: palette.fgMuted,
    },
    tiersRow: {
      flexDirection: "row",
      gap: 8,
    },
    tierChip: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 8,
      paddingVertical: 8,
      borderRadius: 12,
      borderWidth: 1,
    },
    tierTextCol: {
      flex: 1,
      gap: 1,
    },
    tierTitle: {
      fontSize: 10.5,
      fontWeight: "700",
    },
    tierXp: {
      fontFamily: MONO_FONT,
      fontSize: 10,
      color: palette.fgMuted,
    },
  });
