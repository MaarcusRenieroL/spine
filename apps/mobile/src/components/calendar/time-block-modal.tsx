import { getTaskPayload, toDateString } from "@spine/core";
import { useEffect, useState } from "react";
import { Modal, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import { useTasksStore } from "../../state/tasks-store";
import { BW } from "../../theme/bw";
import { ModalSafeArea, NavHeader } from "../primitives";
import { Button, DatePicker, Select, type SelectOption, TimePicker } from "../ui";

export function TimeBlockModal({
  visible,
  defaultDate,
  saving,
  onClose,
  onSchedule,
}: {
  visible: boolean;
  defaultDate?: string;
  saving?: boolean;
  onClose: () => void;
  onSchedule: (params: {
    taskId: string;
    taskTitle: string;
    date: string;
    startTimeHhmm: string;
    endTimeHhmm: string;
  }) => Promise<void>;
}) {
  const openTasks = useTasksStore((s) => s.views.allOpen);
  const loadTasks = useTasksStore((s) => s.loadTasks);

  const [selectedTaskId, setSelectedTaskId] = useState<string>("");
  const [date, setDate] = useState<string>(defaultDate ?? toDateString());
  const [startTime, setStartTime] = useState<string>("10:00");
  const [endTime, setEndTime] = useState<string>("11:00");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    void loadTasks();
    setDate(defaultDate ?? toDateString());
    setError(null);
    if (openTasks.length > 0 && !selectedTaskId) {
      setSelectedTaskId(openTasks[0]!.record.id);
    }
  }, [visible, defaultDate, loadTasks, openTasks, selectedTaskId]);

  const taskOptions: SelectOption<string>[] = openTasks.map((t) => ({
    value: t.record.id,
    label: `[${t.payload.priority}] ${t.payload.title}`,
  }));

  async function handleSave() {
    const task = openTasks.find((t) => t.record.id === selectedTaskId);
    if (!task) {
      setError("Select an open task to time-block.");
      return;
    }
    const tp = getTaskPayload(task.record);
    await onSchedule({
      taskId: task.record.id,
      taskTitle: tp.title,
      date,
      startTimeHhmm: startTime,
      endTimeHhmm: endTime,
    });
    onClose();
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <ModalSafeArea style={styles.root}>
        <NavHeader title="Time-Block a Task" onBack={onClose} />
        <ScrollView contentContainerStyle={styles.content}>
          {taskOptions.length === 0 ? (
            <View style={styles.emptyBox}>
              <RNText style={styles.emptyText}>
                No open tasks found. Create a task in Tasks first to time-block it onto your
                calendar.
              </RNText>
            </View>
          ) : (
            <>
              <Select
                label="Task"
                value={selectedTaskId}
                onChange={setSelectedTaskId}
                options={taskOptions}
                placeholder="Choose an open task..."
                error={error ?? undefined}
              />

              <DatePicker
                label="Date"
                value={date}
                onChange={(d) => setDate(d ?? toDateString())}
              />

              <View style={styles.row}>
                <View style={styles.half}>
                  <TimePicker
                    label="Start Time"
                    value={startTime}
                    onChange={(t) => setStartTime(t ?? "10:00")}
                  />
                </View>
                <View style={styles.half}>
                  <TimePicker
                    label="End Time"
                    value={endTime}
                    onChange={(t) => setEndTime(t ?? "11:00")}
                  />
                </View>
              </View>

              <Button
                label={saving ? "Scheduling..." : "Schedule Time Block"}
                loading={saving}
                onPress={() => void handleSave()}
              />
            </>
          )}
        </ScrollView>
      </ModalSafeArea>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BW.bg },
  content: { padding: 16, gap: 14 },
  row: { flexDirection: "row", gap: 10 },
  half: { flex: 1 },
  emptyBox: {
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BW.border,
    backgroundColor: BW.surface,
  },
  emptyText: { fontSize: 13.5, color: BW.fgMuted, lineHeight: 20 },
});
