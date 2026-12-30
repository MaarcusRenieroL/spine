import { Ionicons } from "@expo/vector-icons";
import type { HabitWithStats } from "@spine/core";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";
import { ProgressBar } from "../hud";

function defaultStepForUnit(unit: string | null, target: number | null): number {
  if (unit === "ml") return 250;
  if (unit === "mins" || unit === "min") return 30;
  if (unit === "pages") return 5;
  if (target && target >= 100) return Math.round(target / 4);
  return 1;
}

/** Quest/streak card for a single habit: accent rail, action orb, progress bar and streak pill. */
export function HabitRow({
  item,
  onToggle,
  onIncrement,
  onOpenDetail,
}: {
  item: HabitWithStats;
  /** Retained for call-site compatibility; cards are spaced, not divided. */
  isLast?: boolean;
  onToggle: () => void;
  onIncrement: (delta: number) => void;
  onOpenDetail: () => void;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const accent = getModuleAccent("habits", palette.isDark);
  const { payload, stats, isScheduledToday } = item;
  const todayStatus = stats.todayCheckin?.payload.status ?? null;
  const isCompleted = todayStatus === "COMPLETED";
  const isSkipped = todayStatus === "SKIPPED";
  const isRelapsed = todayStatus === "RELAPSED";
  const isNumeric = payload.habit_type === "BUILD" && payload.measurement_type === "NUMERIC";
  const isXPerWeek = payload.frequency_type === "X_PER_WEEK" && payload.habit_type === "BUILD";
  const currentValue = stats.todayCheckin?.payload.value ?? 0;
  const targetValue = payload.target_value ?? 1;
  const step = defaultStepForUnit(payload.unit, payload.target_value);
  const progressPct = isNumeric
    ? Math.min(100, Math.round((currentValue / targetValue) * 100))
    : isXPerWeek
      ? Math.min(
          100,
          Math.round((stats.thisWeekCompletions / (payload.target_per_week ?? 3)) * 100),
        )
      : 0;

  const railColor = isRelapsed
    ? palette.danger
    : isSkipped || !isScheduledToday
      ? palette.borderStrong
      : accent.fg;

  const orbCheckColor = palette.isDark ? "#07080A" : "#FFFFFF";

  return (
    <Pressable
      onPress={onOpenDetail}
      style={({ pressed }) => [
        styles.card,
        isCompleted && styles.cardDone,
        !isScheduledToday && styles.cardUnscheduled,
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.rail, { backgroundColor: railColor }]} />

      {/* Left Action Control */}
      {isNumeric ? (
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            onIncrement(step);
          }}
          hitSlop={9}
          style={[
            styles.orb,
            { borderColor: accent.fg, backgroundColor: accent.bg },
            isCompleted && { backgroundColor: accent.fg, borderColor: accent.fg },
            isSkipped && styles.orbSkipped,
          ]}
        >
          {isCompleted ? (
            <Ionicons name="checkmark" size={16} color={orbCheckColor} />
          ) : isSkipped ? (
            <Ionicons name="remove" size={16} color={palette.fg} />
          ) : (
            <Ionicons name="add" size={16} color={accent.fg} />
          )}
        </Pressable>
      ) : (
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            onToggle();
          }}
          hitSlop={9}
          style={[
            styles.orb,
            {
              borderColor: isRelapsed ? palette.danger : accent.fg,
              backgroundColor: isRelapsed ? palette.danger : isCompleted ? accent.fg : accent.bg,
            },
            isSkipped && styles.orbSkipped,
          ]}
        >
          {isCompleted ? (
            <Ionicons name="checkmark" size={16} color={orbCheckColor} />
          ) : isSkipped ? (
            <Ionicons name="remove" size={16} color={palette.fg} />
          ) : isRelapsed ? (
            <Ionicons name="close" size={16} color={orbCheckColor} />
          ) : null}
        </Pressable>
      )}

      {/* Content */}
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <RNText style={[styles.title, isCompleted && styles.titleDone]} numberOfLines={1}>
            {payload.title}
          </RNText>
          {payload.habit_type === "QUIT" ? (
            <View style={[styles.typeBadge, { borderColor: palette.danger }]}>
              <RNText style={[styles.typeBadgeText, { color: palette.danger }]}>QUIT</RNText>
            </View>
          ) : null}
          <View
            style={[
              styles.typeBadge,
              {
                borderColor: isCompleted ? palette.success : palette.accent,
                backgroundColor: isCompleted
                  ? "rgba(0, 255, 163, 0.12)"
                  : "rgba(0, 240, 255, 0.10)",
              },
            ]}
          >
            <RNText
              style={[
                styles.typeBadgeText,
                { color: isCompleted ? palette.success : palette.accent },
                TABULAR_NUMS,
              ]}
            >
              {isCompleted ? "✓ +20 XP" : "+20 XP"}
            </RNText>
          </View>
          {payload.blocking_alert_enabled && payload.cutoff_time_hhmm ? (
            <View style={styles.cutoffBadge}>
              <Ionicons name="alarm-outline" size={11} color={palette.fgMuted} />
              <RNText style={[styles.cutoffText, TABULAR_NUMS]}>{payload.cutoff_time_hhmm}</RNText>
            </View>
          ) : null}
        </View>

        {isNumeric ? (
          <View style={styles.numericBlock}>
            <ProgressBar pct={progressPct} color={accent.fg} height={6} />
            <View style={styles.numericMeta}>
              <RNText
                style={[styles.metaText, styles.metaTextFlex, TABULAR_NUMS]}
                numberOfLines={1}
              >
                {isSkipped
                  ? "Skipped (grace day)"
                  : `${currentValue} / ${targetValue} ${payload.unit ?? ""}`}
              </RNText>
              <View style={styles.stepperRow}>
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    onIncrement(-step);
                  }}
                  hitSlop={9}
                  style={styles.stepBtn}
                >
                  <RNText style={[styles.stepBtnText, TABULAR_NUMS]}>-{step}</RNText>
                </Pressable>
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    onIncrement(step);
                  }}
                  hitSlop={9}
                  style={[styles.stepBtn, { backgroundColor: accent.fg, borderColor: accent.fg }]}
                >
                  <RNText
                    style={[styles.stepBtnPrimaryText, { color: orbCheckColor }, TABULAR_NUMS]}
                  >
                    +{step}
                  </RNText>
                </Pressable>
              </View>
            </View>
          </View>
        ) : isXPerWeek ? (
          <View style={styles.numericBlock}>
            <ProgressBar pct={progressPct} color={accent.fg} height={6} />
            <RNText style={[styles.metaText, TABULAR_NUMS]} numberOfLines={1}>
              {isSkipped
                ? "Skipped (grace day)"
                : `${stats.thisWeekCompletions}/${payload.target_per_week ?? 3} this week · ${stats.completionRate30d}% (30d)`}
            </RNText>
          </View>
        ) : (
          <RNText style={[styles.metaText, TABULAR_NUMS]} numberOfLines={1}>
            {isSkipped
              ? "Skipped (grace day)"
              : payload.habit_type === "QUIT"
                ? isRelapsed
                  ? "Relapsed — tap to log trigger"
                  : `${stats.currentStreak}d clean · ${stats.completionRate30d}% (30d)`
                : !isScheduledToday
                  ? "Rest day · tap to view stats"
                  : `${stats.completionRate30d}% (30d)`}
          </RNText>
        )}
      </View>

      {/* Streak Pill */}
      <View
        style={[
          styles.streakBox,
          stats.currentStreak > 0 && { backgroundColor: accent.bg, borderColor: accent.border },
        ]}
      >
        <Ionicons
          name={payload.habit_type === "QUIT" ? "shield-checkmark-outline" : "flame-outline"}
          size={13}
          color={stats.currentStreak > 0 ? accent.fg : palette.fgSubtle}
        />
        <RNText
          style={[styles.streakText, TABULAR_NUMS, stats.currentStreak > 0 && { color: accent.fg }]}
        >
          {stats.currentStreak}d
        </RNText>
      </View>

      <Ionicons name="chevron-forward" size={16} color={palette.fgSubtle} />
    </Pressable>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    card: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 14,
      paddingRight: 14,
      paddingLeft: 18,
      gap: 12,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: palette.border,
      borderTopColor: palette.isDark ? "rgba(255,255,255,0.08)" : palette.border,
      backgroundColor: palette.surface,
      overflow: "hidden",
    },
    cardDone: {
      opacity: 0.72,
    },
    cardUnscheduled: {
      opacity: 0.62,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.99 }],
    },
    rail: {
      position: "absolute",
      left: 0,
      top: 0,
      bottom: 0,
      width: 4,
    },
    orb: {
      width: 28,
      height: 28,
      borderRadius: 14,
      borderWidth: 2,
      alignItems: "center",
      justifyContent: "center",
    },
    orbSkipped: {
      backgroundColor: palette.bgSecondary,
      borderColor: palette.borderStrong,
    },
    body: {
      flex: 1,
      gap: 5,
    },
    titleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    title: {
      fontSize: 15.5,
      fontWeight: "700",
      letterSpacing: -0.2,
      color: palette.fg,
      flexShrink: 1,
    },
    titleDone: {
      color: palette.fgMuted,
      textDecorationLine: "line-through",
    },
    typeBadge: {
      borderWidth: 1,
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: 999,
    },
    typeBadgeText: {
      fontFamily: MONO_FONT,
      fontSize: 9,
      fontWeight: "800",
      letterSpacing: 0.6,
    },
    cutoffBadge: {
      flexDirection: "row",
      alignItems: "center",
      gap: 2,
      backgroundColor: palette.bgSecondary,
      borderWidth: 1,
      borderColor: palette.border,
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: 999,
    },
    cutoffText: {
      fontFamily: MONO_FONT,
      fontSize: 9,
      fontWeight: "700",
      color: palette.fgMuted,
    },
    metaText: {
      fontSize: 12,
      color: palette.fgMuted,
    },
    numericBlock: {
      gap: 6,
      marginTop: 2,
    },
    numericMeta: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    metaTextFlex: {
      flex: 1,
      flexShrink: 1,
    },
    stepperRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    stepBtn: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.bgSecondary,
    },
    stepBtnText: {
      fontFamily: MONO_FONT,
      fontSize: 11,
      fontWeight: "700",
      color: palette.fg,
    },
    stepBtnPrimaryText: {
      fontFamily: MONO_FONT,
      fontSize: 11,
      fontWeight: "800",
    },
    streakBox: {
      flexDirection: "row",
      alignItems: "center",
      gap: 3,
      backgroundColor: palette.bgSecondary,
      borderWidth: 1,
      borderColor: palette.border,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 10,
    },
    streakText: {
      fontFamily: MONO_FONT,
      fontSize: 12,
      fontWeight: "800",
      color: palette.fgMuted,
    },
  });
