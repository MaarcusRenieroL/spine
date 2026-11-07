import { getTaskPayload } from "@spine/core";
import { useEffect } from "react";
import { Modal, Pressable, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import { useTasksStore } from "../../state/tasks-store";
import { useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { ModalSafeArea, NavHeader } from "../primitives";
import { Badge, Text } from "../ui";

export interface PickedTask {
  taskId: string;
  taskTitle: string;
}

/**
 * Full-screen sheet listing the user's open tasks so a focus session can be
 * bound to one. Selection is instant: tapping a row reports the task and
 * closes the sheet.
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
  const styles = useThemedStyles(createStyles);
  const openTasks = useTasksStore((s) => s.views.allOpen);
  const loadTasks = useTasksStore((s) => s.loadTasks);

  useEffect(() => {
    if (visible) void loadTasks();
  }, [visible, loadTasks]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <ModalSafeArea style={styles.root}>
        <NavHeader title="Bind a Task" onBack={onClose} />
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {openTasks.length === 0 ? (
            <View style={styles.emptyBox}>
              <RNText style={styles.emptyText}>
                No open tasks. Create one in Tasks, or start a session without binding.
              </RNText>
            </View>
          ) : (
            openTasks.map((item, idx) => {
              const p = getTaskPayload(item.record);
              return (
                <Pressable
                  key={item.record.id}
                  onPress={() => {
                    onPick({ taskId: item.record.id, taskTitle: p.title });
                    onClose();
                  }}
                  style={({ pressed }) => [
                    styles.taskRow,
                    idx < openTasks.length - 1 && styles.taskRowBorder,
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={styles.taskMain}>
                    <RNText style={styles.taskTitle} numberOfLines={2}>
                      {p.title}
                    </RNText>
                    <View style={styles.taskMeta}>
                      <Badge label={p.priority} inverted={p.priority === "P1"} />
                      {item.projectTitle ? <Badge label={item.projectTitle} /> : null}
                      {p.due_date ? <Badge label={p.due_date} /> : null}
                    </View>
                  </View>
                  <RNText style={styles.chevron}>›</RNText>
                </Pressable>
              );
            })
          )}
          {openTasks.length > 0 ? (
            <Text variant="muted" style={styles.hint}>
              Completing the session marks the bound task done.
            </Text>
          ) : null}
        </ScrollView>
      </ModalSafeArea>
    </Modal>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: palette.bg },
    content: { padding: 16, gap: 0, paddingBottom: 40 },
    emptyBox: {
      padding: 16,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    emptyText: { fontSize: 13.5, color: palette.fgMuted, lineHeight: 20 },
    taskRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 12,
      paddingHorizontal: 2,
    },
    taskRowBorder: { borderBottomWidth: 1, borderBottomColor: palette.border },
    pressed: { opacity: 0.6 },
    taskMain: { flex: 1, gap: 6 },
    taskTitle: { fontSize: 15, fontWeight: "600", color: palette.fg },
    taskMeta: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    chevron: { fontSize: 20, color: palette.fgSubtle },
    hint: { marginTop: 14 },
  });
