import { zodResolver } from "@hookform/resolvers/zod";
import { getTaskPayload, toDateString } from "@spine/core";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { Modal, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import { type TimeBlockValues, timeBlockSchema } from "../../schemas/app-form-schemas";
import { useTasksStore } from "../../state/tasks-store";
import { useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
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
  const styles = useThemedStyles(createStyles);
  const openTasks = useTasksStore((s) => s.views.allOpen);
  const loadTasks = useTasksStore((s) => s.loadTasks);

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<TimeBlockValues>({
    resolver: zodResolver(timeBlockSchema),
    defaultValues: {
      selectedTaskId: "",
      date: defaultDate ?? toDateString(),
      startTime: "10:00",
      endTime: "11:00",
    },
    mode: "onChange",
  });

  useEffect(() => {
    if (!visible) return;
    void loadTasks();
    reset({
      selectedTaskId: openTasks[0]?.record.id ?? "",
      date: defaultDate ?? toDateString(),
      startTime: "10:00",
      endTime: "11:00",
    });
  }, [visible, defaultDate, loadTasks, openTasks, reset]);

  const taskOptions: SelectOption<string>[] = openTasks.map((t) => ({
    value: t.record.id,
    label: `[${t.payload.priority}] ${t.payload.title}`,
  }));

  async function onSubmit(values: TimeBlockValues) {
    const task = openTasks.find((t) => t.record.id === values.selectedTaskId);
    if (!task) return;
    const tp = getTaskPayload(task.record);
    await onSchedule({
      taskId: task.record.id,
      taskTitle: tp.title,
      date: values.date,
      startTimeHhmm: values.startTime,
      endTimeHhmm: values.endTime,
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
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {taskOptions.length === 0 ? (
            <View style={styles.emptyBox}>
              <RNText style={styles.emptyText}>
                No open tasks found. Create a task in Tasks first to time-block it onto your
                calendar.
              </RNText>
            </View>
          ) : (
            <>
              <Controller
                control={control}
                name="selectedTaskId"
                render={({ field }) => (
                  <Select
                    label="Task"
                    value={field.value}
                    onChange={field.onChange}
                    options={taskOptions}
                    placeholder="Choose an open task..."
                    error={errors.selectedTaskId?.message}
                  />
                )}
              />

              <Controller
                control={control}
                name="date"
                render={({ field }) => (
                  <DatePicker
                    label="Date"
                    value={field.value}
                    onChange={(d) => field.onChange(d ?? toDateString())}
                    error={errors.date?.message}
                  />
                )}
              />

              <View style={styles.row}>
                <View style={styles.half}>
                  <Controller
                    control={control}
                    name="startTime"
                    render={({ field }) => (
                      <TimePicker
                        label="Start Time"
                        value={field.value}
                        onChange={(t) => field.onChange(t ?? "10:00")}
                        error={errors.startTime?.message}
                      />
                    )}
                  />
                </View>
                <View style={styles.half}>
                  <Controller
                    control={control}
                    name="endTime"
                    render={({ field }) => (
                      <TimePicker
                        label="End Time"
                        value={field.value}
                        onChange={(t) => field.onChange(t ?? "11:00")}
                        error={errors.endTime?.message}
                      />
                    )}
                  />
                </View>
              </View>

              <Button
                label={saving ? "Scheduling..." : "Schedule Time Block"}
                loading={saving}
                disabled={saving}
                onPress={() => void handleSubmit(onSubmit)()}
              />
            </>
          )}
        </ScrollView>
      </ModalSafeArea>
    </Modal>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: palette.bg },
    content: { padding: 16, gap: 14 },
    row: { flexDirection: "row", gap: 10 },
    half: { flex: 1 },
    emptyBox: {
      padding: 16,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    emptyText: { fontSize: 13.5, color: palette.fgMuted, lineHeight: 20 },
  });
