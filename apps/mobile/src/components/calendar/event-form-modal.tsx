import { zodResolver } from "@hookform/resolvers/zod";
import {
  type CreateCalendarEventInput,
  type LocalEntityRecord,
  getCalendarEventPayload,
  toDateString,
} from "@spine/core";
import type { CalendarEventKind, CalendarRecurrenceRule } from "@spine/types";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, View } from "react-native";
import { z } from "zod";
import { useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { ModalSafeArea, NavHeader, SwitchRow } from "../primitives";
import {
  Button,
  DatePicker,
  Input,
  MarkdownEditor,
  Select,
  type SelectOption,
  TimePicker,
} from "../ui";

const EventFormSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
  description_md: z.string().max(10000),
  location: z.string().max(200),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid start date"),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid end date"),
  is_all_day: z.boolean(),
  start_time_hhmm: z.string().nullable(),
  end_time_hhmm: z.string().nullable(),
  kind: z.enum(["EVENT", "TIME_BLOCK", "REMINDER"]),
  recurrence_rule: z.enum(["NONE", "DAILY", "WEEKDAYS", "WEEKLY", "MONTHLY", "YEARLY"]),
  reminder_mins_before: z.string(),
  is_blocking_reminder: z.boolean(),
});

type EventFormValues = z.infer<typeof EventFormSchema>;

const KIND_OPTIONS: readonly SelectOption<CalendarEventKind>[] = [
  { value: "EVENT", label: "Event" },
  { value: "TIME_BLOCK", label: "Time Block" },
  { value: "REMINDER", label: "Reminder" },
];

const RECURRENCE_OPTIONS: readonly SelectOption<CalendarRecurrenceRule>[] = [
  { value: "NONE", label: "Does not repeat" },
  { value: "DAILY", label: "Daily" },
  { value: "WEEKDAYS", label: "Weekdays (Mon–Fri)" },
  { value: "WEEKLY", label: "Weekly" },
  { value: "MONTHLY", label: "Monthly" },
  { value: "YEARLY", label: "Yearly" },
];

const REMINDER_OPTIONS: readonly SelectOption<string>[] = [
  { value: "", label: "No reminder" },
  { value: "5", label: "5 minutes before" },
  { value: "15", label: "15 minutes before" },
  { value: "30", label: "30 minutes before" },
  { value: "60", label: "1 hour before" },
];

