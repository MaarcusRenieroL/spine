import { Ionicons } from "@expo/vector-icons";
import type { TaskViewItem } from "@spine/core";
import type { TaskPriority } from "@spine/types";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { MONO_FONT, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

function priorityBorderColor(p: TaskPriority, palette: ThemePalette): string {
  switch (p) {
    case "P1":
      return palette.danger;
    case "P2":
      return palette.fg;
    case "P3":
      return palette.borderStrong;
    default:
      return palette.border;
  }
}

export function TaskRow({
  item,
  isLast = false,
  onToggle,
  onPress,
  onLongPress,
  selectionMode = false,
  selected = false,
  onSelectToggle,
}: {
  item: TaskViewItem;
  isLast?: boolean;
  onToggle: () => void;
  onPress: () => void;
  onLongPress?: () => void;
  /** In selection mode the leading checkbox selects instead of completing, and the row stops navigating. */
  selectionMode?: boolean;
  selected?: boolean;
  onSelectToggle?: () => void;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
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
      onPress={selectionMode ? onSelectToggle : onPress}
      onLongPress={selectionMode ? undefined : onLongPress}
      delayLongPress={320}
      style={({ pressed }) => [styles.row, !isLast && styles.rowBorder, pressed && styles.pressed]}
      accessibilityRole={selectionMode ? "checkbox" : "button"}
      accessibilityState={selectionMode ? { checked: selected } : undefined}
      accessibilityLabel={selectionMode ? `Select ${payload.title}` : undefined}
    >
      <Pressable
        onPress={(e) => {
          e.stopPropagation();
          if (selectionMode) onSelectToggle?.();
          else onToggle();
        }}
        hitSlop={8}
        style={[
          styles.checkbox,
          { borderColor: priorityBorderColor(payload.priority, palette) },
          isDone && styles.checkboxDone,
          selected && styles.checkboxSelected,
        ]}
      >
        {selected ? (
          <Ionicons name="checkmark" size={15} color={palette.accentFg} />
        ) : isDone ? (
          <Ionicons name="checkmark" size={15} color={palette.invertedFg} />
        ) : null}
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
                  borderColor: palette.danger,
                  backgroundColor: palette.dangerSurface,
                },
              ]}
            >
              <RNText
                style={[styles.prioText, payload.priority === "P1" && { color: palette.danger }]}
              >
                {payload.priority}
              </RNText>
            </View>
          ) : null}
          {payload.recurrence_rule !== "NONE" ? (
            <Ionicons name="repeat-outline" size={12} color={palette.fgMuted} />
          ) : null}
          {payload.is_blocking_task ? (
            <Ionicons name="alarm-outline" size={12} color={palette.danger} />
          ) : null}
          {isBlocked ? (
            <Ionicons name="git-branch-outline" size={12} color={palette.fgMuted} />
          ) : null}
        </View>

        {metaParts.length > 0 || payload.tags.length > 0 ? (
          <RNText style={styles.meta} numberOfLines={1}>
            {[metaParts.join(" · "), payload.tags.map((t) => `#${t}`).join(" ")]
              .filter(Boolean)
              .join(" · ")}
          </RNText>
        ) : null}
      </View>

      {selectionMode ? null : (
        <Ionicons name="chevron-forward" size={16} color={palette.fgSubtle} />
      )}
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
    pressed: { backgroundColor: palette.surfaceAlt },
    checkbox: {
      width: 24,
      height: 24,
      borderRadius: 7,
      borderWidth: 1.8,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: palette.surface,
    },
    checkboxDone: {
      backgroundColor: palette.invertedBg,
      borderColor: palette.invertedBg,
    },
    checkboxSelected: {
      backgroundColor: palette.accent,
      borderColor: palette.accent,
    },
    body: { flex: 1, gap: 3 },
    titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    title: { fontSize: 15, fontWeight: "600", color: palette.fg, flexShrink: 1 },
    titleDone: { color: palette.fgMuted, textDecorationLine: "line-through" },
    prioBadge: {
      paddingHorizontal: 5,
      paddingVertical: 1,
      borderRadius: 4,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
    },
    prioText: {
      fontFamily: MONO_FONT,
      fontSize: 9,
      fontWeight: "700",
      color: palette.fg,
    },
    meta: { fontSize: 12, color: palette.fgMuted },
  });
