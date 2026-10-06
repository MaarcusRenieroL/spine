import { Ionicons } from "@expo/vector-icons";
import type { TaskViewItem } from "@spine/core";
import type { TaskPriority } from "@spine/types";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { BW, MONO_FONT } from "../../theme/bw";

function priorityBorderColor(p: TaskPriority): string {
  switch (p) {
    case "P1":
      return BW.danger;
    case "P2":
      return BW.fg;
    case "P3":
      return BW.borderStrong;
    default:
      return BW.border;
  }
}

export function TaskRow({
  item,
  isLast = false,
  onToggle,
  onPress,
}: {
  item: TaskViewItem;
  isLast?: boolean;
  onToggle: () => void;
  onPress: () => void;
}) {
  const { payload, subtasksCount, subtasksDoneCount, isBlocked, projectTitle } = item;
  const isDone = payload.status === "DONE";

  const metaParts: string[] = [];
  if (payload.due_date) {
    metaParts.push(
      payload.due_time_hhmm ? `${payload.due_date} ${payload.due_time_hhmm}` : payload.due_date,
    );
  }
  if (projectTitle) metaParts.push(projectTitle);
  if (subtasksCount > 0) metaParts.push(`${subtasksDoneCount}/${subtasksCount} sub`);
  if (payload.estimated_mins) metaParts.push(`${payload.estimated_mins}m`);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, !isLast && styles.rowBorder, pressed && styles.pressed]}
    >
      <Pressable
        onPress={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        hitSlop={8}
        style={[
          styles.checkbox,
          { borderColor: priorityBorderColor(payload.priority) },
          isDone && styles.checkboxDone,
        ]}
      >
        {isDone ? <Ionicons name="checkmark" size={15} color={BW.invertedFg} /> : null}
      </Pressable>

      <View style={styles.body}>
        <View style={styles.titleRow}>
          <RNText style={[styles.title, isDone && styles.titleDone]} numberOfLines={1}>
            {payload.title}
          </RNText>
          {payload.priority === "P1" || payload.priority === "P2" ? (
            <View
              style={[
                styles.prioBadge,
                payload.priority === "P1" && {
                  borderColor: BW.danger,
                  backgroundColor: BW.dangerSurface,
                },
              ]}
            >
              <RNText style={[styles.prioText, payload.priority === "P1" && { color: BW.danger }]}>
                {payload.priority}
              </RNText>
            </View>
          ) : null}
          {payload.recurrence_rule !== "NONE" ? (
            <Ionicons name="repeat-outline" size={12} color={BW.fgMuted} />
          ) : null}
          {payload.is_blocking_task ? (
            <Ionicons name="alarm-outline" size={12} color={BW.danger} />
          ) : null}
          {isBlocked ? <Ionicons name="git-branch-outline" size={12} color={BW.fgMuted} /> : null}
        </View>

        {metaParts.length > 0 || payload.tags.length > 0 ? (
          <RNText style={styles.meta} numberOfLines={1}>
            {[metaParts.join(" · "), payload.tags.map((t) => `#${t}`).join(" ")]
              .filter(Boolean)
              .join(" · ")}
          </RNText>
        ) : null}
      </View>

      <Ionicons name="chevron-forward" size={16} color={BW.fgSubtle} />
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
  pressed: { backgroundColor: BW.surfaceAlt },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1.8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: BW.surface,
  },
  checkboxDone: {
    backgroundColor: BW.invertedBg,
    borderColor: BW.invertedBg,
  },
  body: { flex: 1, gap: 3 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  title: { fontSize: 15, fontWeight: "600", color: BW.fg, flexShrink: 1 },
  titleDone: { color: BW.fgMuted, textDecorationLine: "line-through" },
  prioBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: BW.border,
    backgroundColor: BW.surfaceAlt,
  },
  prioText: {
    fontFamily: MONO_FONT,
    fontSize: 9,
    fontWeight: "700",
    color: BW.fg,
  },
  meta: { fontSize: 12, color: BW.fgMuted },
});
