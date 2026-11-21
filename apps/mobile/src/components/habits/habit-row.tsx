import { Ionicons } from "@expo/vector-icons";
import type { HabitWithStats } from "@spine/core";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { MONO_FONT, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

function defaultStepForUnit(unit: string | null, target: number | null): number {
  if (unit === "ml") return 250;
  if (unit === "mins" || unit === "min") return 30;
  if (unit === "pages") return 5;
  if (target && target >= 100) return Math.round(target / 4);
  return 1;
}

export function HabitRow({
  item,
  isLast = false,
  onToggle,
  onIncrement,
  onOpenDetail,
}: {
  item: HabitWithStats;
  isLast?: boolean;
  onToggle: () => void;
  onIncrement: (delta: number) => void;
  onOpenDetail: () => void;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const { payload, stats, isScheduledToday } = item;
  const todayStatus = stats.todayCheckin?.payload.status ?? null;
  const isCompleted = todayStatus === "COMPLETED";
  const isSkipped = todayStatus === "SKIPPED";
  const isRelapsed = todayStatus === "RELAPSED";
  const isNumeric = payload.habit_type === "BUILD" && payload.measurement_type === "NUMERIC";
  const currentValue = stats.todayCheckin?.payload.value ?? 0;
  const targetValue = payload.target_value ?? 1;
  const step = defaultStepForUnit(payload.unit, payload.target_value);
  const progressPct = isNumeric ? Math.min(100, Math.round((currentValue / targetValue) * 100)) : 0;

  return (
    <Pressable
      onPress={onOpenDetail}
      style={({ pressed }) => [
        styles.row,
        !isLast && styles.rowBorder,
        !isScheduledToday && styles.rowUnscheduled,
        pressed && styles.pressed,
      ]}
    >
      {/* Left Action Control */}
      {isNumeric ? (
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            onIncrement(step);
          }}
          hitSlop={9}
          style={[
            styles.checkBox,
            isCompleted && styles.checkBoxDone,
            isSkipped && styles.checkBoxSkipped,
          ]}
        >
          {isCompleted ? (
            <Ionicons name="checkmark" size={16} color={palette.invertedFg} />
          ) : isSkipped ? (
            <Ionicons name="remove" size={16} color={palette.fg} />
          ) : (
            <Ionicons name="add" size={16} color={palette.fg} />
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
            styles.checkBox,
            isCompleted && styles.checkBoxDone,
            isSkipped && styles.checkBoxSkipped,
            isRelapsed && styles.checkBoxRelapsed,
          ]}
        >
          {isCompleted ? (
            <Ionicons name="checkmark" size={16} color={palette.invertedFg} />
          ) : isSkipped ? (
            <Ionicons name="remove" size={16} color={palette.fg} />
          ) : isRelapsed ? (
            <Ionicons name="close" size={16} color={palette.invertedFg} />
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
            <View style={styles.quitBadge}>
              <RNText style={styles.quitBadgeText}>QUIT</RNText>
            </View>
          ) : null}
          {payload.blocking_alert_enabled && payload.cutoff_time_hhmm ? (
            <View style={styles.cutoffBadge}>
              <Ionicons name="alarm-outline" size={11} color={palette.fgMuted} />
              <RNText style={styles.cutoffText}>{payload.cutoff_time_hhmm}</RNText>
            </View>
          ) : null}
        </View>

        {isNumeric ? (
          <View style={styles.numericBlock}>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
            </View>
            <View style={styles.numericMeta}>
              <RNText style={[styles.metaText, styles.metaTextFlex]} numberOfLines={1}>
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
                  <RNText style={styles.stepBtnText}>-{step}</RNText>
                </Pressable>
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    onIncrement(step);
                  }}
                  hitSlop={9}
                  style={[styles.stepBtn, styles.stepBtnPrimary]}
                >
                  <RNText style={styles.stepBtnPrimaryText}>+{step}</RNText>
                </Pressable>
              </View>
            </View>
          </View>
        ) : payload.frequency_type === "X_PER_WEEK" && payload.habit_type === "BUILD" ? (
          <View style={styles.numericBlock}>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${Math.min(
                      100,
                      Math.round(
                        (stats.thisWeekCompletions / (payload.target_per_week ?? 3)) * 100,
                      ),
                    )}%`,
                  },
                ]}
              />
            </View>
            <RNText style={styles.metaText} numberOfLines={1}>
              {isSkipped
                ? "Skipped (grace day)"
                : `${stats.thisWeekCompletions}/${payload.target_per_week ?? 3} this week · ${stats.completionRate30d}% (30d)`}
            </RNText>
          </View>
        ) : (
          <RNText style={styles.metaText} numberOfLines={1}>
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
      <View style={styles.streakBox}>
        <Ionicons
          name={payload.habit_type === "QUIT" ? "shield-checkmark-outline" : "flame-outline"}
          size={13}
          color={stats.currentStreak > 0 ? palette.fg : palette.fgSubtle}
        />
        <RNText style={styles.streakText}>{stats.currentStreak}d</RNText>
      </View>
    </Pressable>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 14,
      paddingVertical: 12,
      gap: 12,
      backgroundColor: palette.surface,
    },
    rowBorder: {
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
    },
    rowUnscheduled: {
      opacity: 0.6,
    },
    pressed: {
      backgroundColor: palette.surfaceAlt,
    },
    checkBox: {
      width: 26,
      height: 26,
      borderRadius: 8,
      borderWidth: 1.5,
      borderColor: palette.borderStrong,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: palette.surface,
    },
    checkBoxDone: {
      backgroundColor: palette.invertedBg,
      borderColor: palette.invertedBg,
    },
    checkBoxSkipped: {
      backgroundColor: palette.surfaceAlt,
      borderColor: palette.borderStrong,
    },
    checkBoxRelapsed: {
      backgroundColor: palette.danger,
      borderColor: palette.danger,
    },
    body: {
      flex: 1,
      gap: 4,
    },
    titleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    title: {
      fontSize: 15,
      fontWeight: "600",
      color: palette.fg,
      flexShrink: 1,
    },
    titleDone: {
      color: palette.fgMuted,
      textDecorationLine: "line-through",
    },
    quitBadge: {
      backgroundColor: palette.surfaceAlt,
      borderWidth: 1,
      borderColor: palette.border,
      paddingHorizontal: 5,
      paddingVertical: 1,
      borderRadius: 4,
    },
    quitBadgeText: {
      fontFamily: MONO_FONT,
      fontSize: 9,
      fontWeight: "700",
      color: palette.fgMuted,
    },
    cutoffBadge: {
      flexDirection: "row",
      alignItems: "center",
      gap: 2,
      backgroundColor: palette.surfaceAlt,
      paddingHorizontal: 5,
      paddingVertical: 1,
      borderRadius: 4,
    },
    cutoffText: {
      fontFamily: MONO_FONT,
      fontSize: 9,
      fontWeight: "600",
      color: palette.fgMuted,
    },
    metaText: {
      fontSize: 12,
      color: palette.fgMuted,
    },
    numericBlock: {
      gap: 5,
      marginTop: 2,
    },
    progressTrack: {
      height: 4,
      borderRadius: 2,
      backgroundColor: palette.surfaceAlt,
      overflow: "hidden",
    },
    progressFill: {
      height: "100%",
      backgroundColor: palette.fg,
      borderRadius: 2,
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
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
    },
    stepBtnText: {
      fontFamily: MONO_FONT,
      fontSize: 11,
      fontWeight: "600",
      color: palette.fg,
    },
    stepBtnPrimary: {
      backgroundColor: palette.invertedBg,
      borderColor: palette.invertedBg,
    },
    stepBtnPrimaryText: {
      fontFamily: MONO_FONT,
      fontSize: 11,
      fontWeight: "700",
      color: palette.invertedFg,
    },
    streakBox: {
      flexDirection: "row",
      alignItems: "center",
      gap: 3,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 8,
      backgroundColor: palette.surfaceAlt,
    },
    streakText: {
      fontFamily: MONO_FONT,
      fontSize: 12,
      fontWeight: "700",
      color: palette.fg,
    },
  });
