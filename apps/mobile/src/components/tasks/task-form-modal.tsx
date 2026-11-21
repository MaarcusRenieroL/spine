import { zodResolver } from "@hookform/resolvers/zod";
import {
  type CreateTaskInput,
  type LocalEntityRecord,
  type ProjectWithStats,
  getTaskPayload,
  toDateString,
} from "@spine/core";
import { TaskPrioritySchema, TaskRecurrenceSchema } from "@spine/types";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Text as RNText,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from "react-native";
import { z } from "zod";
import { useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { ModalSafeArea, NavHeader, SwitchRow } from "../primitives";
import {
  Button,
  Card,
  DatePicker,
  Input,
  MarkdownEditor,
  Select,
  type SelectOption,
  Text,
  TimePicker,
} from "../ui";

const taskFormSchema = z.object({
  title: z.string().trim().min(1, "Task title is required").max(200, "Max 200 characters"),
  description_md: z.string().max(4000, "Max 4000 characters"),
  priority: TaskPrioritySchema,
  due_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date")
    .nullable(),
  due_time_hhmm: z
    .string()
    .regex(/^\d{2}:\d{2}$/, "Invalid time")
    .nullable(),
  project_id: z.string(),
  recurrence_rule: TaskRecurrenceSchema,
  estimated_mins: z
    .string()
    .refine(
      (v) =>
        v.trim() === "" ||
        (/^\d+$/.test(v.trim()) && Number(v.trim()) >= 1 && Number(v.trim()) <= 1440),
      "Enter 1–1440 minutes",
    ),
  tags_text: z.string(),
  is_blocking_task: z.boolean(),
});

type TaskFormValues = z.infer<typeof taskFormSchema>;

const PRIORITY_OPTIONS: readonly SelectOption<TaskFormValues["priority"]>[] = [
  { value: "P1", label: "P1 — Urgent" },
  { value: "P2", label: "P2 — High" },
  { value: "P3", label: "P3 — Medium" },
  { value: "P4", label: "P4 — Low" },
];

const RECURRENCE_OPTIONS: readonly SelectOption<TaskFormValues["recurrence_rule"]>[] = [
  { value: "NONE", label: "Once (no repeat)" },
  { value: "DAILY", label: "Daily" },
  { value: "WEEKDAYS", label: "Weekdays (Mon–Fri)" },
  { value: "WEEKLY", label: "Weekly" },
  { value: "MONTHLY", label: "Monthly" },
];

export function TaskFormModal({
  visible,
  editingTask,
  defaultProjectId = null,
  projects,
  onClose,
  onSave,
}: {
  visible: boolean;
  editingTask: LocalEntityRecord | null;
  defaultProjectId?: string | null;
  projects: ProjectWithStats[];
  onClose: () => void;
  onSave: (input: CreateTaskInput, taskId?: string) => Promise<void>;
}) {
  const styles = useThemedStyles(createStyles);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const projectOptions = useMemo<SelectOption<string>[]>(
    () => [
      { value: "__inbox__", label: "Inbox (No project)" },
      ...projects.map((p) => ({ value: p.record.id, label: p.payload.title })),
    ],
    [projects],
  );

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isValid },
  } = useForm<TaskFormValues>({
    resolver: zodResolver(taskFormSchema),
    mode: "onChange",
    defaultValues: {
      title: "",
      description_md: "",
      priority: "P3",
      due_date: toDateString(),
      due_time_hhmm: null,
      project_id: defaultProjectId ?? "__inbox__",
      recurrence_rule: "NONE",
      estimated_mins: "",
      tags_text: "",
      is_blocking_task: false,
    },
  });

  useEffect(() => {
    if (!visible) return;
    setSubmitError(null);
    if (editingTask) {
      const p = getTaskPayload(editingTask);
      reset({
        title: p.title,
        description_md: p.description_md ?? "",
        priority: p.priority,
        due_date: p.due_date,
        due_time_hhmm: p.due_time_hhmm,
        project_id: p.project_id ?? "__inbox__",
        recurrence_rule: p.recurrence_rule,
        estimated_mins: p.estimated_mins ? String(p.estimated_mins) : "",
        tags_text: p.tags.join(", "),
        is_blocking_task: p.is_blocking_task,
      });
    } else {
      reset({
        title: "",
        description_md: "",
        priority: "P3",
        due_date: toDateString(),
        due_time_hhmm: null,
        project_id: defaultProjectId ?? "__inbox__",
        recurrence_rule: "NONE",
        estimated_mins: "",
        tags_text: "",
        is_blocking_task: false,
      });
    }
  }, [visible, editingTask, defaultProjectId, reset]);

  const onSubmit = handleSubmit(async (vals) => {
    setSubmitError(null);
    const tags = vals.tags_text
      .split(",")
      .map((t) => t.trim().replace(/^#/, "").toLowerCase())
      .filter(Boolean);
    const minsNum = Number.parseInt(vals.estimated_mins.trim(), 10);

    try {
      await onSave(
        {
          title: vals.title.trim(),
          description_md: vals.description_md.trim() || null,
          priority: vals.priority,
          due_date: vals.due_date,
          due_time_hhmm: vals.due_time_hhmm,
          project_id: vals.project_id === "__inbox__" ? null : vals.project_id,
          recurrence_rule: vals.recurrence_rule,
          estimated_mins: Number.isFinite(minsNum) && minsNum > 0 ? minsNum : null,
          tags,
          is_blocking_task: vals.is_blocking_task,
        },
        editingTask?.id,
      );
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Failed to save task");
    }
  });

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <ModalSafeArea style={styles.safe}>
        <NavHeader title={editingTask ? "Edit Task" : "New Task"} onBack={onClose} />
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Controller
              control={control}
              name="title"
              render={({ field: { value, onChange, onBlur } }) => (
                <Input
                  label="Title"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  placeholder="What needs to get done?"
                  error={errors.title?.message}
                />
              )}
            />

            <Controller
              control={control}
              name="description_md"
              render={({ field: { value, onChange } }) => (
                <MarkdownEditor
                  label="Notes (Markdown)"
                  value={value}
                  onChangeText={onChange}
                  placeholder="Checklist, context, links..."
                  error={errors.description_md?.message}
                />
              )}
            />

            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <Controller
                  control={control}
                  name="priority"
                  render={({ field: { value, onChange } }) => (
                    <Select
                      label="Priority"
                      value={value}
                      options={PRIORITY_OPTIONS}
                      onChange={onChange}
                      error={errors.priority?.message}
                    />
                  )}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Controller
                  control={control}
                  name="recurrence_rule"
                  render={({ field: { value, onChange } }) => (
                    <Select
                      label="Recurrence"
                      value={value}
                      options={RECURRENCE_OPTIONS}
                      onChange={onChange}
                      error={errors.recurrence_rule?.message}
                    />
                  )}
                />
              </View>
            </View>

            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <Controller
                  control={control}
                  name="due_date"
                  render={({ field: { value, onChange } }) => (
                    <DatePicker
                      label="Due Date"
                      value={value}
                      onChange={onChange}
                      error={errors.due_date?.message}
                    />
                  )}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Controller
                  control={control}
                  name="due_time_hhmm"
                  render={({ field: { value, onChange } }) => (
                    <TimePicker
                      label="Due Time"
                      value={value}
                      onChange={onChange}
                      error={errors.due_time_hhmm?.message}
                    />
                  )}
                />
              </View>
            </View>

            <Controller
              control={control}
              name="project_id"
              render={({ field: { value, onChange } }) => (
                <Select
                  label="Project"
                  value={value}
                  options={projectOptions}
                  onChange={onChange}
                  error={errors.project_id?.message}
                />
              )}
            />

            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <Controller
                  control={control}
                  name="estimated_mins"
                  render={({ field: { value, onChange, onBlur } }) => (
                    <Input
                      label="Est. Minutes"
                      value={value}
                      onChangeText={onChange}
                      onBlur={onBlur}
                      keyboardType="number-pad"
                      placeholder="30"
                      error={errors.estimated_mins?.message}
                    />
                  )}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Controller
                  control={control}
                  name="tags_text"
                  render={({ field: { value, onChange, onBlur } }) => (
                    <Input
                      label="Tags (comma separated)"
                      value={value}
                      onChangeText={onChange}
                      onBlur={onBlur}
                      placeholder="dev, urgent"
                      autoCapitalize="none"
                    />
                  )}
                />
              </View>
            </View>

            <Controller
              control={control}
              name="is_blocking_task"
              render={({ field: { value, onChange } }) => (
                <SwitchRow
                  bordered
                  label="Blocking Task"
                  description="Fire Action Gate if overdue past due date/time"
                  value={value}
                  onValueChange={onChange}
                />
              )}
            />

            {submitError ? <RNText style={styles.submitError}>{submitError}</RNText> : null}

            <Button
              label={isSubmitting ? "Saving..." : editingTask ? "Save Changes" : "Create Task"}
              loading={isSubmitting}
              disabled={!isValid || isSubmitting}
              onPress={() => void onSubmit()}
            />
          </ScrollView>
        </KeyboardAvoidingView>
      </ModalSafeArea>
    </Modal>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: palette.bg },
    content: { padding: 16, gap: 12, paddingBottom: 40 },
    twoCol: { flexDirection: "row", gap: 10 },
    switchCard: { gap: 8 },
    switchRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    submitError: { color: palette.danger, fontSize: 13, fontWeight: "600" },
  });