export function EventFormModal({
  visible,
  editingEvent,
  defaultDate,
  defaultStartTime,
  defaultEndTime,
  saving,
  onClose,
  onSave,
}: {
  visible: boolean;
  editingEvent?: LocalEntityRecord | null;
  defaultDate?: string;
  defaultStartTime?: string;
  defaultEndTime?: string;
  saving?: boolean;
  onClose: () => void;
  onSave: (input: CreateCalendarEventInput) => Promise<void>;
}) {
  const styles = useThemedStyles(createStyles);
  const today = defaultDate ?? toDateString();
  const initStart = defaultStartTime ?? "09:00";
  const initEnd = defaultEndTime ?? "10:00";
  const {
    control,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<EventFormValues>({
    resolver: zodResolver(EventFormSchema),
    defaultValues: {
      title: "",
      description_md: "",
      location: "",
      start_date: today,
      end_date: today,
      is_all_day: false,
      start_time_hhmm: initStart,
      end_time_hhmm: initEnd,
      kind: "EVENT",
      recurrence_rule: "NONE",
      reminder_mins_before: "15",
      is_blocking_reminder: false,
    },
  });

  useEffect(() => {
    if (!visible) return;
    if (editingEvent) {
      const p = getCalendarEventPayload(editingEvent);
      reset({
        title: p.title,
        description_md: p.description_md ?? "",
        location: p.location ?? "",
        start_date: p.start_date,
        end_date: p.end_date,
        is_all_day: p.is_all_day,
        start_time_hhmm: p.start_time_hhmm ?? "09:00",
        end_time_hhmm: p.end_time_hhmm ?? "10:00",
        kind: p.kind,
        recurrence_rule: p.recurrence_rule,
        reminder_mins_before: p.reminder_mins_before !== null ? String(p.reminder_mins_before) : "",
        is_blocking_reminder: p.is_blocking_reminder,
      });
    } else {
      reset({
        title: "",
        description_md: "",
        location: "",
        start_date: today,
        end_date: today,
        is_all_day: false,
        start_time_hhmm: initStart,
        end_time_hhmm: initEnd,
        kind: "EVENT",
        recurrence_rule: "NONE",
        reminder_mins_before: "15",
        is_blocking_reminder: false,
      });
    }
  }, [visible, editingEvent, today, initStart, initEnd, reset]);

  const isAllDay = watch("is_all_day");

  const onSubmit = handleSubmit(async (values) => {
    await onSave({
      title: values.title.trim(),
      description_md: values.description_md.trim() || null,
      location: values.location.trim() || null,
      start_date: values.start_date,
      end_date: values.end_date >= values.start_date ? values.end_date : values.start_date,
      is_all_day: values.is_all_day,
      start_time_hhmm: values.is_all_day ? null : (values.start_time_hhmm ?? "09:00"),
      end_time_hhmm: values.is_all_day ? null : (values.end_time_hhmm ?? "10:00"),
      kind: values.kind,
      recurrence_rule: values.recurrence_rule,
      reminder_mins_before: values.reminder_mins_before
        ? Number(values.reminder_mins_before)
        : null,
      is_blocking_reminder: values.is_blocking_reminder,
    });
    onClose();
  });

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <ModalSafeArea style={styles.root}>
        <NavHeader title={editingEvent ? "Edit Event" : "New Event"} onBack={onClose} />
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Controller
              control={control}
              name="title"
              render={({ field: { value, onChange } }) => (
                <Input
                  label="Title"
                  value={value}
                  onChangeText={onChange}
                  placeholder="Meeting, deep work, appointment..."
                  error={errors.title?.message}
                />
              )}
            />

            <View style={styles.row}>
              <View style={styles.half}>
                <Controller
                  control={control}
                  name="kind"
                  render={({ field: { value, onChange } }) => (
                    <Select label="Type" value={value} onChange={onChange} options={KIND_OPTIONS} />
                  )}
                />
              </View>
              <View style={styles.half}>
                <Controller
                  control={control}
                  name="recurrence_rule"
                  render={({ field: { value, onChange } }) => (
                    <Select
                      label="Repeat"
                      value={value}
                      onChange={onChange}
                      options={RECURRENCE_OPTIONS}
                    />
                  )}
                />
              </View>
            </View>

            <View style={styles.row}>
              <View style={styles.half}>
                <Controller
                  control={control}
                  name="start_date"
                  render={({ field: { value, onChange } }) => (
                    <DatePicker
                      label="Start Date"
                      value={value}
                      onChange={(d) => onChange(d ?? today)}
                      error={errors.start_date?.message}
                    />
                  )}
                />
              </View>
              <View style={styles.half}>
                <Controller
                  control={control}
                  name="end_date"
                  render={({ field: { value, onChange } }) => (
                    <DatePicker
                      label="End Date"
                      value={value}
                      onChange={(d) => onChange(d ?? today)}
                      error={errors.end_date?.message}
                    />
                  )}
                />
              </View>
            </View>

            <Controller
              control={control}
              name="is_all_day"
              render={({ field: { value, onChange } }) => (
                <View style={styles.switchCard}>
                  <SwitchRow label="All-day event" value={value} onValueChange={onChange} />
                </View>
              )}
            />

            {!isAllDay ? (
              <View style={styles.row}>
                <View style={styles.half}>
                  <Controller
                    control={control}
                    name="start_time_hhmm"
                    render={({ field: { value, onChange } }) => (
                      <TimePicker label="Start Time" value={value} onChange={onChange} />
                    )}
                  />
                </View>
                <View style={styles.half}>
                  <Controller
                    control={control}
                    name="end_time_hhmm"
                    render={({ field: { value, onChange } }) => (
                      <TimePicker label="End Time" value={value} onChange={onChange} />
                    )}
                  />
                </View>
              </View>
            ) : null}

            <Controller
              control={control}
              name="location"
              render={({ field: { value, onChange } }) => (
                <Input
                  label="Location (optional)"
                  value={value}
                  onChangeText={onChange}
                  placeholder="Office, Zoom, Cafe..."
                />
              )}
            />

            <Controller
              control={control}
              name="reminder_mins_before"
              render={({ field: { value, onChange } }) => (
                <Select
                  label="Reminder"
                  value={value}
                  onChange={onChange}
                  options={REMINDER_OPTIONS}
                />
              )}
            />

            <Controller
              control={control}
              name="is_blocking_reminder"
              render={({ field: { value, onChange } }) => (
                <View style={styles.switchCard}>
                  <SwitchRow
                    label="Blocking Alert Reminder"
                    description="Requires acknowledgement when reminder fires"
                    value={value}
                    onValueChange={onChange}
                  />
                </View>
              )}
            />

            <Controller
              control={control}
              name="description_md"
              render={({ field: { value, onChange } }) => (
                <MarkdownEditor
                  label="Notes"
                  value={value}
                  onChangeText={onChange}
                  placeholder="Agenda, links, prep notes..."
                />
              )}
            />

            <Button
              label={saving ? "Saving..." : editingEvent ? "Save Changes" : "Create Event"}
              loading={saving}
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
    flex: { flex: 1 },
    root: { flex: 1, backgroundColor: palette.bg },
    content: { padding: 16, gap: 14, paddingBottom: 40 },
    row: { flexDirection: "row", gap: 10 },
    half: { flex: 1 },
    switchCard: {
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 12,
      backgroundColor: palette.surface,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
  });
