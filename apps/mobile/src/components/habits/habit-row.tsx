import { Ionicons } from "@expo/vector-icons";
import type { HabitWithStats } from "@spine/core";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { BW, MONO_FONT } from "../../theme/bw";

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
          hitSlop={6}
          style={[
            styles.checkBox,
            isCompleted && styles.checkBoxDone,
            isSkipped && styles.checkBoxSkipped,
          ]}
        >
          {isCompleted ? (
            <Ionicons name="checkmark" size={16} color={BW.invertedFg} />
          ) : isSkipped ? (
            <Ionicons name="remove" size={16} color={BW.fg} />
          ) : (
            <Ionicons name="add" size={16} color={BW.fg} />
          )}
        </Pressable>
      ) : (
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            onToggle();
          }}
          hitSlop={6}
          style={[
            styles.checkBox,
            isCompleted && styles.checkBoxDone,
            isSkipped && styles.checkBoxSkipped,
            isRelapsed && styles.checkBoxRelapsed,
          ]}
        >
          {isCompleted ? (
            <Ionicons name="checkmark" size={16} color={BW.invertedFg} />
          ) : isSkipped ? (
            <Ionicons name="remove" size={16} color={BW.fg} />
          ) : isRelapsed ? (
            <Ionicons name="close" size={16} color={BW.invertedFg} />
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
              <Ionicons name="alarm-outline" size={11} color={BW.fgMuted} />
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
              <RNText style={styles.metaText}>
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
                  hitSlop={6}
                  style={styles.stepBtn}
                >
                  <RNText style={styles.stepBtnText}>-{step}</RNText>
                </Pressable>
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    onIncrement(step);
                  }}
                  hitSlop={6}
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
          color={stats.currentStreak > 0 ? BW.fg : BW.fgSubtle}
        />
        <RNText style={styles.streakText}>{stats.currentStreak}d</RNText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
    backgroundColor: BW.surface,
  },
  rowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: BW.border,
  },
  rowUnscheduled: {
    opacity: 0.6,
  },
  pressed: {
    backgroundColor: BW.surfaceAlt,
  },
  checkBox: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: BW.borderStrong,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: BW.surface,
  },
  checkBoxDone: {
    backgroundColor: BW.invertedBg,
    borderColor: BW.invertedBg,
  },
  checkBoxSkipped: {
    backgroundColor: BW.surfaceAlt,
    borderColor: BW.borderStrong,
  },
  checkBoxRelapsed: {
    backgroundColor: BW.danger,
    borderColor: BW.danger,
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
    color: BW.fg,
    flexShrink: 1,
  },
  titleDone: {
    color: BW.fgMuted,
    textDecorationLine: "line-through",
  },
  quitBadge: {
    backgroundColor: BW.surfaceAlt,
    borderWidth: 1,
    borderColor: BW.border,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  quitBadgeText: {
    fontFamily: MONO_FONT,
    fontSize: 9,
    fontWeight: "700",
    color: BW.fgMuted,
  },
  cutoffBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    backgroundColor: BW.surfaceAlt,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  cutoffText: {
    fontFamily: MONO_FONT,
    fontSize: 9,
    fontWeight: "600",
    color: BW.fgMuted,
  },
  metaText: {
    fontSize: 12,
    color: BW.fgMuted,
  },
  numericBlock: {
    gap: 5,
    marginTop: 2,
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: BW.surfaceAlt,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: BW.fg,
    borderRadius: 2,
  },
  numericMeta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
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
    borderColor: BW.border,
    backgroundColor: BW.surfaceAlt,
  },
  stepBtnText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: "600",
    color: BW.fg,
  },
  stepBtnPrimary: {
    backgroundColor: BW.invertedBg,
    borderColor: BW.invertedBg,
  },
  stepBtnPrimaryText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: "700",
    color: BW.invertedFg,
  },
  streakBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: BW.surfaceAlt,
  },
  streakText: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: "700",
    color: BW.fg,
  },
});
