import { Ionicons } from "@expo/vector-icons";
import { getTaskPayload } from "@spine/core";
import { useEffect } from "react";
import { Text as RNText, StyleSheet, View } from "react-native";
import { useTasksStore } from "../../state/tasks-store";
import { useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { BottomSheet, HudCard, HudEmpty, rarityForPriority } from "../hud";
import { Badge } from "../ui";

export interface PickedTask {
  taskId: string;
  taskTitle: string;
}

/**
 * Bottom sheet listing the user's open tasks so a focus session can be bound to
 * one. Selection is instant: tapping a row reports the task and closes the sheet.
 */
export function TaskPickerModal({
  visible,
  onClose,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (picked: PickedTask) => void;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const openTasks = useTasksStore((s) => s.views.allOpen);
  const loadTasks = useTasksStore((s) => s.loadTasks);

  useEffect(() => {
    if (visible) void loadTasks();
  }, [visible, loadTasks]);

  return (
    <BottomSheet
      visible={visible}
      tall
      title="Bind a Quest"
      subtitle="Completing the focus session marks the bound task done."
      onClose={onClose}
    >
      {openTasks.length === 0 ? (
        <HudEmpty
          icon="checkbox-outline"
          title="No open quests"
          hint="Create a task in Tasks, or start a session without binding."
        />
      ) : (
        <View style={styles.list}>
          {openTasks.map((item) => {
            const p = getTaskPayload(item.record);
            const rarity = rarityForPriority(p.priority, palette.isDark);
            return (
              <HudCard
                key={item.record.id}
                accent={rarity.color}
                onPress={() => {
                  onPick({ taskId: item.record.id, taskTitle: p.title });
                  onClose();
                }}
              >
                <View style={styles.row}>
                  <View style={styles.taskMain}>
                    <RNText style={styles.taskTitle} numberOfLines={2}>
                      {p.title}
                    </RNText>
                    <View style={styles.taskMeta}>
                      <Badge label={`${p.priority} · ${rarity.label}`} />
                      {item.projectTitle ? <Badge label={item.projectTitle} /> : null}
                      {p.due_date ? <Badge label={p.due_date} /> : null}
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={palette.fgSubtle} />
                </View>
              </HudCard>
            );
          })}
        </View>
      )}
    </BottomSheet>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    list: { gap: 10 },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    taskMain: { flex: 1, gap: 6 },
    taskTitle: { fontSize: 15, fontWeight: "700", color: palette.fg },
    taskMeta: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  });
